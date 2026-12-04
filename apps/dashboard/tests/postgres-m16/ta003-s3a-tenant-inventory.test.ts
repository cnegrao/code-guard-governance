import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { CANONICAL_OBJECT_KIND } from '@council/canonical-contracts';
import { l14Cluster, lastLine, type Actor } from '../helpers/m16-l14-fixtures';
import { canonicalObjectKit, lit, named } from '../helpers/m16-governed-write-fixtures';
import { readTenantSubjectInventory, TENANT_INVENTORY_RPC, type TenantInventoryRequest,
  type TenantInventoryTransport } from '../../../../packages/assurance-hub-contracts/src/tenant-inventory';

const migration = '20261203210000_ta003_s3a_tenant_subject_inventory_v1.sql';
const fn = `gov_repo.${TENANT_INVENTORY_RPC}`;
const sig = `${fn}(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)`;
const dir = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('TA-003-S3A PG17: principal-bound complete atomic inventory, exact identities, pages, cutoffs and denials', { timeout: 1_200_000 }, async t => {
  const c = await l14Cluster(m => t.diagnostic(m), { horizon: 'M17S7B' });
  t.after(() => c.stop());
  const tail = readdirSync(dir).filter(n => /^\d{14}_.*\.sql$/.test(n)
    && n > '20261019130000_m17_s7b_passport_risk_overlay_v1.sql' && n < migration).sort();
  for (const file of tail) await c.owner(readFileSync(join(dir, file), 'utf8'));
  const oldRoutines = () => c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p
    where pronamespace='gov_repo'::regnamespace and proname<>'${TENANT_INVENTORY_RPC}'`);
  const privileges = () => c.owner(`select jsonb_build_object(
    'relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),
    'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),
    'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))::text`);
  const beforeRoutines = await oldRoutines(), beforePrivileges = await privileges();
  await c.owner(readFileSync(join(dir, migration), 'utf8'));
  assert.equal(await oldRoutines(), beforeRoutines, 'all historical M16/M17/other functions, ACLs, configs and bodies unchanged');
  assert.equal(await privileges(), beforePrivileges, 'no table/default/member grants, new roles or policy changes');
  t.diagnostic(`Full primary chain + M17S7B + ${tail.length} tail migrations + additive S3A; disposable PG17 only`);

  const instant = () => c.owner(`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
  const requestAt = async (page_size = 2): Promise<TenantInventoryRequest> => {
    const at = await instant(); return { effective_at: at, recorded_cutoff: at, page_size };
  };
  const args = (a: Actor, r: TenantInventoryRequest, overrides: Record<string, string> = {}) => ({ ...c.principal(a),
    p_effective_at: `${lit(r.effective_at)}::timestamptz`, p_recorded_cutoff: `${lit(r.recorded_cutoff)}::timestamptz`,
    p_page_size: String(r.page_size), p_acquisition_id: `'${randomUUID()}'::uuid`, ...overrides });
  const call = (a: Actor, r: TenantInventoryRequest, overrides: Record<string, string> = {}) => `select ${fn}(${named(args(a, r, overrides))});`;
  const raw = async (a: Actor, r: TenantInventoryRequest, overrides: Record<string, string> = {}) => JSON.parse(lastLine(await c.svc(call(a, r, overrides))));
  const principal = (a: Actor) => ({ organisationId: a.org, actorUserId: a.id, credentialEpoch: a.epoch,
    issuedAtSeconds: Math.floor(Date.now() / 1000) - 10, expiresAtSeconds: Math.floor(Date.now() / 1000) + 3600 });
  const transport = (mutate: (wire: any) => any = v => v): TenantInventoryTransport => ({ async rpc(name, a) {
    assert.equal(name, TENANT_INVENTORY_RPC);
    const q = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'number' ? String(v) : lit(v)]));
    return { data: mutate(JSON.parse(lastLine(await c.svc(`select ${fn}(${named(q)});`)))), error: null };
  } });
  let serial = 0;
  async function estate(kinds: readonly string[] = Object.values(CANONICAL_OBJECT_KIND)) {
    const org = await c.newOrg(), actor = await c.mkUser(org, [c.memberRole]);
    const kits = kinds.map(kind => {
      const label = `s3a-${String(++serial).padStart(5, '0')}`;
      return canonicalObjectKit(org, label, kind, { proposedIdentity: { reference: label }, identity: label });
    });
    if (kits.length) await c.owner(kits.map(k => k.sql).join('\n'));
    return { org, actor, kits };
  }
  const x = await estate(), foreign = await estate(['AGENT', 'MODEL']);
  const empty = await estate([]);
  const source = x.kits.find(k => k.kind === 'MCP_SERVER')!, target = x.kits.find(k => k.kind === 'TOOL')!;
  const relId = `relationship-${randomUUID()}`, stateId = `state-${randomUUID()}`, decisionId = `decision-${randomUUID()}`;
  await c.owner(`insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,
      authority_kind,authority_reference,reason_code,decided_at,relationship_candidate_id,relationship_type_code,contract_version,envelope,envelope_hash)
    values('${decisionId}','${x.org}','RELATIONSHIP','CREATE_NEW','RELATIONSHIP','HUMAN','fixture','MANUAL_APPROVAL',now(),
      'candidate-${relId}','EXPOSES','1.1','{}',repeat('a',64));
    insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,
      source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,recorded_at,created_by_decision_id)
    values('${relId}','${x.org}','${stateId}','EXPOSES',${lit(source.objectId)},'MCP_SERVER',${lit(target.objectId)},'TOOL',now(),now(),'${decisionId}');`);

  await t.test('catalog exact grants: service_role EXECUTE only; helpers remain private; hostile temp types cannot execute', async () => {
    assert.equal(await c.owner(`select pg_get_userbyid(proowner)='postgres' and prosecdef and provolatile='v'
      and proconfig @> array['search_path=pg_catalog, pg_temp','TimeZone=UTC'] from pg_proc where oid='${sig}'::regprocedure`), 't');
    assert.equal(await c.owner(`select has_function_privilege('service_role','${sig}','execute')`), 't');
    assert.equal(await c.owner(`select proacl::text from pg_proc where oid='${sig}'::regprocedure`),
      '{postgres=X/postgres,service_role=X/postgres}', 'exact function ACL; no other grantee');
    assert.equal(await c.owner(`select has_function_privilege('service_role',
      'gov_repo.l14_session_basis_v1(uuid,uuid,bigint,bigint,timestamptz)','execute')`), 'f');
    for (const role of ['anon', 'authenticated'] as const) {
      assert.equal(await c.owner(`select has_function_privilege('${role}','${sig}','execute')`), 'f');
      await c.rejects(c.sql(call(x.actor, await requestAt()), role), '42501');
    }
    const shadow = await c.svc(`create domain pg_temp.text as pg_catalog.text check (false);
      create domain pg_temp.jsonb as pg_catalog.jsonb check (false); ${call(empty.actor, await requestAt())}`);
    assert.equal(JSON.parse(lastLine(shadow)).type, 'HUB_TENANT_INVENTORY_WIRE_V1');
  });
  await t.test('all eleven kinds plus exact relationship state, creating decision, typed endpoints, microseconds; no evidence membership filter', async () => {
    const r = await requestAt(3);
    const v = await readTenantSubjectInventory(transport(), principal(x.actor), r);
    assert.equal(v.type, 'HUB_TENANT_INVENTORY_V1');
    if (v.type !== 'HUB_TENANT_INVENTORY_V1') return;
    assert.equal(v.members.length, 12);
    assert.deepEqual(v.subjects.filter(s => s.tag === 'CANONICAL_OBJECT').map(s => s.identity.kind).sort(), Object.values(CANONICAL_OBJECT_KIND).sort());
    const rel = v.subjects.find(s => s.tag === 'RELATIONSHIP_STATE');
    assert.ok(rel?.tag === 'RELATIONSHIP_STATE');
    assert.equal(rel.relationship_id, relId); assert.equal(rel.relationship_state_id, stateId);
    assert.equal(rel.source.canonical_object_id, source.objectId); assert.equal(rel.target.canonical_object_id, target.objectId);
    assert.equal(rel.creating_decision_ref.id, decisionId);
    assert.equal(v.effective_at, r.effective_at); assert.equal(v.recorded_cutoff, r.recorded_cutoff);
    assert.equal(v.snapshot.state, 'ATOMIC'); assert.equal(v.evaluation.state, 'UNKNOWN');
    assert.ok(!JSON.stringify(v).includes(foreign.kits[0].objectId));
  });
  await t.test('forged org/actor/epoch, revoked and expired principals denied via actual service_role; no existence or count', async () => {
    const denied = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
    const r = await requestAt();
    for (const overrides of [
      { p_verified_organisation_id: `'${foreign.org}'::uuid` }, // valid foreign IDs/population, wrong binding
      { p_verified_organisation_id: `'${empty.org}'::uuid` }, // indistinguishable empty target
      { p_verified_actor_user_id: `'${randomUUID()}'::uuid` },
      { p_verified_credential_epoch: `'2000-01-01T00:00:00Z'::timestamptz` },
      { p_verified_session_iat: '1', p_verified_session_exp: '2' },
    ] as Record<string, string>[]) assert.deepEqual(await raw(x.actor, r, overrides), denied);
    const revoked = await c.mkUser(x.org, [c.memberRole]);
    await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
    assert.deepEqual(await raw(revoked, r), denied);
    assert.deepEqual(await readTenantSubjectInventory(transport(), principal(revoked), r), denied);
  });
  await t.test('complete empty inventory differs from failed or partial acquisition, never a green assurance result', async () => {
    const r = await requestAt(), v = await readTenantSubjectInventory(transport(), principal(empty.actor), r);
    assert.equal(v.type, 'HUB_TENANT_INVENTORY_V1');
    if (v.type === 'HUB_TENANT_INVENTORY_V1') {
      assert.deepEqual(v.subjects, []); assert.equal(v.inventory_complete, true);
      assert.equal(v.evaluation.state, 'UNKNOWN'); assert.equal(v.exposure.state, 'HOLD');
    }
    const partial = await readTenantSubjectInventory(transport(v => { v.pages.pop(); return v; }), principal(x.actor), r);
    assert.equal(partial.type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
    assert.ok(!('subjects' in partial));
    const err = await readTenantSubjectInventory({ async rpc() { return { data: null, error: { message: foreign.org } }; } }, principal(x.actor), r);
    assert.equal(err.type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
    assert.ok(!JSON.stringify(err).includes(foreign.org));
  });
  await t.test('explicit cutoff/effective time: before creation excludes identity; missing/future coordinates fail closed; RR is not silently accepted', async () => {
    const before = '2000-01-01T00:00:00.000001Z', now = await requestAt();
    for (const r of [{ ...now, recorded_cutoff: before }, { ...now, effective_at: before }]) {
      const v = await raw(x.actor, r); assert.deepEqual(v.pages, []); assert.equal(v.snapshot_state, 'ATOMIC');
    }
    for (const overrides of [{ p_effective_at: 'null::timestamptz' }, { p_recorded_cutoff: 'null::timestamptz' },
      { p_recorded_cutoff: "'infinity'::timestamptz" }, { p_page_size: '0' }] as Record<string, string>[])
      assert.equal((await raw(x.actor, now, overrides)).type, 'HUB_TENANT_INVENTORY_UNKNOWN_V1');
    await c.rejects(c.svc(`begin isolation level repeatable read; ${call(x.actor, now)} commit;`), 'GV005');
  });

  const monitor = c.session('m16_bootstrap'); t.after(() => monitor.close());
  const session = (role: 'postgres' | 'service_role') => { const s = c.session(role); t.after(() => s.close()); return s; };
  const pid = async (s: ReturnType<typeof c.session>) => (await s.run('select pg_backend_pid();')).out.trim();
  async function blocked(waiter: string, holder: string) {
    for (let n = 0; n < 400; n++) {
      const state = (await monitor.run(`select coalesce((select wait_event_type from pg_stat_activity where pid=${waiter}),'')
        ||':'||(pg_blocking_pids(${waiter}) @> array[${holder}])::text;`)).out.trim();
      if (state === 'Lock:true') return;
      await delay(10);
    }
    assert.fail(`no observed lock wait: ${waiter} on ${holder}`);
  }
  await t.test('concurrent pagination and backdated cutoff race: one acquisition has one immutable page set; matching timestamps alone are insufficient', async () => {
    const y = await estate(['AGENT']), writer = session('postgres'), reader = session('service_role');
    const writerPid = await pid(writer), readerPid = await pid(reader);
    const pending = ['A-first', 'M-middle', 'Z-last'].map((label, i) => canonicalObjectKit(y.org, `race-${label}`, ['MCP_SERVER', 'TOOL', 'SKILL'][i],
      { proposedIdentity: { reference: label }, identity: label }));
    const edge = `race-edge-${randomUUID()}`, edgeState = `race-state-${randomUUID()}`, edgeDecision = `race-decision-${randomUUID()}`;
    const begin = await writer.run(`begin; lock table gov_repo.canonical_relationships in access exclusive mode;
      ${pending.map(k => k.sql).join('\n')}
      insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,
        authority_kind,authority_reference,reason_code,decided_at,relationship_candidate_id,relationship_type_code,contract_version,envelope,envelope_hash)
      values('${edgeDecision}','${y.org}','RELATIONSHIP','CREATE_NEW','RELATIONSHIP','HUMAN','fixture','MANUAL_APPROVAL',now(),
        'candidate-${edge}','EXPOSES','1.1','{}',repeat('a',64));
      insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,
        source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,recorded_at,created_by_decision_id)
      values('${edge}','${y.org}','${edgeState}','EXPOSES',${lit(pending[0].objectId)},'MCP_SERVER',${lit(pending[1].objectId)},'TOOL',now(),now(),'${edgeDecision}');`);
    assert.equal(begin.err, '', begin.err);
    const r = await requestAt(1); // pending rows' transaction timestamps precede BOTH explicit coordinates
    const reading = reader.run(call(y.actor, r));
    await blocked(readerPid, writerPid);
    const commit = await writer.run('commit;'); assert.equal(commit.err, '', commit.err);
    const result = await reading; assert.equal(result.err, '', result.err);
    const value = JSON.parse(lastLine(result.out)), entries = value.pages.flatMap((p: any) => p.members.map((m: any) => JSON.parse(m.payload)));
    assert.equal(value.snapshot_state, 'ATOMIC');
    assert.ok(entries.length === 1 || entries.length === 5, `torn objects/relationship population: ${entries.length}`);
    assert.equal(new Set(entries.map((e: any) => e.key)).size, entries.length);
    assert.deepEqual(entries.map((e: any) => e.key), entries.map((e: any) => e.key).sort());
    const later = await raw(y.actor, r);
    assert.equal(later.pages.length, 5, 'a new statement sees newly committed backdated objects AND relationship at the SAME coordinates');
    const oldProof = JSON.parse(value.proof.payload), newProof = JSON.parse(later.proof.payload);
    assert.notEqual(oldProof.database_snapshot, newProof.database_snapshot);
    const preserved = JSON.stringify(value.pages);
    const more = canonicalObjectKit(y.org, 'race-after-first', 'SKILL', { proposedIdentity: { reference: 'more' }, identity: 'more' });
    await c.owner(more.sql);
    assert.equal(JSON.stringify(value.pages), preserved, 'every page already materialized, unaffected by later commits');
    assert.equal(entries.length, value.pages.length, 'page_size=1: no duplicate or lost member');
  });
  await t.test('release revalidation: session expires while the inventory SQL is blocked; no populated result escapes', async () => {
    const writer = session('postgres'), reader = session('service_role');
    const writerPid = await pid(writer), readerPid = await pid(reader);
    assert.equal((await writer.run('begin; lock table gov_repo.canonical_relationships in access exclusive mode;')).err, '');
    const exp = Number(await c.owner('select floor(extract(epoch from clock_timestamp()))::bigint+2'));
    const reading = reader.run(call(x.actor, await requestAt(), { p_verified_session_exp: String(exp) }));
    await blocked(readerPid, writerPid);
    for (let n = 0; n < 300; n++) {
      if ((await monitor.run(`select floor(extract(epoch from clock_timestamp()))::bigint >= ${exp};`)).out.trim() === 't') break;
      await delay(15);
    }
    await writer.run('commit;');
    const value = await reading; assert.equal(value.err, '', value.err);
    assert.deepEqual(JSON.parse(lastLine(value.out)), { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' });
  });
  await t.test('revocation commits before the eligibility lock resolves: denied, with no stale snapshot result', async () => {
    const actor = await c.mkUser(x.org, [c.memberRole]), writer = session('postgres'), reader = session('service_role');
    const writerPid = await pid(writer), readerPid = await pid(reader);
    const held = await writer.run(`begin; update gov_repo.governance_users set status='suspended' where user_id='${actor.id}';`);
    assert.equal(held.err, '', held.err);
    const reading = reader.run(call(actor, await requestAt()));
    await blocked(readerPid, writerPid); await writer.run('commit;');
    const v = await reading; assert.equal(v.err, '', v.err);
    assert.equal(JSON.parse(lastLine(v.out)).type, 'HUB_ACCESS_DENIED_V1');
  });
});
