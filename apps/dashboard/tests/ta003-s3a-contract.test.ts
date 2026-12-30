import {REGISTERED_TA003_RM0_CAPACITY,REGISTERED_TA003_RM1A_GRAPH,REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readTenantSubjectInventory, tenantSessionBinding, type TenantInventoryTransport } from '../../../packages/assurance-hub-contracts/src/tenant-inventory';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const migration = 'supabase/migrations/20261203210000_ta003_s3a_tenant_subject_inventory_v1.sql';
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const ref = (id: string) => ({ id, version: '0', digest: 'a'.repeat(64) });
const at = '2026-10-01T00:00:00.123456Z';
const principal = { organisationId: 'org-a', actorUserId: 'actor-a', issuedAtSeconds: 1, expiresAtSeconds: 2, credentialEpoch: at };
const request = { effective_at: at, recorded_cutoff: at, page_size: 2 };
function transport(mutate: (value: any) => any = x => x, size = 5): TenantInventoryTransport {
  return { async rpc(_name, args) {
    const members = Array.from({ length: size }, (_, i) => {
      const id = `id-${i}`;
      const payload = JSON.stringify({ key: `C:${id}`, effective_from: at, recorded_at: at,
        subject: { tag: 'CANONICAL_OBJECT', identity: { organisation_id: 'org-a', kind: 'AGENT', canonical_object_id: id },
          state_ref: ref(id), creating_decision_ref: ref(`decision-${i}`) } });
      return { payload, digest: hash(payload) };
    });
    const payload = JSON.stringify({ organisation_id: 'org-a', acquisition_id: args.p_acquisition_id,
      effective_at: at, recorded_cutoff: at, database_snapshot: '10:20:11,15', resolver_version: 'TA003_S3A_V1',
      resolver_digest: 'b'.repeat(64), page_size: 2, membership_digest: hash(members.map(m => m.digest).join('')), session_binding: tenantSessionBinding(principal) });
    const pages = Array.from({ length: Math.ceil(size / 2) }, (_, i) => ({ page: i, members: members.slice(i * 2, i * 2 + 2) }));
    return { data: mutate({ type: 'HUB_TENANT_INVENTORY_WIRE_V1', proof: { payload, digest: hash(payload) }, pages, complete: true, snapshot_state: 'ATOMIC' }), error: null };
  } };
}

const rm0Migration='supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name;
const rm1aMigration='supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name;
const dependencyMigration='supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name;
test('S3A static: historical migrations exact, one additive RPC, no anon/authenticated grants, no internal grant expansion', () => {
  const diff = execFileSync('git', ['diff', '--name-only', '3cbc41b8f4d81f660f18ee549b7b8868a88d72a5', '--', ':(glob)**/migrations/**'], { cwd: root, encoding: 'utf8' });
  // Untracked candidate migration is absent from git diff until staged.
  const allowed = [dependencyMigration,rm1aMigration,rm0Migration,'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql', 'supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql', 'supabase/migrations/20261207021500_ta003_s3c_evidence_profiles_v1.sql', 'supabase/migrations/20261207190000_ta003_s3c_admission_paths_v2.sql', migration, 'supabase/migrations/20261205010000_ta003_s3b_tenant_identity_lookup_v1.sql'];
  assert.ok(diff.trim() === '' || diff.trim().split(/\r?\n/).every(path => allowed.includes(path)), diff);
  const sql = readFileSync(new URL(`../../../${migration}`, import.meta.url), 'utf8');
  const code = sql.replace(/--[^\n]*/g, '');
  assert.equal((code.match(/CREATE FUNCTION /g) ?? []).length, 1);
  assert.equal((code.match(/GRANT EXECUTE/g) ?? []).length, 1);
  assert.doesNotMatch(code, /GRANT\s+[^;]*\b(?:anon|authenticated|PUBLIC)\b/i);
  assert.match(code, /GRANT EXECUTE ON FUNCTION gov_repo\.hub_read_tenant_subject_inventory_v1\([^;]+\) TO service_role;/);
  assert.doesNotMatch(code, /CREATE OR REPLACE|ALTER TABLE|CREATE (?:TABLE|POLICY|ROLE|TYPE)|GRANT[^;]*(?:l14_session_basis|lock_and_resolve)/i);
  assert.equal((code.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g) ?? []).length, 2);
  assert.match(code, /WITH objects AS MATERIALIZED[\s\S]+INTO v_result FROM proof/);
  const workflow = readFileSync(new URL('../../../.github/workflows/m16-postgres17-security.yml', import.meta.url), 'utf8');
  assert.match(workflow, /all_tests=\(tests\/postgres-m16\/\*\.test\.ts\)/);
});

