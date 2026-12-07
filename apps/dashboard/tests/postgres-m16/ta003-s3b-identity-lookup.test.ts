import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { l14Cluster, lastLine, type Actor } from '../helpers/m16-l14-fixtures';
import { canonicalObjectKit, lit, named } from '../helpers/m16-governed-write-fixtures';
import { readTenantIdentity, TENANT_IDENTITY_RPC, type TenantIdentityMember, type TenantIdentityRequest, type TenantIdentityTransport } from '../../../../packages/assurance-hub-contracts/src/tenant-identity';
import { readTenantSubjectInventory, TENANT_INVENTORY_RPC, tenantSessionBinding } from '../../../../packages/assurance-hub-contracts/src/tenant-inventory';

const migration = '20261205010000_ta003_s3b_tenant_identity_lookup_v1.sql';
const dir = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const signature = '(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid';
const denied = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

test('TA-003-S3B PG17: exact mappings/lookup, snapshot-scoped completeness and S3A corrections A/B/C', { timeout: 1_200_000 }, async t => {
  const c = await l14Cluster(m => t.diagnostic(m), { horizon: 'M17S7B' });
  t.after(() => c.stop());
  for (const file of readdirSync(dir).filter(n => /^\d{14}_.*\.sql$/.test(n)
    && n > '20261019130000_m17_s7b_passport_risk_overlay_v1.sql' && n < migration).sort())
    await c.owner(readFileSync(join(dir, file), 'utf8'));
  const oldRoutines = () => c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p
    where pronamespace='gov_repo'::regnamespace and proname NOT IN ('${TENANT_INVENTORY_RPC}','${TENANT_IDENTITY_RPC}')`);
  const privileges = () => c.owner(`select jsonb_build_object(
    'relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),
    'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),
    'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))::text`);
  const before = await oldRoutines(), beforePrivileges = await privileges();
  await c.owner(readFileSync(join(dir, migration), 'utf8'));
  assert.equal(await oldRoutines(), before, 'every historical M16/M17 routine/body/config/ACL is intact');
  assert.equal(await privileges(), beforePrivileges, 'relation/default/member privileges and policies unchanged');
  const principal = (a: Actor) => ({ organisationId: a.org, actorUserId: a.id, credentialEpoch: a.epoch,
    issuedAtSeconds: Math.floor(Date.now() / 1000) - 10, expiresAtSeconds: Math.floor(Date.now() / 1000) + 3600 });
  const args = (a: Actor, r: TenantIdentityRequest, overrides: Record<string, string> = {}, rpc = TENANT_IDENTITY_RPC) => ({
    ...c.principal(a), p_effective_at: `${lit(r.effective_at)}::timestamptz`, p_recorded_cutoff: `${lit(r.recorded_cutoff)}::timestamptz`,
    p_page_size: String(r.page_size), p_acquisition_id: `'${randomUUID()}'::uuid`,
    ...(rpc === TENANT_IDENTITY_RPC ? { p_lookup_kind: r.lookup ? lit(r.lookup.kind) : 'null::text',
      p_lookup_canonical_object_id: r.lookup ? lit(r.lookup.canonical_object_id) : 'null::text' } : {}), ...overrides });
  const call = (a: Actor, r: TenantIdentityRequest, overrides: Record<string, string> = {}, rpc = TENANT_IDENTITY_RPC) =>
    `select gov_repo.${rpc}(${named(args(a, r, overrides, rpc))});`;
  const raw = async (a: Actor, r: TenantIdentityRequest, overrides: Record<string, string> = {}, rpc = TENANT_IDENTITY_RPC) =>
    JSON.parse(lastLine(await c.svc(call(a, r, overrides, rpc))));
  const transport = (mutate: (v: any) => any = v => v): TenantIdentityTransport => ({ async rpc(name, a) {
    assert.equal(name, TENANT_IDENTITY_RPC);
    const q = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === null ? 'null::text' : typeof v === 'number' ? String(v) : lit(v)]));
    return { data: mutate(JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)});`)))), error: null };
  } });
  const requestAt = async (lookup: TenantIdentityRequest['lookup'] = null, page_size = 1): Promise<TenantIdentityRequest> => {
    // Age fixtures past the server's versioned 100 ms safety margin.
    await c.owner('select pg_sleep(0.12)');
    const at = await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
    return { effective_at: at, recorded_cutoff: at, page_size, lookup };
  };
  let serial = 0;
  function kit(org: string, kind = 'AGENT', withProvenance = true) {
    const label = `s3b-${++serial}`, k = canonicalObjectKit(org, label, kind,
      { proposedIdentity: { reference: label }, identity: 'same-name-ação' });
    // Owner-only fixture mirrors the immutable records written atomically by
    // materialize_object_reconciliation; no production routine is replaced.
    const extra = `insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,actor_reference,
      subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
      values('auth-${label}','${org}','fixture','CANDIDATE',${lit(k.candidate)},'CREATE_NEW','ALLOW',now(),'fixture');
    insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,
      authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
      values('inv-${label}','cmd-${label}','fp-${label}','${org}','auth-${label}','decision-${label}','CREATE_NEW','HUMAN','fixture',now(),'MANUAL_APPROVAL');
    insert into gov_repo.materialization_operations(materialization_operation_id,organisation_id,reconciliation_decision_id,invocation_id,
      decision_family,outcome,status,idempotency_fingerprint,resulting_canonical_object_id,applied_at)
      select 'op-${label}','${org}','decision-${label}','inv-${label}','OBJECT','CREATE_NEW','APPLIED',repeat('a',64),${lit(k.objectId)},valid_from
      from gov_repo.canonical_normalized_object_mappings where mapping_id='mapping-${label}';
    insert into gov_repo.outbox_events(organisation_id,event_type,payload,payload_hash,occurred_at)
      select '${org}','GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED',p,encode(sha256(convert_to(p::text,'UTF8')),'hex'),now()
      from (select jsonb_build_object('organisationId','${org}','reconciliationDecisionId','decision-${label}',
        'materializationOperationId','op-${label}','canonicalObjectId',${lit(k.objectId)},'outcome','CREATE_NEW','mappingId','mapping-${label}') p) e;`;
    return { ...k, sql: k.sql + (withProvenance ? extra : '') };
  }
  async function estate(kinds: string[]) {
    const org = await c.newOrg(), actor = await c.mkUser(org, [c.memberRole]), kits = kinds.map(kind => kit(org, kind));
    if (kits.length) await c.owner(kits.map(k => k.sql).join('\n'));
    return { org, actor, kits };
  }
  const x = await estate(['AGENT', 'MODEL', 'TOOL']), foreign = await estate(['AGENT']), empty = await estate([]);

  await t.test('exact owner/transport ACLs and private eligibility; no anon/authenticated/PUBLIC or historical privilege change', async () => {
    for (const rpc of [TENANT_INVENTORY_RPC, TENANT_IDENTITY_RPC]) {
      const sig = `gov_repo.${rpc}${signature}${rpc === TENANT_IDENTITY_RPC ? ',text,text)' : ')'}`;
      assert.equal(await c.owner(`select pg_get_userbyid(proowner)='postgres' and prosecdef and provolatile='v'
        and proconfig @> array['search_path=pg_catalog, pg_temp','TimeZone=UTC','DateStyle=ISO, YMD','lock_timeout=5s']
        from pg_proc where oid='${sig}'::regprocedure`), 't');
      assert.equal(await c.owner(`select proacl::text from pg_proc where oid='${sig}'::regprocedure`), '{postgres=X/postgres,service_role=X/postgres}');
      for (const role of ['anon','authenticated'] as const) await c.rejects(c.sql(call(x.actor, await requestAt(), {}, rpc), role), '42501');
    }
    assert.equal(await c.owner(`select has_function_privilege('service_role','gov_repo.l14_session_basis_v1(uuid,uuid,bigint,bigint,timestamptz)','execute')`), 'f');
  });
  await t.test('R-IDENTITY exact source tuples, same-name objects stay distinct, all pages share one snapshot and both times', async () => {
    const r = await requestAt(), v = await readTenantIdentity(transport(), principal(x.actor), r);
    assert.equal(v.type, 'HUB_TENANT_IDENTITY_V1');
    if (v.type !== 'HUB_TENANT_IDENTITY_V1') return;
    assert.equal(v.subjects.length, 3); assert.equal(v.mappings.length, 3); assert.equal(v.members.length, 6);
    assert.equal(v.inventory_complete_for_database_snapshot, v.snapshot.database_snapshot);
    assert.equal(v.evaluation.state, 'UNKNOWN'); assert.equal(v.exposure.state, 'HOLD');
    for (const k of x.kits) {
      const m: TenantIdentityMember = v.mappings.find(entry => entry.subject.identity.canonical_object_id === k.objectId)!;
      assert.equal(m.mapping!.source_connection_id, k.connection); assert.equal(m.mapping!.source_external_id, k.externalId);
      assert.equal(m.mapping!.normalized_object_identity, k.identity); assert.equal(m.mapping!.candidate_id, k.candidate);
      assert.ok(m.recorded_at <= r.recorded_cutoff && m.effective_from <= r.effective_at);
    }
    assert.ok(!JSON.stringify(v).includes(foreign.kits[0].objectId));
  });
  await t.test('R-LOOKUP exact org/kind/canonical ID; foreign identity indistinguishable from absent; no case/name/legacy fallback', async () => {
    const k = x.kits[0], lookup = { kind: 'AGENT' as const, canonical_object_id: k.objectId };
    const found = await readTenantIdentity(transport(), principal(x.actor), await requestAt(lookup));
    assert.equal(found.type, 'HUB_TENANT_IDENTITY_V1');
    if (found.type === 'HUB_TENANT_IDENTITY_V1') { assert.equal(found.lookup_state, 'FOUND'); assert.equal(found.mappings.length, 1); }
    for (const id of [foreign.kits[0].objectId, 'absent', k.identity, k.objectId.toUpperCase()]) {
      const v = await readTenantIdentity(transport(), principal(x.actor), await requestAt({ ...lookup, canonical_object_id: id }));
      assert.equal(v.type, 'HUB_TENANT_IDENTITY_V1');
      if (v.type === 'HUB_TENANT_IDENTITY_V1') { assert.equal(v.lookup_state, 'ABSENT'); assert.deepEqual(v.members, []); }
    }
    const wrongKind = await readTenantIdentity(transport(), principal(x.actor), await requestAt({ kind: 'MODEL', canonical_object_id: k.objectId }));
    assert.ok(wrongKind.type === 'HUB_TENANT_IDENTITY_V1' && wrongKind.lookup_state === 'ABSENT');
  });
  await t.test('forged/revoked/expired principals and valid cross-org IDs deny with one target-free envelope in both RPCs', async () => {
    const r = await requestAt(), revoked = await c.mkUser(x.org, [c.memberRole]);
    await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
    for (const rpc of [TENANT_INVENTORY_RPC, TENANT_IDENTITY_RPC]) {
      for (const override of [
        { p_verified_organisation_id: lit(foreign.org) }, { p_verified_organisation_id: lit(randomUUID()) },
        { p_verified_actor_user_id: lit(foreign.actor.id) }, { p_verified_actor_user_id: lit(randomUUID()) },
        { p_verified_credential_epoch: "'2000-01-01'::timestamptz" }, { p_verified_session_iat: '1', p_verified_session_exp: '2' },
      ] as Record<string,string>[]) assert.deepEqual(await raw(x.actor, r, override, rpc), denied);
      assert.deepEqual(await raw(revoked, r, {}, rpc), denied);
    }
  });
  await t.test('B: adapter recomputes actor/iat/exp/epoch framing; correctly rehashed adulterated proofs become UNKNOWN', async () => {
    const r = await requestAt(), p = principal(x.actor);
    for (const altered of [{ ...p, actorUserId: foreign.actor.id }, { ...p, issuedAtSeconds: p.issuedAtSeconds - 1 },
      { ...p, expiresAtSeconds: p.expiresAtSeconds + 1 }, { ...p, credentialEpoch: '2000-01-01T00:00:00.000000Z' }]) {
      const mutate = (v: any) => { const proof = JSON.parse(v.proof.payload); proof.session_binding = tenantSessionBinding(altered);
        v.proof.payload = JSON.stringify(proof); v.proof.digest = hash(v.proof.payload); return v; };
      assert.equal((await readTenantIdentity(transport(mutate), p, r)).type, 'HUB_TENANT_IDENTITY_UNKNOWN_V1');
    }
  });
  await t.test('partial/failed pages and missing temporal mapping provenance discard the entire acquisition', async () => {
    const r = await requestAt();
    for (const mutate of [(v: any) => { v.pages.pop(); return v; }, (v: any) => { v.pages.reverse(); return v; },
      (v: any) => { v.pages[1] = v.pages[0]; return v; }, (v: any) => { v.complete = false; return v; }]) {
      const v = await readTenantIdentity(transport(mutate), principal(x.actor), r);
      assert.equal(v.type, 'HUB_TENANT_IDENTITY_UNKNOWN_V1'); assert.ok(!('members' in v));
    }
    assert.equal((await readTenantIdentity({ async rpc() { return { data: null, error: foreign.org }; } }, principal(x.actor), r)).type, 'HUB_TENANT_IDENTITY_UNKNOWN_V1');
    const broken = await estate([]); await c.owner(kit(broken.org, 'AGENT', false).sql);
    assert.equal((await readTenantIdentity(transport(), principal(broken.actor), await requestAt())).type, 'HUB_TENANT_IDENTITY_UNKNOWN_V1');
    const zero = await readTenantIdentity(transport(), principal(empty.actor), r);
    assert.ok(zero.type === 'HUB_TENANT_IDENTITY_V1' && zero.members.length === 0 && zero.evaluation.state === 'UNKNOWN');
  });
  const sessions: ReturnType<typeof c.session>[] = [];
  const session = (role: 'postgres' | 'service_role' | 'm16_bootstrap') => { const s = c.session(role); sessions.push(s); return s; };
  t.after(async () => { for (const s of sessions) await s.close(); });
  const monitor = session('m16_bootstrap');
  const pid = async (s: ReturnType<typeof c.session>) => (await s.run('select pg_backend_pid();')).out.trim();
  async function blocked(waiter: string, holder: string) {
    for (let n = 0; n < 400; n++) {
      const state = await monitor.run(`select coalesce((select wait_event_type from pg_stat_activity where pid=${waiter}),'')||':'||(pg_blocking_pids(${waiter}) @> array[${holder}])::text;`);
      if (state.out.trim() === 'Lock:true') return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('expected lock wait not observed');
  }
  await t.test('A: uncommitted writer, near-read cutoff rejected; older cutoff completeness bound only to its database_snapshot', async () => {
    const y = await estate(['AGENT']), writer = session('postgres'), pending = kit(y.org, 'MODEL');
    try {
    assert.equal((await writer.run(`begin; ${pending.sql}`)).err, '');
    const r = await requestAt();
    for (const rpc of [TENANT_INVENTORY_RPC, TENANT_IDENTITY_RPC])
      assert.match((await raw(y.actor, r, { p_recorded_cutoff: 'clock_timestamp()' }, rpc)).type, /UNKNOWN/);
    const first = await readTenantIdentity(transport(), principal(y.actor), r);
    assert.ok(first.type === 'HUB_TENANT_IDENTITY_V1' && first.subjects.length === 1);
    assert.equal((await writer.run('commit;')).err, '');
    const second = await readTenantIdentity(transport(), principal(y.actor), r);
    assert.ok(second.type === 'HUB_TENANT_IDENTITY_V1' && second.subjects.length === 2);
    assert.notEqual(first.inventory_complete_for_database_snapshot, second.inventory_complete_for_database_snapshot);
    } finally { await writer.run('rollback;'); }
  });
  await t.test('single-statement READ COMMITTED cutoff race across object/mapping internal pages never tears membership', async () => {
    const y = await estate(['AGENT']), writer = session('postgres'), reader = session('service_role');
    const wp = await pid(writer), rp = await pid(reader), pending = kit(y.org, 'MODEL');
    assert.equal((await writer.run(`begin; lock table gov_repo.canonical_normalized_object_mappings in access exclusive mode; ${pending.sql}`)).err, '');
    const r = await requestAt(), reading = reader.run(call(y.actor, r));
    await blocked(rp, wp); assert.equal((await writer.run('commit;')).err, '');
    const v = await reading; assert.equal(v.err, '', v.err);
    const wire = JSON.parse(lastLine(v.out)), entries = wire.pages.flatMap((p: any) => p.members.map((m: any) => JSON.parse(m.payload)));
    assert.ok(entries.length === 2 || entries.length === 4);
    for (const m of entries.filter((m: any) => m.mapping)) assert.ok(entries.some((o: any) => !o.mapping && o.subject.identity.canonical_object_id === m.subject.identity.canonical_object_id));
    assert.equal(new Set(entries.map((m: any) => m.key)).size, entries.length);
  });
  await t.test('C: locked existing org and nonexistent org have identical denial, GV005 also collapses in both RPCs', async () => {
    const writer = session('postgres'), reader = session('service_role'), wp = await pid(writer), rp = await pid(reader), r = await requestAt();
    assert.equal((await writer.run(`begin; select 1 from gov_repo.organisations where organisation_id='${x.org}' for update;`)).err, '');
    for (const rpc of [TENANT_INVENTORY_RPC, TENANT_IDENTITY_RPC]) {
      const reading = reader.run(call(x.actor, r)); await blocked(rp, wp);
      const result = await reading; assert.equal(result.err, '', result.err);
      const locked = JSON.parse(lastLine(result.out)); assert.deepEqual(locked, denied);
      assert.deepEqual(await raw(x.actor, r, { p_verified_organisation_id: lit(randomUUID()) }, rpc), locked);
      const rr = await reader.run(`begin isolation level repeatable read; ${call(x.actor, r)} commit;`);
      assert.equal(rr.err, '', rr.err); assert.deepEqual(JSON.parse(lastLine(rr.out)), denied);
    }
    assert.equal((await writer.run('rollback;')).err, '');
  });
  await t.test('release revalidation expires during identity materialization; no populated result escapes', async () => {
    const writer = session('postgres'), reader = session('service_role'), wp = await pid(writer), rp = await pid(reader);
    const r = await requestAt();
    assert.equal((await writer.run('begin; lock table gov_repo.canonical_normalized_object_mappings in access exclusive mode;')).err, '');
    const exp = Number(await c.owner('select floor(extract(epoch from clock_timestamp()))::bigint+2'));
    const reading = reader.run(call(x.actor, r, { p_verified_session_exp: String(exp) }));
    await blocked(rp, wp);
    for (let n = 0; n < 250; n++) {
      if ((await monitor.run(`select floor(extract(epoch from clock_timestamp()))::bigint>=${exp}`)).out.trim() === 't') break;
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    await writer.run('commit;'); const result = await reading; assert.equal(result.err, '', result.err);
    assert.deepEqual(JSON.parse(lastLine(result.out)), denied);
  });
  // Exercise the corrected S3A adapter against the new catalog, not only its old migration test.
  await t.test('corrected S3A live adapter binds session and snapshot completeness', async () => {
    const p = principal(x.actor), r = await requestAt();
    const v = await readTenantSubjectInventory({ async rpc(name, a) {
      const q = Object.fromEntries(Object.entries(a).map(([k,v]) => [k, typeof v === 'number' ? String(v) : lit(v)]));
      return { data: JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)})`))), error: null };
    } }, p, r);
    assert.ok(v.type === 'HUB_TENANT_INVENTORY_V1' && v.inventory_complete_for_database_snapshot === v.snapshot.database_snapshot);
  });
});
