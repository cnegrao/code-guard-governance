import assert from 'node:assert/strict';
import {rm0Differential} from '../helpers/ta003-rm0-differential';
import {rm1aDifferential} from '../helpers/ta003-rm1a-differential';
import {rm1bDependencyDifferential} from '../helpers/ta003-rm1b-dependency-fixtures';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { l14Cluster, lastLine, type Actor } from '../helpers/m16-l14-fixtures';
import { canonicalObjectKit, lit, named } from '../helpers/m16-governed-write-fixtures';
import { readTenantSupport, TENANT_SUPPORT_RPC, type TenantSupportTransport } from '../../../../packages/assurance-hub-contracts/src/tenant-support';
import { readTenantIdentity, TENANT_IDENTITY_RPC } from '../../../../packages/assurance-hub-contracts/src/tenant-identity';
import { readTenantSubjectInventory, TENANT_INVENTORY_RPC, tenantSessionBinding, type TenantInventoryRequest } from '../../../../packages/assurance-hub-contracts/src/tenant-inventory';

const migration = '20261207021500_ta003_s3c_evidence_profiles_v1.sql';
const dir = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const denied = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

test('TA-003-S3C PG17: exact evidence/run/profile/reconciliation closure and S3B minor corrections', { timeout: 1_200_000 }, async t => {
  let c = await l14Cluster(m => t.diagnostic(m), { horizon: 'M17S7B' });
  t.after(() => c.stop());
  for (const f of readdirSync(dir).filter(n => /^\d{14}_.*\.sql$/.test(n)
    && n > '20261019130000_m17_s7b_passport_risk_overlay_v1.sql' && n < migration).sort()) await c.owner(readFileSync(join(dir,f),'utf8'));
  const old = () => c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace
    and proname not in ('${TENANT_SUPPORT_RPC}','${TENANT_INVENTORY_RPC}','${TENANT_IDENTITY_RPC}')`);
  const privs = () => c.owner(`select jsonb_build_object('relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),
    'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))::text`);
  const before = await old(), beforePrivs = await privs();
  await c.owner(readFileSync(join(dir,migration),'utf8'));
  assert.equal(await old(),before,'all historical M16/M17 routine bodies/config/ACL unchanged');
  assert.equal(await privs(),beforePrivs,'no relation/default/member privilege change');
  // Published V1 remains immutable. Exercise the current adapter against its
  // separately registered additive blocking-review correction.
  const priorPrivileges=await privs(),priorRoutines=await old();
  await c.owner(readFileSync(join(dir,'20261207190000_ta003_s3c_admission_paths_v2.sql'),'utf8'));
  assert.equal(await privs(),priorPrivileges);assert.equal(await old(),priorRoutines);
  c=await rm0Differential(c,'20261207190000_ta003_s3c_admission_paths_v2.sql');
  const rm1aActive=process.env.TA003_RM1A_PROJECTION==='1';
  const rm1a=rm1aActive?await rm1aDifferential(c):null;
  if(rm1a)c=rm1a.wrapped;
  if(process.env.TA003_RM1B_DEPENDENCY==='1')c=(await rm1bDependencyDifferential(c)).wrapped;
  const step=(name:string,body:()=>Promise<void>)=>{rm1a?.setFixture(name);return t.test(name,body);};
  const principal = (a: Actor) => ({ organisationId:a.org,actorUserId:a.id,credentialEpoch:a.epoch,
    issuedAtSeconds:Math.floor(Date.now()/1000)-10,expiresAtSeconds:Math.floor(Date.now()/1000)+3600 });
  const at = async (): Promise<TenantInventoryRequest> => {
    await c.owner('select pg_sleep(0.12)');
    const time = await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
    return { effective_at:time,recorded_cutoff:time,page_size:2 };
  };
  const call = (a: Actor,r: TenantInventoryRequest,rpc=TENANT_SUPPORT_RPC,override:Record<string,string>={}) =>
    `select gov_repo.${rpc}(${named({...c.principal(a),p_effective_at:lit(r.effective_at),p_recorded_cutoff:lit(r.recorded_cutoff),
      p_page_size:String(r.page_size),p_acquisition_id:lit(randomUUID()),...(rpc===TENANT_IDENTITY_RPC?{p_lookup_kind:'null::text',p_lookup_canonical_object_id:'null::text'}:{}),...override})});`;
  const raw = async (a:Actor,r:TenantInventoryRequest,rpc=TENANT_SUPPORT_RPC,o:Record<string,string>={}) => JSON.parse(lastLine(await c.svc(call(a,r,rpc,o))));
  const transport = (mutate:(v:any)=>any=v=>v):TenantSupportTransport => ({async rpc(name,args){
    const q=Object.fromEntries(Object.entries(args).map(([k,v])=>[k,typeof v==='number'?String(v):lit(v)]));
    return {data:mutate(JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)})`)))),error:null};
  }});
  let serial=0;
  function kit(org:string,kind='AGENT',parent?:string,support=true) {
    const label=`s3c-${++serial}`,evidence=`evidence-${label}`,assertion=`assertion-${label}`;
    const k=canonicalObjectKit(org,label,kind,{proposedIdentity:{reference:label},identity:`candidate:${label}`});
    const envelope=lit(JSON.stringify({assertionIds:support?[assertion]:[],evidenceIds:support?[evidence]:[]}));
    let sql=k.sql.replaceAll("'{}'",envelope);
    if(parent)sql=sql.replace('match_method,valid_from)','match_method,valid_from,parent_canonical_object_id)')
      .replace("'MANUAL',now());",`'MANUAL',now(),${lit(parent)});`);
    sql=`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash)
      values('${org}',${lit(evidence)},'HASH_ONLY',now(),repeat('a',64),'1.0','{}',repeat('a',64));\n`+sql;
    sql+=`insert into gov_repo.source_assertion_evidence values('${org}',${lit(assertion)},${lit(evidence)});
    insert into gov_repo.reconciliation_decision_assertions values('decision-${label}','${org}',${lit(assertion)});
    insert into gov_repo.reconciliation_decision_evidence values('decision-${label}','${org}',${lit(evidence)});
    insert into gov_repo.review_subjects(review_subject_id,organisation_id,finding_id,candidate_kind,source_connection_id,source_external_type,source_external_id,state,detected_at)
      values('review-${label}','${org}','finding-${label}','${kind}',${lit(k.connection)},'source',${lit(k.externalId)},'CERTIFIED',now());
    insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,review_subject_id,actor_reference,subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
      values('auth-${label}','${org}','review-${label}','fixture-admin','CANDIDATE',${lit(k.candidate)},'CREATE_NEW','ALLOW',now(),'fixture');
    insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,review_subject_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
      values('inv-${label}','cmd-${label}','fp-${label}','${org}','review-${label}','auth-${label}','decision-${label}','CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL');
    insert into gov_repo.materialization_operations(materialization_operation_id,organisation_id,reconciliation_decision_id,invocation_id,decision_family,outcome,status,idempotency_fingerprint,resulting_canonical_object_id,applied_at)
      select 'op-${label}','${org}','decision-${label}','inv-${label}','OBJECT','CREATE_NEW','APPLIED',repeat('a',64),${lit(k.objectId)},valid_from
      from gov_repo.canonical_normalized_object_mappings where mapping_id='mapping-${label}';
    insert into gov_repo.outbox_events(organisation_id,event_type,payload,payload_hash,occurred_at)
      select '${org}','GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED',p,encode(sha256(convert_to(p::text,'UTF8')),'hex'),now()
      from (select jsonb_build_object('organisationId','${org}','reconciliationDecisionId','decision-${label}','materializationOperationId','op-${label}',
        'canonicalObjectId',${lit(k.objectId)},'outcome','CREATE_NEW','mappingId','mapping-${label}') p) v;
    update gov_repo.acquisition_runs set status='SUCCEEDED',completed_at=clock_timestamp() where run_id='run-${label}';`;
    if(!support)sql=sql.replace(/^\s*insert into gov_repo.reconciliation_decision_(?:assertions|evidence)[^\n]*\n/gm,'\n');
    return {...k,label,evidence,assertion,sql};
  }
  async function estate(profile=false,support=true) {
    const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]),parent=kit(org,'AGENT',undefined,support),version=profile?kit(org,'AGENT_VERSION',parent.objectId,support):null;
    await c.owner(parent.sql+(version?.sql??''));
    if(version)await c.owner(`insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
      values('${org}','proposal-${version.label}',${lit(version.candidate)},'sha256','1',repeat('b',64),'1.0');
    insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
      values('${org}',${lit(version.objectId)},'proposal-${version.label}','sha256','1',repeat('b',64));
    ${support?`insert into gov_repo.agent_version_technical_profile_proposal_field_assertions values('${org}','proposal-${version.label}','behaviorFingerprint',${lit(version.assertion)});
    insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${org}','proposal-${version.label}','behaviorFingerprint',${lit(version.evidence)});
    insert into gov_repo.agent_version_technical_profile_field_assertions values('${org}',${lit(version.objectId)},'behaviorFingerprint',${lit(version.assertion)});
    insert into gov_repo.agent_version_technical_profile_field_evidence values('${org}',${lit(version.objectId)},'behaviorFingerprint',${lit(version.evidence)});`:''}
    insert into gov_repo.agent_version_technical_profile_materializations values('mat-${version.label}','${org}',${lit(version.objectId)},'proposal-${version.label}','APPLIED',now(),now());`);
    return {org,actor,parent,version};
  }
  const x=await estate(true),foreign=await estate(true);
  await step('exact ACLs, resolver versions, same snapshot complete pages and closed metadata without raw envelopes or scan counts',async()=>{
    for(const rpc of [TENANT_SUPPORT_RPC,TENANT_INVENTORY_RPC,TENANT_IDENTITY_RPC]) {
      const sig=`gov_repo.${rpc}(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid${rpc===TENANT_IDENTITY_RPC?',text,text':''})`;
      assert.equal(await c.owner(`select proacl::text from pg_proc where oid='${sig}'::regprocedure`),'{postgres=X/postgres,service_role=X/postgres}');
      for(const role of ['anon','authenticated'] as const)await c.rejects(c.sql(call(x.actor,await at(),rpc),role),'42501');
    }
    const r=await at(),v=await readTenantSupport(transport(),principal(x.actor),r);
    assert.equal(v.type,'HUB_TENANT_SUPPORT_V1',JSON.stringify(v));
    if(v.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.equal(v.pages_complete_for_database_snapshot,v.snapshot.database_snapshot);assert.equal(v.complete,false);
    for(const id of ['PROFILE','RUNS','EVIDENCE','RECONCILIATION'])assert.ok(v.components.some(c=>c.component===id&&!c.complete&&c.temporal_state==='UNKNOWN'));
    assert.equal(v.evaluation.state,'UNKNOWN');assert.equal(v.exposure.state,'HOLD');
    for(const type of ['OBJECT','MAPPING','PROFILE','PROPOSAL','APPLICATION','DECISION','INVOCATION','AUTHORIZATION','REVIEW','ASSERTION','EVIDENCE','RUN','JUNCTION'])assert.ok(v.members.some(m=>m.record_type===type),type);
    assert.ok(!JSON.stringify(v).includes(foreign.parent.objectId));
    assert.ok(!JSON.stringify(v).includes('artifacts_scanned'));assert.ok(!JSON.stringify(v).includes('"envelope":'));
    assert.ok(v.members.every(m=>m.organisation_id===x.org&&(m.temporal.state==='UNKNOWN'
      ? m.effective_from===null&&m.recorded_at===null : m.effective_from!==null&&m.recorded_at!==null&&m.effective_from<=r.effective_at&&m.recorded_at<=r.recorded_cutoff)));
    for(const [rpc,version]of [[TENANT_INVENTORY_RPC,'TA003_S3A_V2'],[TENANT_IDENTITY_RPC,'TA003_S3B_V2']])assert.equal(JSON.parse((await raw(x.actor,r,rpc)).proof.payload).resolver_version,version);
  });
  await step('forged/revoked/expired principals: target-free denial before any support acquisition',async()=>{
    const r=await at(),revoked=await c.mkUser(x.org,[c.memberRole]);await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
    for(const overrides of [{p_verified_organisation_id:lit(foreign.org)},{p_verified_actor_user_id:lit(foreign.actor.id)},
      {p_verified_actor_user_id:lit(randomUUID())},{p_verified_session_iat:'1',p_verified_session_exp:'2'},{p_verified_credential_epoch:"'2000-01-01'"}] as Record<string,string>[])assert.deepEqual(await raw(x.actor,r,TENANT_SUPPORT_RPC,overrides),denied);
    assert.deepEqual(await raw(revoked,r),denied);
  });
  await step('partial acquisition and unsupported temporal profile/run states discard the whole component',async()=>{
    const r=await at();
    for(const mutate of [(v:any)=>{v.pages.pop();return v;},(v:any)=>{v.pages.reverse();return v;},(v:any)=>{v.complete=true;return v;},(v:any)=>{v.pages[1]=v.pages[0];return v;}]) {
      const v=await readTenantSupport(transport(mutate),principal(x.actor),r);assert.equal(v.type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');assert.ok(!('members'in v));
    }
    for(const status of ['RUNNING','PARTIAL','FAILED','CANCELLED']){
      const y=await estate();await c.owner(`update gov_repo.acquisition_runs set status='${status}',completed_at=${status==='RUNNING'?'null':'clock_timestamp()'} where run_id='run-${y.parent.label}'`);
      assert.match((await raw(y.actor,await at())).type,/UNKNOWN/);
    }
    const y=await estate(true),cutoff=await at();await c.owner(`update gov_repo.agent_version_technical_profiles set revision=revision+1,updated_at=clock_timestamp() where organisation_id='${y.org}'`);
    const current=await readTenantSupport(transport(),principal(y.actor),cutoff);
    assert.ok(current.type==='HUB_TENANT_SUPPORT_V1'&&!current.complete&&current.members.some(m=>m.record_type==='PROFILE'&&m.temporal.state==='UNKNOWN'&&m.recorded_at===null));
    const emptyOrg=await c.newOrg(),emptyActor=await c.mkUser(emptyOrg,[c.memberRole]),empty=await readTenantSupport(transport(),principal(emptyActor),await at());
    assert.ok(empty.type==='HUB_TENANT_SUPPORT_V1'&&empty.members.length===0&&empty.evaluation.state==='UNKNOWN');
  });
  await step('every new junction rejects valid foreign evidence/assertion/run/profile/proposal/decision/review/authorization IDs',async()=>{
    const scenarios=[
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.reconciliation_decision_evidence values('decision-${y.parent.label}','${y.org}',${lit(foreign.parent.evidence)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.reconciliation_decision_assertions values('decision-${y.parent.label}','${y.org}',${lit(foreign.parent.assertion)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.source_assertions set run_id='run-${foreign.parent.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.agent_version_technical_profiles set source_proposal_id='proposal-${foreign.version!.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.agent_version_technical_profile_field_evidence values('${y.org}',${lit(y.version!.objectId)},'behaviorFingerprint',${lit(foreign.parent.evidence)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.agent_version_technical_profile_field_assertions values('${y.org}',${lit(y.version!.objectId)},'behaviorFingerprint',${lit(foreign.parent.assertion)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${y.org}','proposal-${y.version!.label}','behaviorFingerprint',${lit(foreign.parent.evidence)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.agent_version_technical_profile_proposal_field_assertions values('${y.org}','proposal-${y.version!.label}','behaviorFingerprint',${lit(foreign.parent.assertion)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.reconciliation_invocations set review_subject_id='review-${foreign.parent.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.reconciliation_invocations set authorization_decision_id='auth-${foreign.parent.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.canonical_objects set created_by_decision_id='decision-${foreign.parent.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`insert into gov_repo.source_assertion_evidence values('${y.org}',${lit(y.parent.assertion)},${lit(foreign.parent.evidence)});`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.agent_version_technical_profile_materializations set proposal_id='proposal-${foreign.version!.label}' where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.agent_version_technical_profile_proposals set agent_version_candidate_id=${lit(foreign.version!.candidate)} where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.reconciliation_decisions set subject_candidate_id=${lit(foreign.parent.candidate)} where organisation_id='${y.org}' and family='OBJECT';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.authorization_decisions set subject_candidate_id=${lit(foreign.parent.candidate)} where organisation_id='${y.org}';`,
      (y:Awaited<ReturnType<typeof estate>>)=>`update gov_repo.review_subjects set finding_id='finding-${foreign.parent.label}' where organisation_id='${y.org}';`,
    ];
    // Existing immutable rules intentionally swallow updates. Hostile fixtures use bootstrap-only
    // catalog DDL, never production function replacement; prove the injected FK-bypass row exists.
    for(const [i,attack]of scenarios.entries()){
      const y=await estate(true);
      const attackSql=attack(y);
      const table=/^(?:insert into|update) gov_repo\.(\w+)/.exec(attackSql)![1];
      const rules=await c.owner(`select coalesce(string_agg(format('alter table gov_repo.%I disable rule %I;',c.relname,r.rulename),' '),'') from pg_rewrite r join pg_class c on c.oid=r.ev_class where c.oid='gov_repo.${table}'::regclass and r.rulename<>'_RETURN'`);
      const enable=rules.replaceAll('disable rule','enable rule');
      if(rm1aActive){
        // The projection rejects the foreign reference even with native FKs bypassed.
        // Flush its deferred event before fixture-only rule restoration (55006).
        await assert.rejects(c.sql(`begin; set local session_replication_role=replica; ${rules} ${attackSql.replace(/;$/,' returning 1;')}
          set constraints gov_repo.hub_rm_project immediate; ${enable} commit;`,'m16_bootstrap'),/HUB_RM_SOURCE_REFERENCE_BINDING/,`attack ${i}`);
        assert.equal((await raw(y.actor,await at())).type,'HUB_TENANT_SUPPORT_WIRE_V1','rejected source mutation leaves the original fixture intact');
      }else{
        const result=await c.sql(`begin; set local session_replication_role=replica; ${rules} ${attackSql.replace(/;$/,' returning 1;')} ${enable} commit;`,'m16_bootstrap');
        assert.match(result,/\b1\b/,`attack ${i} must actually change a row`);
        assert.match((await raw(y.actor,await at())).type,/UNKNOWN/,`attack ${i}`);
      }
    }
  });
  const sessions:ReturnType<typeof c.session>[]=[];
  const session=(role:'postgres'|'service_role'|'m16_bootstrap')=>{const s=c.session(role);sessions.push(s);return s;};
  t.after(async()=>{for(const s of sessions)await s.close();});
  const monitor=session('m16_bootstrap');
  const pid=async(s:ReturnType<typeof c.session>)=>{const v=await s.run('select pg_backend_pid();');assert.equal(v.err,'');assert.match(v.out,/^\d+$/);return v.out.trim();};
  async function blocked(reader:string,writer:string){for(let i=0;i<400;i++){
    const probe=await monitor.run(`select coalesce((select wait_event_type from pg_stat_activity where pid=${reader}),'')||':'||(pg_blocking_pids(${reader}) @> array[${writer}])::text;`);
    assert.equal(probe.err,'');if(probe.out.trim()==='Lock:true')return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }assert.fail('expected real lock wait');}
  await step('minor 1: mapping uniqueness counts all origin rows BEFORE temporal filtering',async()=>{
    const y=await estate(),r=await at();
    await c.owner(`insert into gov_repo.outbox_events(organisation_id,event_type,payload,payload_hash,occurred_at,created_at)
      select organisation_id,event_type,payload,payload_hash,occurred_at,clock_timestamp()+interval '1 day' from gov_repo.outbox_events where payload->>'mappingId'='mapping-${y.parent.label}'`);
    for(const rpc of [TENANT_IDENTITY_RPC,TENANT_SUPPORT_RPC])assert.match((await raw(y.actor,r,rpc)).type,/UNKNOWN/);
  });
  await step('minor 2: 55P03 before initial authorization denies; after authorization UNKNOWN across all three RPCs',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at();
    try{
      for(const rpc of [TENANT_INVENTORY_RPC,TENANT_IDENTITY_RPC,TENANT_SUPPORT_RPC]){
        assert.equal((await writer.run(`begin; select 1 from gov_repo.organisations where organisation_id='${x.org}' for update;`)).err,'');
        let pending=reader.run(call(x.actor,r,rpc));await blocked(rp,wp);let v=await pending;assert.equal(v.err,'');assert.deepEqual(JSON.parse(lastLine(v.out)),denied);await writer.run('rollback;');
        const table=rpc===TENANT_INVENTORY_RPC?'canonical_relationships':rpc===TENANT_IDENTITY_RPC?'canonical_normalized_object_mappings':'discovery_evidence';
        assert.equal((await writer.run(`begin; lock table gov_repo.${table} in access exclusive mode;`)).err,'');
        pending=reader.run(call(x.actor,r,rpc));await blocked(rp,wp);v=await pending;assert.equal(v.err,'');const unknown=JSON.parse(lastLine(v.out));assert.match(unknown.type,/UNKNOWN/);assert.ok(!('members'in unknown));await writer.run('rollback;');
      }
    }finally{await writer.run('rollback;');}
  });
  await step('single statement cutoff race: writer commit never tears canonical/decision/evidence/run membership across internal pages',async()=>{
    const y=await estate(),writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),pending=kit(y.org),r=await at();
    try{
      assert.equal((await writer.run(`begin; lock table gov_repo.discovery_evidence in access exclusive mode; ${pending.sql}`)).err,'');
      const reading=reader.run(call(y.actor,r));await blocked(rp,wp);assert.equal((await writer.run('commit;')).err,'');
      const response=await reading;assert.equal(response.err,'');const v=JSON.parse(lastLine(response.out));assert.equal(v.type,'HUB_TENANT_SUPPORT_WIRE_V1');
      const rows=v.pages.flatMap((p:any)=>p.members.map((m:any)=>JSON.parse(m.payload))),keys=new Set(rows.map((m:any)=>m.key));
      for(const row of rows)for(const dep of row.dependencies)assert.ok(keys.has(dep));
      assert.ok(!keys.has(`OBJECT:${pending.objectId}`),'post-cutoff writes excluded');
    }finally{await writer.run('rollback;');}
  });
  await step('minor 3/4: live S3A/S3B V2 resolvers and uppercase UUID principals frame identically to PostgreSQL',async()=>{
    const p=principal(x.actor),upper={...p,organisationId:p.organisationId.toUpperCase(),actorUserId:p.actorUserId.toUpperCase()},r=await at();
    assert.equal(tenantSessionBinding(p),tenantSessionBinding(upper));
    assert.equal((await readTenantSupport(transport(),upper,r)).type,'HUB_TENANT_SUPPORT_V1');
    const db={async rpc(name:string,args:Readonly<Record<string,string|number|null>>){const q=Object.fromEntries(Object.entries(args).map(([k,v])=>[k,v===null?'null::text':typeof v==='number'?String(v):lit(v)]));
      return {data:JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)})`))),error:null};}};
    const a=await readTenantSubjectInventory(db,upper,r),b=await readTenantIdentity(db,upper,{...r,lookup:null});
    assert.ok(a.type==='HUB_TENANT_INVENTORY_V1'&&a.snapshot.resolver_ref.version==='TA003_S3A_V2');
    assert.ok(b.type==='HUB_TENANT_IDENTITY_V1'&&b.snapshot.resolver_ref.version==='TA003_S3B_V2');
  });
  await step('DEC-TA-003-S3C-PROFILE-TEMPORAL: post-cutoff junction counterexample is UNKNOWN, never complete or proposal-timestamp substitution',async()=>{
    const y=await estate(true),v=y.version!,second='second-'+v.label;
    await c.owner(`insert into gov_repo.agent_version_technical_profile_proposals
      select organisation_id,'${second}',agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,
        behavior_fingerprint_value,build_reference,runtime_framework_reference,entrypoint_reference,configuration_reference,contract_version,clock_timestamp()
      from gov_repo.agent_version_technical_profile_proposals where organisation_id='${y.org}' and proposal_id='proposal-${v.label}';
      insert into gov_repo.agent_version_technical_profile_materializations values('second-mat-${v.label}','${y.org}',${lit(v.objectId)},'${second}','APPLIED',now(),now());`);
    const cutoff=await at(),before=await readTenantSupport(transport(),principal(y.actor),cutoff);
    assert.ok(before.type==='HUB_TENANT_SUPPORT_V1'&&!before.complete);
    if(before.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.equal(before.members.filter(m=>m.record_type==='JUNCTION'&&m.metadata.owner_id===second).length,0);
    // Exactly the existing service_role privilege from the STOP witness; no new ACL or owner bypass.
    await c.svc(`insert into gov_repo.agent_version_technical_profile_proposal_field_assertions
      values('${y.org}','${second}','behaviorFingerprint',${lit(v.assertion)});
      insert into gov_repo.agent_version_technical_profile_proposal_field_evidence
      values('${y.org}','${second}','behaviorFingerprint',${lit(v.evidence)});`);
    const after=await readTenantSupport(transport(),principal(y.actor),cutoff);
    assert.ok(after.type==='HUB_TENANT_SUPPORT_V1'&&!after.complete&&after.temporal.state==='UNKNOWN');
    if(after.type!=='HUB_TENANT_SUPPORT_V1')return;
    const late=after.members.filter(m=>m.record_type==='JUNCTION'&&m.metadata.owner_id===second);
    assert.equal(late.length,2);
    for(const m of late){assert.equal(m.temporal.state,'UNKNOWN');assert.deepEqual(m.temporal.reason_codes,['TEMPORAL_PROOF_UNAVAILABLE']);assert.equal(m.temporal.proof_basis,null);assert.equal(m.effective_from,null);assert.equal(m.recorded_at,null);}
    assert.ok(after.components.some(s=>s.component==='PROFILE'&&!s.complete&&s.temporal_state==='UNKNOWN'));
    assert.equal(await c.owner(`select has_table_privilege('postgres','gov_repo.discovery_machine_admissions','select')`),'f');
    assert.equal(await c.owner(`select has_function_privilege('postgres','gov_repo.discovery_machine_canonical_json_v1(jsonb)','execute')`),'f');
    // A correctly rehashed proof must still reject claiming profile completeness.
    const forged=transport((wire:any)=>{const p=JSON.parse(wire.proof.payload);const profile=p.components.find((c:any)=>c.component==='PROFILE');profile.complete=true;profile.temporal_state='PROVEN';profile.reason_codes=[];
      wire.proof.payload=JSON.stringify(p);wire.proof.digest=hash(wire.proof.payload);return wire;});
    assert.equal((await readTenantSupport(forged,principal(y.actor),cutoff)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
  });
  await step('own immutable row times remain explicit; mutable runs/review and unpinned support sets stay UNKNOWN',async()=>{
    const y=await estate(),other=kit(y.org,'MODEL');await c.owner(other.sql);const r=await at();
    await c.svc(`insert into gov_repo.reconciliation_decision_evidence values('decision-${y.parent.label}','${y.org}',${lit(other.evidence)});
      insert into gov_repo.source_assertion_evidence values('${y.org}',${lit(y.parent.assertion)},${lit(other.evidence)});`);
    const v=await readTenantSupport(transport(),principal(y.actor),r);assert.equal(v.type,'HUB_TENANT_SUPPORT_V1');
    if(v.type!=='HUB_TENANT_SUPPORT_V1')return;
    for(const type of ['EVIDENCE','ASSERTION','DECISION','INVOCATION','AUTHORIZATION','PROPOSAL','APPLICATION']){
      for(const m of v.members.filter(m=>m.record_type===type)){assert.equal(m.temporal.state,'PROVEN');assert.ok(m.effective_from&&m.recorded_at);}
    }
    for(const m of v.members.filter(m=>['RUN','REVIEW'].includes(m.record_type))){assert.equal(m.temporal.state,'UNKNOWN');assert.equal(m.recorded_at,null);}
    const unpinned=v.members.filter(m=>m.record_type==='JUNCTION'&&['DECISION_EVIDENCE','ASSERTION_EVIDENCE'].includes(m.metadata.kind??'')
      &&['decision-'+y.parent.label,y.parent.assertion].includes(m.metadata.owner_id??'')&&m.metadata.target_id===other.evidence);
    assert.equal(unpinned.length,2);
    for(const m of unpinned){
      assert.equal(m.temporal.state,'UNKNOWN');assert.equal(m.recorded_at,null);
    }
  });
  await step('relationship origin stays typed and exact; a valid same-org object decision cannot substitute for its creating decision',async()=>{
    const y=await estate(),source=kit(y.org,'MCP_SERVER'),target=kit(y.org,'TOOL'),id='rel-'+source.label,candidate='candidate-'+id;
    await c.owner(source.sql+target.sql+`
      insert into gov_repo.discovery_findings(organisation_id,finding_id,finding_nature,candidate_kind,source_connection_id,source_external_type,source_external_id,
        confidence,review_status,requires_review,creates_canonical_object,detected_at,acquisition_run_id,contract_version,envelope,envelope_hash)
        values('${y.org}','finding-${id}','CANDIDATE','RELATIONSHIP',${lit(source.connection)},'source','relation',1,'ACCEPTED',true,false,now(),'run-${source.label}','1.0','{}',repeat('a',64));
      insert into gov_repo.discovery_candidates(organisation_id,candidate_id,candidate_kind,candidate_family,finding_id,source_connection_id,source_external_type,source_external_id,
        confidence,requires_reconciliation,relationship_type_code,source_endpoint,target_endpoint,acquisition_run_id,contract_version,envelope,envelope_hash)
        values('${y.org}','${candidate}','RELATIONSHIP','RELATIONSHIP','finding-${id}',${lit(source.connection)},'source','relation',1,true,'EXPOSES',
        jsonb_build_object('referenceKind','CANDIDATE','candidateKind','MCP_SERVER','candidateId',${lit(source.candidate)}),
        jsonb_build_object('referenceKind','CANDIDATE','candidateKind','TOOL','candidateId',${lit(target.candidate)}),'run-${source.label}','1.0','{}',repeat('a',64));
      insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,authority_kind,authority_reference,reason_code,decided_at,
        relationship_candidate_id,relationship_type_code,contract_version,envelope,envelope_hash)
        values('decision-${id}','${y.org}','RELATIONSHIP','CREATE_NEW','RELATIONSHIP','HUMAN','fixture-admin','MANUAL_APPROVAL',now(),
        '${candidate}','EXPOSES','1.1','{"assertionIds":[],"evidenceIds":[]}',repeat('a',64));
      insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,recorded_at,created_by_decision_id)
        values('${id}','${y.org}','state-${id}','EXPOSES',${lit(source.objectId)},'MCP_SERVER',${lit(target.objectId)},'TOOL',now(),now(),'decision-${id}');
      insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,actor_reference,subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
        values('auth-${id}','${y.org}','fixture-admin','CANDIDATE','${candidate}','CREATE_NEW','ALLOW',now(),'fixture');
      insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
        values('inv-${id}','cmd-${id}','fp-${id}','${y.org}','auth-${id}','decision-${id}','CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL');`);
    const v=await readTenantSupport(transport(),principal(y.actor),await at());
    assert.ok(v.type==='HUB_TENANT_SUPPORT_V1'&&v.members.some(m=>m.record_type==='RELATIONSHIP'&&m.record_id==='state-'+id&&m.temporal.state==='PROVEN'));
    const rules=await c.owner(`select coalesce(string_agg(format('alter table gov_repo.canonical_relationships disable rule %I;',rulename),' '),'') from pg_rewrite where ev_class='gov_repo.canonical_relationships'::regclass and rulename<>'_RETURN'`);
    if(rm1aActive){
      await assert.rejects(c.sql(`begin; set local session_replication_role=replica; ${rules}
        update gov_repo.canonical_relationships set created_by_decision_id='decision-${source.label}' where relationship_id='${id}' returning 1;
        set constraints gov_repo.hub_rm_project immediate; ${rules.replaceAll('disable rule','enable rule')} commit;`,'m16_bootstrap'),/HUB_RM_SOURCE_TYPED_REFERENCE/);
      assert.equal((await raw(y.actor,await at())).type,'HUB_TENANT_SUPPORT_WIRE_V1');
    }else{
    const result=await c.sql(`begin; set local session_replication_role=replica; ${rules}
      update gov_repo.canonical_relationships set created_by_decision_id='decision-${source.label}' where relationship_id='${id}' returning 1;
      ${rules.replaceAll('disable rule','enable rule')} commit;`,'m16_bootstrap');
    assert.match(result,/\b1\b/);assert.match((await raw(y.actor,await at())).type,/UNKNOWN/);
    }
  });
  await step('S3C release revalidation: principal expiring after initial authorization cannot release diagnostics',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at();
    const invalidIsolation=await reader.run(`begin isolation level repeatable read; ${call(x.actor,r)} commit;`);
    assert.equal(invalidIsolation.err,'');assert.deepEqual(JSON.parse(lastLine(invalidIsolation.out)),denied);
    try{
      assert.equal((await writer.run('begin; lock table gov_repo.discovery_evidence in access exclusive mode;')).err,'');
      const exp=Number(await c.owner('select floor(extract(epoch from clock_timestamp()))::bigint+2'));
      const pending=reader.run(call(x.actor,r,TENANT_SUPPORT_RPC,{p_verified_session_exp:String(exp)}));await blocked(rp,wp);
      for(let i=0;i<250;i++){
        if((await monitor.run(`select floor(extract(epoch from clock_timestamp()))::bigint>=${exp};`)).out.trim()==='t')break;
        await new Promise(resolve=>setTimeout(resolve,15));
      }
      await writer.run('commit;');const response=await pending;assert.equal(response.err,'');assert.deepEqual(JSON.parse(lastLine(response.out)),denied);
    }finally{await writer.run('rollback;');}
  });
  await step('B1(a): late merge member absent from immutable contributingCandidateIds makes IDENTITY incomplete and member admission UNKNOWN',async()=>{
    const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
    const detached=()=>{const k=kit(org,'MODEL',undefined,false),end=k.sql.indexOf('insert into gov_repo.reconciliation_decisions');assert.ok(end>0);
      return {...k,sql:k.sql.slice(0,end)+`update gov_repo.acquisition_runs set status='SUCCEEDED',completed_at=clock_timestamp() where run_id='run-${k.label}';`};};
    const a=detached(),b=detached(),late=detached(),id='merge-'+a.label;
    await c.owner(a.sql+b.sql+late.sql+`
      insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,authority_kind,authority_reference,reason_code,decided_at,
        candidate_merge_id,contract_version,envelope,envelope_hash)
      values('decision-${id}','${org}','CANDIDATE_MERGE','MERGE_CANDIDATES','MODEL','HUMAN','fixture-admin','MANUAL_APPROVAL',now(),'${id}','1.1',
        jsonb_build_object('contributingCandidateIds',jsonb_build_array(${lit(b.candidate)},${lit(a.candidate)}),'assertionIds','[]'::jsonb,'evidenceIds','[]'::jsonb),repeat('a',64));
      insert into gov_repo.reconciliation_decision_merge_members values('decision-${id}','${org}',${lit(a.candidate)}),('decision-${id}','${org}',${lit(b.candidate)});
      insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,authority_kind,authority_reference,reason_code,decided_at,
        subject_candidate_merge_id,canonical_object_id,canonical_object_kind,contract_version,envelope,envelope_hash)
      values('object-decision-${id}','${org}','OBJECT','CREATE_NEW','MODEL','HUMAN','fixture-admin','MANUAL_APPROVAL',now(),'${id}','object-${id}','MODEL','1.1','{"assertionIds":[],"evidenceIds":[]}',repeat('a',64));
      insert into gov_repo.canonical_objects(canonical_object_id,organisation_id,kind,created_by_decision_id) values('object-${id}','${org}','MODEL','object-decision-${id}');
      insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,actor_reference,subject_kind,subject_candidate_merge_id,requested_action,result,evaluated_at,policy_reference)
      values('merge-auth-${id}','${org}','fixture-admin','CANDIDATE_MERGE','${id}','MERGE_CANDIDATES','ALLOW',now(),'fixture'),
        ('object-auth-${id}','${org}','fixture-admin','CANDIDATE_MERGE','${id}','CREATE_NEW','ALLOW',now(),'fixture');
      insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
      values('merge-inv-${id}','merge-cmd-${id}','fp','${org}','merge-auth-${id}','decision-${id}','MERGE_CANDIDATES','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL'),
        ('object-inv-${id}','object-cmd-${id}','fp','${org}','object-auth-${id}','object-decision-${id}','CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL');`);
    const r=await at(),before=await readTenantSupport(transport(),principal(actor),r);
    assert.equal(before.type,'HUB_TENANT_SUPPORT_V1');if(before.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.ok(before.components.find(c=>c.component==='IDENTITY')!.complete,'valid immutable merge set can be proved, including non-sorted declaration');
    assert.equal(before.members.filter(m=>m.record_type==='CANDIDATE').length,2);
    assert.ok(before.members.filter(m=>m.record_type==='JUNCTION'&&m.metadata.kind==='MERGE_CANDIDATE').every(m=>m.temporal.state==='PROVEN'&&m.admission.state==='PROVEN'));
    await c.svc(`insert into gov_repo.reconciliation_decision_merge_members values('decision-${id}','${org}',${lit(late.candidate)});`);
    const after=await readTenantSupport(transport(),principal(actor),r);assert.equal(after.type,'HUB_TENANT_SUPPORT_V1');if(after.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.ok(!after.components.find(c=>c.component==='IDENTITY')!.complete);
    const member=after.members.find(m=>m.key===`CANDIDATE:${late.candidate}`)!;
    assert.equal(member.temporal.state,'PROVEN','own immutable row time is separate from admitting membership');
    assert.equal(member.admission.state,'UNKNOWN');assert.deepEqual(member.admission.reason_codes,['TEMPORAL_PROOF_UNAVAILABLE']);
    assert.ok(member.admitted_by.some(k=>after.members.find(m=>m.key===k)?.temporal.state==='UNKNOWN'));
    const forged=transport((w:any)=>{const p=JSON.parse(w.proof.payload),c=p.components.find((c:any)=>c.component==='IDENTITY');c.complete=true;c.temporal_state='PROVEN';c.reason_codes=[];w.proof.payload=JSON.stringify(p);w.proof.digest=hash(w.proof.payload);return w;});
    assert.equal((await readTenantSupport(forged,principal(actor),r)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
    // Even member + component flags rewritten together cannot hide the path.
    for(const omitParent of [false,true]){
      const forgedMember=transport((w:any)=>{const p=JSON.parse(w.proof.payload);
        for(const page of w.pages)for(const row of page.members){const m=JSON.parse(row.payload);if(m.key===member.key){m.admission={state:'PROVEN',reason_codes:[]};if(omitParent)m.admitted_by=[];row.payload=JSON.stringify(m);row.digest=hash(row.payload);}}
        p.membership_digest=hash(w.pages.flatMap((page:any)=>page.members.map((row:any)=>row.digest)).join(''));
        const c=p.components.find((c:any)=>c.component==='IDENTITY');c.complete=true;c.temporal_state='PROVEN';c.reason_codes=[];
        w.proof.payload=JSON.stringify(p);w.proof.digest=hash(w.proof.payload);return w;});
      assert.equal((await readTenantSupport(forgedMember,principal(actor),r)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
    }
  });
  await step('B1(b): late proposal-only evidence without assertions makes EVIDENCE incomplete despite own PROVEN timestamps',async()=>{
    const y=await estate(true,false),id='proposal-only-'+y.version!.label;
    await c.owner(`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash)
      values('${y.org}','${id}','HASH_ONLY',now(),repeat('c',64),'1.0','{}',repeat('a',64));`);
    const r=await at(),before=await readTenantSupport(transport(),principal(y.actor),r);assert.equal(before.type,'HUB_TENANT_SUPPORT_V1');if(before.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.equal(before.members.filter(m=>m.record_type==='ASSERTION'||m.record_type==='EVIDENCE').length,0);
    assert.equal(before.components.find(c=>c.component==='EVIDENCE')!.complete,true);
    await c.svc(`insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${y.org}','proposal-${y.version!.label}','behaviorFingerprint','${id}');`);
    const after=await readTenantSupport(transport(),principal(y.actor),r);assert.equal(after.type,'HUB_TENANT_SUPPORT_V1');if(after.type!=='HUB_TENANT_SUPPORT_V1')return;
    assert.equal(after.members.filter(m=>m.record_type==='ASSERTION').length,0);
    const member=after.members.find(m=>m.key===`EVIDENCE:${id}`)!;assert.equal(member.temporal.state,'PROVEN');assert.equal(member.admission.state,'UNKNOWN');
    assert.equal(after.components.find(c=>c.component==='EVIDENCE')!.complete,false);
    const forge=transport((w:any)=>{const p=JSON.parse(w.proof.payload),c=p.components.find((c:any)=>c.component==='EVIDENCE');c.complete=true;c.temporal_state='PROVEN';c.reason_codes=[];w.proof.payload=JSON.stringify(p);w.proof.digest=hash(w.proof.payload);return w;});
    assert.equal((await readTenantSupport(forge,principal(y.actor),r)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
  });
  await step('B1 sweep: all five components reject completeness when any admitting path is UNKNOWN, even with an alternative proved path',async()=>{
    const v=await readTenantSupport(transport(),principal(x.actor),await at());assert.equal(v.type,'HUB_TENANT_SUPPORT_V1');if(v.type!=='HUB_TENANT_SUPPORT_V1')return;
    const affected=[...new Set(v.members.filter(m=>m.admission.state==='UNKNOWN').map(m=>m.component))].sort();
    assert.deepEqual(affected,['EVIDENCE','IDENTITY','PROFILE','RECONCILIATION','RUNS']);
    for(const component of affected)assert.equal(v.components.find(c=>c.component===component)!.complete,false,component);
    const c=v.members.find(m=>m.record_type==='CANDIDATE'&&m.metadata.candidate_kind==='AGENT_VERSION')!;
    assert.ok(c.admitted_by.some(k=>v.members.find(m=>m.key===k)?.record_type==='DECISION'));
    assert.ok(c.admitted_by.some(k=>v.members.find(m=>m.key===k)?.record_type==='PROPOSAL'));assert.equal(c.admission.state,'UNKNOWN');
    for(const component of affected){const forged=transport((w:any)=>{const p=JSON.parse(w.proof.payload),c=p.components.find((c:any)=>c.component===component);c.complete=true;c.temporal_state='PROVEN';c.reason_codes=[];w.proof.payload=JSON.stringify(p);w.proof.digest=hash(w.proof.payload);return w;});
      assert.equal((await readTenantSupport(forged,principal(x.actor),await at())).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1',component);}
  });
  if(rm1a)await rm1a.assertBudget();
});