test('S3A complete ordered acquisition uses S2 subjects/states; empty complete never green', async () => {
  const value = await readTenantSubjectInventory(transport(), principal, request);
  assert.equal(value.type, 'HUB_TENANT_INVENTORY_V1');
  if (value.type !== 'HUB_TENANT_INVENTORY_V1') return;
  assert.equal(value.members.length, 5);
  assert.equal(value.snapshot.state, 'ATOMIC');
  assert.equal(value.inventory_complete, true);
  assert.equal(value.inventory_complete_for_database_snapshot, value.snapshot.database_snapshot);
  assert.equal(value.evaluation.state, 'UNKNOWN');
  assert.equal(value.exposure.state, 'HOLD');
  const empty = await readTenantSubjectInventory(transport(x => x, 0), principal, request);
  assert.equal(empty.type, 'HUB_TENANT_INVENTORY_V1');
  if (empty.type === 'HUB_TENANT_INVENTORY_V1') {
    assert.deepEqual(empty.subjects, []);
    assert.equal(empty.evaluation.state, 'UNKNOWN');
    assert.equal(empty.acquisition.state, 'PARTIAL_ACQUISITION');
  }
});

test('S3A truncated/duplicate/reordered/failed/mixed/non-atomic pages discard every member', async () => {
  const cases = [
    (v: any) => { v.pages.pop(); return v; },
    (v: any) => { v.pages.splice(1, 1); return v; },
    (v: any) => { v.pages[0].members.pop(); return v; },
    (v: any) => { v.pages[1].members[0] = v.pages[0].members[0]; return v; },
    (v: any) => { v.pages.reverse(); return v; },
    (v: any) => { v.pages[0].members[0].payload += ' '; return v; },
    (v: any) => { v.proof.payload += ' '; return v; },
    (v: any) => { v.complete = false; return v; },
    (v: any) => { v.snapshot_state = 'NON_ATOMIC'; return v; },
    (v: any) => { v.snapshot_state = 'UNKNOWN'; return v; },
    (v: any) => { const p = JSON.parse(v.proof.payload); p.organisation_id = 'org-b'; v.proof.payload = JSON.stringify(p); v.proof.digest = hash(v.proof.payload); return v; },
    (v: any) => { const p = JSON.parse(v.proof.payload); p.acquisition_id = 'replayed'; v.proof.payload = JSON.stringify(p); v.proof.digest = hash(v.proof.payload); return v; },
    // Even a correctly rehashed proof cannot change actor/iat/exp/epoch binding.
    (v: any) => { const p = JSON.parse(v.proof.payload); p.session_binding = 'c'.repeat(64); v.proof.payload = JSON.stringify(p); v.proof.digest = hash(v.proof.payload); return v; },
  ];
  for (const mutate of cases) {
    const value = await readTenantSubjectInventory(transport(mutate), principal, request);
    assert.equal(value.type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
    assert.ok(!('members' in value) && !('subjects' in value) && !('count' in value));
  }
  assert.equal((await readTenantSubjectInventory({ async rpc() { throw Error('private details'); } }, principal, request)).type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
});

test('S3A denied envelope has no existence/count/identity/error details and no dependent data', async () => {
  const denial = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
  assert.deepEqual(await readTenantSubjectInventory({ async rpc() { return { data: denial, error: null }; } }, principal, request), denial);
  assert.equal((await readTenantSubjectInventory({ async rpc() { return { data: { ...denial, count: 0 }, error: null }; } }, principal, request)).type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
});
