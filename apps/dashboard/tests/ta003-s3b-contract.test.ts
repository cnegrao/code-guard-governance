import {REGISTERED_TA003_RM0_CAPACITY,REGISTERED_TA003_RM1A_GRAPH,REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tenantSessionBinding } from '../../../packages/assurance-hub-contracts/src/tenant-inventory';

const migration = 'supabase/migrations/20261205010000_ta003_s3b_tenant_identity_lookup_v1.sql';
const rm0Migration='supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name;
const rm1aMigration='supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name;
const dependencyMigration='supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name;
test('S3B static: historical migrations byte-exact against main; only the exact new successor and narrowly scoped routine ACLs', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const diff = execFileSync('git', ['diff','--name-only','65048d9742f235d1fbab2e82a51e6783817d7d42','--',':(glob)**/migrations/**'], { cwd: root, encoding: 'utf8' });
  assert.ok(diff.trim() === '' || diff.trim().split(/\r?\n/).every(p => [dependencyMigration,rm1aMigration,rm0Migration,migration, 'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql', "supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql", 'supabase/migrations/20261207021500_ta003_s3c_evidence_profiles_v1.sql', 'supabase/migrations/20261207190000_ta003_s3c_admission_paths_v2.sql'].includes(p)), diff);
  const sql = readFileSync(new URL('../../../' + migration, import.meta.url), 'utf8').replace(/--[^\n]*/g, '');
  assert.equal((sql.match(/CREATE FUNCTION /g) ?? []).length, 1);
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION /g) ?? []).length, 1);
  assert.match(sql, /CREATE OR REPLACE FUNCTION gov_repo\.hub_read_tenant_subject_inventory_v1/);
  assert.match(sql, /CREATE FUNCTION gov_repo\.hub_read_tenant_identity_lookup_v1/);
  assert.equal((sql.match(/GRANT EXECUTE/g) ?? []).length, 2);
  assert.doesNotMatch(sql, /GRANT\s+[^;]*\b(?:PUBLIC|anon|authenticated)\b/i);
  assert.doesNotMatch(sql, /ALTER TABLE|CREATE (?:TABLE|TYPE|POLICY|ROLE)|GRANT[^;]*(?:l14_session_basis|lock_and_resolve)|CREATE OR REPLACE FUNCTION gov_repo\.(?:l14|l15|materialize)/i);
  assert.equal((sql.match(/TO service_role;/g) ?? []).length, 2);
  assert.equal((sql.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g) ?? []).length, 4);
  assert.equal((sql.match(/WITH objects AS MATERIALIZED/g) ?? []).length, 2);
  assert.equal((sql.match(/INTO v_result FROM proof/g) ?? []).length, 2);
  assert.equal((sql.match(/EXCEPTION WHEN SQLSTATE '55P03' OR SQLSTATE 'GV005'/g) ?? []).length, 2);
  assert.equal((sql.match(/v_cutoff_safety_margin CONSTANT interval := interval '100 milliseconds'/g) ?? []).length, 2);
  assert.doesNotMatch(sql, /canonical_object_source_mappings|legacy_canonical|\.display_name|\.name\b/);
});

test('B framing: exact PostgreSQL UTC microseconds, epoch canonicalization, actor/iat/exp pins and UTF-8 byte lengths', () => {
  const p = { organisationId: 'org-ação', actorUserId: 'ator', issuedAtSeconds: 1, expiresAtSeconds: 2,
    credentialEpoch: '2026-10-01T00:00:00.123400Z' };
  assert.equal(tenantSessionBinding(p), tenantSessionBinding({ ...p, credentialEpoch: '2026-10-01 00:00:00.1234+00' }));
  for (const patch of [{ actorUserId: 'other' }, { issuedAtSeconds: 0 }, { expiresAtSeconds: 3 }, { credentialEpoch: '2026-10-01T00:00:00.123401Z' }])
    assert.notEqual(tenantSessionBinding({ ...p, ...patch }), tenantSessionBinding(p));
  assert.equal(tenantSessionBinding(p), tenantSessionBinding({ ...p, credentialEpoch: '2026-09-30 21:00:00.1234-03' }));
  assert.equal(tenantSessionBinding({ ...p, credentialEpoch: '2024-02-29T23:30:00.000001Z' }),
    tenantSessionBinding({ ...p, credentialEpoch: '2024-03-01T00:30:00.000001+01:00' }));
  assert.throws(() => tenantSessionBinding({ ...p, credentialEpoch: '2026-10-01T00:00:00.123400+15:00' }));
});
