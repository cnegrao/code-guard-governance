import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  definerCapabilitySurfaceMigration, fullPrimaryChainMigrations,
} from '../helpers/disposable-m16-postgres';
import {
  fullChainCluster, newAgent, newOrg, newUser, r1Postflight, vectorLiteral,
} from '../helpers/m16-definer-surface-fixtures';

test('TA-002a-2: legacy RPC containment after every canonical migration (real disposable PG17)', { timeout: 900_000 }, async t => {
  const pg = await fullChainCluster(message => t.diagnostic(message));
  t.after(() => pg.stop());
  const { owner, svc, sql } = pg;
  await owner(r1Postflight());

  const directory = new URL('../../../../supabase/migrations/', import.meta.url);
  const migrations = readdirSync(directory).sort();
  assert.ok(migrations.every(name => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)));
  const applied = [...fullPrimaryChainMigrations(), definerCapabilitySurfaceMigration];
  assert.deepEqual(applied, migrations.slice(0, applied.length), 'exact historical prefix');
  for (const migration of migrations.slice(applied.length)) {
    // migrate() deliberately admits only historical M16/M17 horizons. As in the successor
    // fixtures, execute later canonical files verbatim through the same NOSUPERUSER owner.
    await owner(readFileSync(new URL(migration, directory), 'utf8'));
    t.diagnostic(`Executed canonical migration as postgres NOSUPERUSER: ${migration}`);
    applied.push(migration);
  }
  assert.deepEqual(applied, migrations, 'every canonical file executed verbatim, in timestamp order');
  assert.equal(await owner("select count(*) from pg_extension where extname='vector'"), '1', 'real pgvector required');
  assert.equal(await owner("select count(*) from pg_am where amname='hnsw'"), '1', 'no vector stand-in');
  t.diagnostic(`Complete canonical replay: ${applied.length} migrations; PG ${await owner('show server_version')}; pgvector ${await owner("select extversion from pg_extension where extname='vector'")}`);

  const vectorSchema = await owner("select quote_ident(extnamespace::regnamespace::text) from pg_extension where extname='vector'");
  const signature = `gov_repo.agent_semantic_search(${vectorSchema}.vector,uuid,character varying,integer,numeric)`;
  const org = await newOrg(owner, 'ta002a2');
  const user = await newUser(owner, org, 'TA-002a-2 fixture');
  const agent = await newAgent(owner, org, user, 'TA002A2');
  await owner(`insert into gov_repo.agent_embeddings(agent_id,embedding,content_text,content_hash,model_name,organisation_id,is_current)
    values('${agent}',${vectorLiteral},'Disposable local fixture',repeat('c',64),'fixture','${org}',true);`);
  const agentCall = `select agent_code from gov_repo.agent_semantic_search(${vectorLiteral}::${vectorSchema}.vector,'${org}',null,10,0.5)`;

  await t.test('agent_semantic_search preserves M16 owner/definer and effective ACLs, with no PUBLIC EXECUTE', async () => {
    const posture = JSON.parse(await owner(`select json_build_object(
      'count',(select count(*) from pg_proc where pronamespace='gov_repo'::regnamespace and proname='agent_semantic_search'),
      'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
      'anon',has_function_privilege('anon',p.oid,'EXECUTE'),
      'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
      'service_role',has_function_privilege('service_role',p.oid,'EXECUTE'),
      'public',exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE'))
      from pg_proc p where p.oid='${signature}'::regprocedure`));
    assert.deepEqual(posture, { count: 1, owner: 'govia_legacy_read_executor', definer: true,
      anon: false, authenticated: false, service_role: true, public: false });
    for (const role of ['anon', 'authenticated'] as const) {
      await assert.rejects(sql(agentCall, role), /42501: permission denied for function agent_semantic_search/, role);
    }
    assert.equal(await svc(agentCall), 'TA002A2', 'real service_role execution still returns the fixture');
  });

  await t.test('coding_memory_search has no overload and actual calls fail with undefined_function', async () => {
    assert.equal(await owner("select count(*) from pg_proc where pronamespace='gov_repo'::regnamespace and proname='coding_memory_search'"), '0');
    const call = `select * from gov_repo.coding_memory_search('${org}'::uuid,${vectorLiteral}::${vectorSchema}.vector,10,0.5::double precision)`;
    for (const role of ['postgres', 'service_role', 'anon', 'authenticated'] as const) {
      await assert.rejects(sql(call, role), /42883: function gov_repo\.coding_memory_search\([\s\S]*does not exist/, role);
    }
  });
});

// Isolate hostile DDL from the pristine replay: even rolled-back CREATE consumes OIDs.
// Later historical machine attestations embed those OIDs in the frozen routine fingerprint.
test('TA-002a-2: unchanged M16 guard rejects coding_memory_search (isolated historical PG17 catalog)', { timeout: 900_000 }, async t => {
  const pg = await fullChainCluster(message => t.diagnostic(message));
  t.after(() => pg.stop());
  const postflight = r1Postflight();
  await pg.owner(postflight);
  for (const security of ['invoker', 'definer']) {
    await assert.rejects(pg.bootstrapSql(`begin;
      create function gov_repo.coding_memory_search(uuid) returns integer
        language sql security ${security} as 'select 1';
      ${postflight}
      rollback;`), /NONCANONICAL_GOVERNANCE_ROOT_CONFLICT|CLOSED_SURFACE .*coding_memory_search/, security);
  }
  await pg.owner(postflight);
  assert.equal(await pg.owner("select count(*) from pg_proc where pronamespace='gov_repo'::regnamespace and proname='coding_memory_search'"), '0');
});
