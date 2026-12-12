import assert from 'node:assert/strict';
import {admissionDifferential} from '../helpers/ta003-s3-perf-differential';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { l14Cluster, lastLine, type Actor } from '../helpers/m16-l14-fixtures';
import { canonicalObjectKit, lit, named } from '../helpers/m16-governed-write-fixtures';
import { readTenantFields, TENANT_FIELDS_RPC, type TenantFieldsTransport, type TenantFieldsMember } from '../../../../packages/assurance-hub-contracts/src/tenant-fields';
import { readTenantIdentity, TENANT_IDENTITY_RPC } from '../../../../packages/assurance-hub-contracts/src/tenant-identity';
import { readTenantSubjectInventory, TENANT_INVENTORY_RPC, tenantSessionBinding, type TenantInventoryRequest } from '../../../../packages/assurance-hub-contracts/src/tenant-inventory';

const migration = '20261208152355_ta003_s3d_technical_execution_v1.sql';
const dir = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const denied = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

test('TA-003-S3D PG17: technical and execution fields with exact typed lineage', { timeout: 1_200_000 }, async t => {
  let c = await l14Cluster(m => t.diagnostic(m), { horizon: 'M17S7B' });
  t.after(() => c.stop());
  for (const f of readdirSync(dir).filter(n => /^\d{14}_.*\.sql$/.test(n)
    && n > '20261019130000_m17_s7b_passport_risk_overlay_v1.sql' && n < migration).sort()) await c.owner(readFileSync(join(dir,f),'utf8'));
  const before=await c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace`);
  const privileges=()=>c.owner(`select jsonb_build_object('relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))::text`);
  const beforePrivileges=await privileges();
  await c.owner(readFileSync(join(dir,migration),'utf8'));
  assert.equal(await c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace and proname<>'hub_read_tenant_fields_v1'`),before);
  assert.equal(await privileges(),beforePrivileges);
  c=await admissionDifferential(c,'20261208152355_ta003_s3d_technical_execution_v1.sql');
  const principal = (a: Actor) => ({ organisationId:a.org,actorUserId:a.id,credentialEpoch:a.epoch,
    issuedAtSeconds:Math.floor(Date.now()/1000)-10,expiresAtSeconds:Math.floor(Date.now()/1000)+3600 });
  const at = async (): Promise<TenantInventoryRequest> => {
    await c.owner('select pg_sleep(0.12)');
    const time = await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
    return { effective_at:time,recorded_cutoff:time,page_size:2 };
  };
  const call = (a: Actor,r: TenantInventoryRequest,rpc=TENANT_FIELDS_RPC,override:Record<string,string>={}) =>
    `select gov_repo.${rpc}(${named({...c.principal(a),p_effective_at:lit(r.effective_at),p_recorded_cutoff:lit(r.recorded_cutoff),
      p_page_size:String(r.page_size),p_acquisition_id:lit(randomUUID()),...(rpc===TENANT_IDENTITY_RPC?{p_lookup_kind:'null::text',p_lookup_canonical_object_id:'null::text'}:{}),...override})});`;
  const raw = async (a:Actor,r:TenantInventoryRequest,rpc=TENANT_FIELDS_RPC,o:Record<string,string>={}) => JSON.parse(lastLine(await c.svc(call(a,r,rpc,o))));
  const transport = (mutate:(v:any)=>any=v=>v):TenantFieldsTransport => ({async rpc(name,args){
    const q=Object.fromEntries(Object.entries(args).map(([k,v])=>[k,typeof v==='number'?String(v):lit(v)]));
    return {data:mutate(JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)})`)))),error:null};
  }});
  let serial=0;
  function kit(org:string,kind='AGENT',parent?:string,support=true) {
    const label=`s3d-${++serial}`,evidence=`evidence-${label}`,assertion=`assertion-${label}`;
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
    if(kind==='AGENT_VERSION')sql=sql.replace("'fixture','DECLARED'","'DIRECT_AGENT_EXECUTION_V1','DECLARED'");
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
  async function fields() {
    const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
    const agent=kit(org,'AGENT'),version=kit(org,'AGENT_VERSION',agent.objectId),asset=kit(org,'DATA_ASSET'),element=kit(org,'DATA_ELEMENT',asset.objectId);
    await c.owner(agent.sql+version.sql+asset.sql+element.sql);
    for(const obj of [asset,element])await c.owner(`begin;
      insert into gov_repo.technical_source_connections values(${lit(obj.connection)},'${org}','catalog','fixture','CATALOG','diagnostic');
      insert into gov_repo.technical_field_policies values('${org}','policy-${obj.label}','v1','${obj.kind}','technicalName','catalog','fixture',${lit(obj.connection)},'CONTRIBUTING',null,null);
      insert into gov_repo.technical_field_policy_heads values('${org}','policy-${obj.label}','v1');
      insert into gov_repo.technical_fact_proposals(organisation_id,proposal_id,candidate_id,object_kind,field_key,technical_name,connection_id,source_system_id,external_type,external_id,normalized_object_identity,trust_state,attribute_code,attribute_path)
        values('${org}','tech-${obj.label}',${lit(obj.candidate)},'${obj.kind}','technicalName','name',${lit(obj.connection)},'catalog','source',${lit(obj.externalId)},${lit(obj.identity)},'DECLARED','name','$.name');
      insert into gov_repo.technical_fact_observations values('${org}','obs-${obj.label}','tech-${obj.label}',${lit(obj.candidate)},now(),'snapshot-${obj.label}');
      insert into gov_repo.technical_fact_observation_assertions values('${org}','obs-${obj.label}',${lit(obj.assertion)});
      insert into gov_repo.technical_fact_observation_evidence values('${org}','obs-${obj.label}',${lit(obj.evidence)});
      insert into gov_repo.technical_field_decisions values('${org}','tech-dec-${obj.label}',${lit(obj.objectId)},'${obj.kind}','technicalName','tech-${obj.label}',null,'obs-${obj.label}','snapshot-${obj.label}','policy-${obj.label}','v1','ACCEPT_PROPOSED','HUMAN','fixture-admin',null,now());
      insert into gov_repo.technical_field_decision_observations values('${org}','tech-dec-${obj.label}','obs-${obj.label}');
      insert into gov_repo.technical_field_states values('${org}','tech-state-${obj.label}',${lit(obj.objectId)},'${obj.kind}','technicalName','tech-${obj.label}','tech-dec-${obj.label}',null,now()); commit;`);
    await c.owner(`begin; insert into gov_repo.execution_source_snapshots values('${org}','exec-${version.label}','scope-${version.label}',${lit(version.candidate)},${lit(version.connection)},'catalog','fixture','source',${lit(version.externalId)},'decl','snapshot-${version.label}',repeat('b',32),'1.0','UNKNOWN',now(),repeat('b',64));
      insert into gov_repo.execution_source_heads values('${org}','scope-${version.label}','exec-${version.label}');
      insert into gov_repo.execution_source_facts(organisation_id,snapshot_id,ordinal,field_key,scope_reference,resource_reference,assertion_id,evidence_id)
        values('${org}','exec-${version.label}',0,'REQUESTED_SCOPE','read','resource',${lit(version.assertion)},${lit(version.evidence)});
      insert into gov_repo.execution_field_policies values('${org}','exec-policy-${version.label}','v1','REQUESTED_SCOPE','catalog','fixture',${lit(version.connection)},'CONTRIBUTING');
      insert into gov_repo.execution_field_policy_heads values('${org}','exec-policy-${version.label}','v1');
      insert into gov_repo.execution_field_decisions values('${org}','exec-dec-${version.label}',${lit(version.objectId)},'AGENT_VERSION','exec-${version.label}','REQUESTED_SCOPE',null,'exec-policy-${version.label}','v1','ACCEPT_PROPOSED','fixture-admin',now(),repeat('b',64));
      insert into gov_repo.execution_field_states values('${org}','exec-state-${version.label}',${lit(version.objectId)},'REQUESTED_SCOPE','exec-${version.label}','exec-dec-${version.label}',null,now()); commit;`);
    return {org,actor,agent,version,asset,element};
  }
  const x=await fields(),foreign=await fields();
  const foreignTool=kit(foreign.org,'TOOL');await c.owner(foreignTool.sql);
  await c.owner(`insert into gov_repo.technical_field_policies select organisation_id,policy_id,'foreign-version',object_kind,field_key,source_system_id,provider_code,connection_id,disposition,rule_code,rule_version from gov_repo.technical_field_policies where organisation_id='${foreign.org}';
    insert into gov_repo.execution_field_policies select organisation_id,policy_id,'foreign-version',field_key,source_system_id,provider_code,connection_id,disposition from gov_repo.execution_field_policies where organisation_id='${foreign.org}';`);
  await t.test('exact ACL/catalog preservation; both typed field domains and same snapshot closure, UNKNOWN/HOLD including empty',async()=>{
    const sig=`gov_repo.${TENANT_FIELDS_RPC}(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)`;
    assert.equal(await c.owner(`select proacl::text from pg_proc where oid='${sig}'::regprocedure`),'{postgres=X/postgres,service_role=X/postgres}');
    for(const role of ['anon','authenticated'] as const)await c.rejects(c.sql(call(x.actor,await at()),role),'42501');
    const r=await at();assert.equal((await raw(x.actor,r)).type,'HUB_TENANT_FIELDS_WIRE_V1','healthy SQL fixture must produce an acquired wire before adapter checks');
    const v=await readTenantFields(transport(),principal(x.actor),r);
    assert.equal(v.type,'HUB_TENANT_FIELDS_V1',JSON.stringify(v));if(v.type!=='HUB_TENANT_FIELDS_V1')return;
    for(const tag of ['TECH_STATE','TECH_DECISION','TECH_PROPOSAL','TECH_OBSERVATION','TECH_POLICY','TECH_POLICY_HEAD','TECH_REVIEW_OBSERVATION','TECH_OBSERVATION_ASSERTION','TECH_OBSERVATION_EVIDENCE','EXEC_STATE','EXEC_DECISION','EXEC_SNAPSHOT','EXEC_FACT','EXEC_POLICY','EXEC_POLICY_HEAD'])assert.ok(v.members.some(m=>m.record_type===tag),tag);
    for(const component of ['TECHNICAL','EXECUTION'])assert.ok(v.components.some(c=>c.component===component&&!c.complete&&c.temporal_state==='UNKNOWN'));
    assert.ok(v.members.filter(m=>m.record_type.startsWith('TECH_')||m.record_type.startsWith('EXEC_')).every(m=>m.temporal.state==='UNKNOWN'&&m.effective_from===null&&m.recorded_at===null&&m.admission.state==='UNKNOWN'));
    assert.ok(v.members.every(m=>m.organisation_id===x.org));assert.ok(!JSON.stringify(v).includes(foreign.version.objectId));
    assert.equal(v.pages_complete_for_database_snapshot,v.snapshot.database_snapshot);assert.equal(v.complete,false);assert.equal(v.evaluation.state,'UNKNOWN');assert.equal(v.exposure.state,'HOLD');
    const org=await c.newOrg(),a=await c.mkUser(org,[c.memberRole]),empty=await readTenantFields(transport(),principal(a),await at());
    assert.equal(empty.type,'HUB_TENANT_FIELDS_V1');if(empty.type==='HUB_TENANT_FIELDS_V1'){assert.equal(empty.members.length,0);assert.equal(empty.complete,false);assert.equal(empty.evaluation.state,'UNKNOWN');}
  });
  await t.test('forged revoked expired and cross-organisation principals deny without existence or counts',async()=>{
    const r=await at(),revoked=await c.mkUser(x.org,[c.memberRole]);await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
    for(const overrides of [{p_verified_organisation_id:lit(foreign.org)},{p_verified_actor_user_id:lit(foreign.actor.id)},{p_verified_actor_user_id:lit(randomUUID())},{p_verified_session_iat:'1',p_verified_session_exp:'2'},{p_verified_credential_epoch:"'2000-01-01'"}] as Record<string,string>[])assert.deepEqual(await raw(x.actor,r,TENANT_FIELDS_RPC,overrides),denied);
    assert.deepEqual(await raw(revoked,r),denied);
  });
  const sessions:ReturnType<typeof c.session>[]=[];
  const session=(role:'postgres'|'service_role'|'m16_bootstrap')=>{const s=c.session(role);sessions.push(s);return s;};
  t.after(async()=>{for(const s of sessions)await s.close();});
  const monitor=session('m16_bootstrap');
  const pid=async(s:ReturnType<typeof c.session>)=>{const v=await s.run('select pg_backend_pid();');assert.equal(v.err,'');return v.out.trim();};
  async function blocked(reader:string,writer:string){for(let i=0;i<400;i++){
    const v=await monitor.run(`select coalesce((select wait_event_type from pg_stat_activity where pid=${reader}),'')||':'||(pg_blocking_pids(${reader}) @> array[${writer}])::text;`);
    assert.equal(v.err,'');if(v.out.trim()==='Lock:true')return;await new Promise(resolve=>setTimeout(resolve,10));
  }assert.fail('expected real lock wait');}
  await t.test('READ COMMITTED only; current principal is revalidated after lock wait and session expiry',async()=>{
    const r=await at();assert.deepEqual(JSON.parse(lastLine(await c.svc(`begin isolation level repeatable read; ${call(x.actor,r)} rollback;`))),denied);
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader);
    try{
      assert.equal((await writer.run('begin; lock table gov_repo.execution_field_states in access exclusive mode;')).err,'');
      const exp=String(Math.floor(Date.now()/1000)+2),pending=reader.run(call(x.actor,r,TENANT_FIELDS_RPC,{p_verified_session_exp:exp}));
      await blocked(rp,wp);await new Promise(resolve=>setTimeout(resolve,2200));await writer.run('rollback;');
      const v=await pending;assert.equal(v.err,'');assert.deepEqual(JSON.parse(lastLine(v.out)),denied);
    }finally{await writer.run('rollback;');}
  });
  await t.test('initial eligibility timeout denies; authorized source timeout is UNKNOWN without rows',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at();
    try{
      await writer.run(`begin; select 1 from gov_repo.organisations where organisation_id='${x.org}' for update;`);
      let pending=reader.run(call(x.actor,r));await blocked(rp,wp);let v=await pending;assert.equal(v.err,'');assert.deepEqual(JSON.parse(lastLine(v.out)),denied);await writer.run('rollback;');
      await writer.run('begin; lock table gov_repo.technical_field_states in access exclusive mode;');
      pending=reader.run(call(x.actor,r));await blocked(rp,wp);v=await pending;assert.equal(v.err,'');const unknown=JSON.parse(lastLine(v.out));assert.equal(unknown.type,'HUB_TENANT_FIELDS_UNKNOWN_V1');assert.ok(!('members'in unknown));
    }finally{await writer.run('rollback;');}
  });
  await t.test('one statement race never tears field/support membership across internal pages',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at(),pending=kit(x.org,'DATA_ASSET');
    try{
      assert.equal((await writer.run(`begin; lock table gov_repo.technical_fact_observation_evidence in access exclusive mode; ${pending.sql}`)).err,'');
      const reading=reader.run(call(x.actor,r));await blocked(rp,wp);await writer.run('commit;');
      const v=await reading;assert.equal(v.err,'');const wire=JSON.parse(lastLine(v.out));assert.equal(wire.type,'HUB_TENANT_FIELDS_WIRE_V1');
      const rows=wire.pages.flatMap((p:any)=>p.members.map((m:any)=>JSON.parse(m.payload))),keys=new Set(rows.map((m:any)=>m.key));
      for(const row of rows)for(const dep of row.dependencies)assert.ok(keys.has(dep));assert.ok(!keys.has(`OBJECT:${pending.objectId}`));
    }finally{await writer.run('rollback;');}
  });
  const rehash=(v:any,edit:(members:any[],proof:any)=>void)=>{
    const rows=v.pages.flatMap((p:any)=>p.members),members=rows.map((r:any)=>JSON.parse(r.payload)),proof=JSON.parse(v.proof.payload);edit(members,proof);
    for(let i=0;i<rows.length;i++){rows[i].payload=JSON.stringify(members[i]);rows[i].digest=hash(rows[i].payload);}
    proof.membership_digest=hash(rows.map((r:any)=>r.digest).join(''));v.proof.payload=JSON.stringify(proof);v.proof.digest=hash(v.proof.payload);return v;
  };
  await t.test('late technical junction and execution fact after cutoff cannot become complete or borrow parent timestamps',async()=>{
    const y=await fields(),r=await at();
    await c.owner(`insert into gov_repo.technical_fact_observations values('${y.org}','late-obs','tech-${y.asset.label}',${lit(y.asset.candidate)},now(),'late-snapshot');
      insert into gov_repo.technical_field_decision_observations values('${y.org}','tech-dec-${y.asset.label}','late-obs');
      insert into gov_repo.technical_fact_observation_evidence values('${y.org}','late-obs',${lit(y.asset.evidence)});
      insert into gov_repo.execution_source_facts(organisation_id,snapshot_id,ordinal,field_key,scope_reference,resource_reference,assertion_id,evidence_id)
        values('${y.org}','exec-${y.version.label}',1,'REQUESTED_SCOPE','late','resource',${lit(y.version.assertion)},${lit(y.version.evidence)});`);
    const v=await readTenantFields(transport(),principal(y.actor),r);assert.equal(v.type,'HUB_TENANT_FIELDS_V1',JSON.stringify(v));if(v.type!=='HUB_TENANT_FIELDS_V1')return;
    const late=v.members.filter(m=>m.record_id.includes('late-obs')||(m.record_type==='EXEC_FACT'&&m.metadata.ordinal==='1'));
    assert.ok(late.length>=3);assert.ok(late.every(m=>m.temporal.state==='UNKNOWN'&&m.recorded_at===null));
    assert.ok(v.components.filter(c=>['TECHNICAL','EXECUTION'].includes(c.component)).every(c=>!c.complete));
    assert.ok(v.members.find(m=>m.record_type==='CANDIDATE'&&m.record_id===y.asset.candidate)?.admission.state==='UNKNOWN','proved alternate identity path does not mask unproved field path');
  });
  await t.test('adapter rejects rehashed temporal/admission/component/policy/decision/source tampering and every partial page',async()=>{
    const r=await at();
    const mutations=[(v:any)=>{v.pages.pop();return v;},(v:any)=>{v.complete=true;return v;},
      (v:any)=>rehash(v,(ms,p)=>{for(const c of p.components)if(['TECHNICAL','EXECUTION'].includes(c.component)){c.complete=true;c.temporal_state='PROVEN';c.reason_codes=[];}}),
      ...['TECH_OBSERVATION_EVIDENCE','EXEC_FACT','TECH_POLICY','EXEC_POLICY','TECH_DECISION','EXEC_DECISION','TECH_STATE','EXEC_STATE'].map(tag=>(v:any)=>rehash(v,(ms)=>{const m=ms.find(m=>m.record_type===tag);m.temporal={state:'PROVEN',proof_basis:'IMMUTABLE_ROW_TIMES',reason_codes:[]};m.effective_from=r.effective_at;m.recorded_at=r.recorded_cutoff;m.admission={state:'PROVEN',reason_codes:[]};})),
      (v:any)=>rehash(v,ms=>{ms.find(m=>m.record_type==='EXEC_FACT').metadata.assertion_id=foreign.version.assertion;}),
      (v:any)=>rehash(v,ms=>{ms.find(m=>m.record_type==='TECH_DECISION').metadata.policy_version='other';})];
    for(const mutate of mutations){const v=await readTenantFields(transport(mutate),principal(x.actor),r);assert.equal(v.type,'HUB_TENANT_FIELDS_UNKNOWN_V1');assert.ok(!('members'in v));}
  });
  await t.test('all immutable policy/decision/state versions remain exact; post-cutoff versions are diagnostics UNKNOWN, never latest',async()=>{
    const y=await fields(),r=await at(),a=y.asset,v=y.version;
    await c.owner(`begin;
      insert into gov_repo.technical_field_policies select organisation_id,policy_id,'v2',object_kind,field_key,source_system_id,provider_code,connection_id,disposition,rule_code,rule_version from gov_repo.technical_field_policies where organisation_id='${y.org}' and policy_id='policy-${a.label}';
      update gov_repo.technical_field_policy_heads set version='v2' where organisation_id='${y.org}' and policy_id='policy-${a.label}';
      insert into gov_repo.technical_field_decisions values('${y.org}','tech-v2',${lit(a.objectId)},'DATA_ASSET','technicalName','tech-${a.label}','tech-state-${a.label}','obs-${a.label}','snapshot-${a.label}','policy-${a.label}','v2','ACCEPT_PROPOSED','HUMAN','fixture-admin',null,now());
      insert into gov_repo.technical_field_decision_observations values('${y.org}','tech-v2','obs-${a.label}');
      insert into gov_repo.technical_field_states values('${y.org}','tech-state-v2',${lit(a.objectId)},'DATA_ASSET','technicalName','tech-${a.label}','tech-v2','tech-state-${a.label}',now());
      insert into gov_repo.execution_field_policies select organisation_id,policy_id,'v2',field_key,source_system_id,provider_code,connection_id,disposition from gov_repo.execution_field_policies where organisation_id='${y.org}';
      update gov_repo.execution_field_policy_heads set version='v2' where organisation_id='${y.org}';
      insert into gov_repo.execution_field_decisions values('${y.org}','exec-v2',${lit(v.objectId)},'AGENT_VERSION','exec-${v.label}','REQUESTED_SCOPE','exec-state-${v.label}','exec-policy-${v.label}','v2','ACCEPT_PROPOSED','fixture-admin',now(),repeat('c',64));
      insert into gov_repo.execution_field_states values('${y.org}','exec-state-v2',${lit(v.objectId)},'REQUESTED_SCOPE','exec-${v.label}','exec-v2','exec-state-${v.label}',now());commit;`);
    const result=await readTenantFields(transport(),principal(y.actor),r);assert.equal(result.type,'HUB_TENANT_FIELDS_V1');if(result.type!=='HUB_TENANT_FIELDS_V1')return;
    for(const prefix of ['TECH','EXEC']){
      assert.ok(result.members.some(m=>m.record_type===`${prefix}_POLICY`&&m.record_version==='v1'));
      assert.ok(result.members.some(m=>m.record_type===`${prefix}_POLICY`&&m.record_version==='v2'));
      const state:TenantFieldsMember=result.members.find(m=>m.record_id===`${prefix.toLowerCase()}-state-v2`)!;
      assert.equal(state.temporal.state,'UNKNOWN');assert.equal(state.recorded_at,null);
      assert.ok(state.dependencies.some(d=>d===`${prefix}_STATE:${prefix==='TECH'?'tech-state-'+a.label:'exec-state-'+v.label}`));
      assert.ok(result.components.some(c=>c.component===(prefix==='TECH'?'TECHNICAL':'EXECUTION')&&!c.complete));
    }
  });
  await t.test('every new tenant join rejects a valid foreign identity, even with hostile bootstrap FK/immutability bypass',async()=>{
    const scenarios=[
      ['technical_field_states','decision_id',`tech-dec-${foreign.asset.label}`],['technical_field_states','canonical_object_id',foreign.asset.objectId],
      ['technical_field_states','proposal_id',`tech-${foreign.asset.label}`],['technical_field_decisions','proposal_id',`tech-${foreign.asset.label}`],
      ['technical_field_states','previous_state_id',`tech-state-${foreign.asset.label}`],['technical_field_decisions','canonical_object_id',foreign.asset.objectId],
      ['technical_field_decisions','expected_current_state_id',`tech-state-${foreign.asset.label}`],
      ['technical_field_decisions','expected_source_observation_id',`obs-${foreign.asset.label}`],['technical_field_decisions','policy_id',`policy-${foreign.asset.label}`],
      ['technical_fact_proposals','candidate_id',foreign.asset.candidate],['technical_fact_observations','candidate_id',foreign.asset.candidate],
      ['technical_fact_observations','proposal_id',`tech-${foreign.asset.label}`],
      ['technical_field_decision_observations','decision_id',`tech-dec-${foreign.asset.label}`],
      ['technical_fact_observation_assertions','observation_id',`obs-${foreign.asset.label}`],['technical_fact_observation_evidence','observation_id',`obs-${foreign.asset.label}`],
      ['technical_field_decision_observations','observation_id',`obs-${foreign.asset.label}`],['technical_fact_observation_assertions','assertion_id',foreign.asset.assertion],
      ['technical_fact_observation_evidence','evidence_id',foreign.asset.evidence],['technical_field_policy_heads','version','foreign-version'],
      ['execution_field_states','decision_id',`exec-dec-${foreign.version.label}`],['execution_field_states','snapshot_id',`exec-${foreign.version.label}`],
      ['execution_field_states','canonical_object_id',foreign.version.objectId],['execution_field_states','previous_state_id',`exec-state-${foreign.version.label}`],
      ['execution_field_decisions','snapshot_id',`exec-${foreign.version.label}`],['execution_field_decisions','expected_current_state_id',`exec-state-${foreign.version.label}`],
      ['execution_field_decisions','canonical_object_id',foreign.version.objectId],['execution_field_decisions','policy_id',`exec-policy-${foreign.version.label}`],
      ['execution_source_snapshots','candidate_id',foreign.version.candidate],['execution_source_facts','assertion_id',foreign.version.assertion],
      ['execution_source_facts','evidence_id',foreign.version.evidence],['execution_field_policy_heads','version','foreign-version'],
      ['execution_source_facts','snapshot_id',`exec-${foreign.version.label}`],
      ['execution_source_facts','tool_candidate_id',foreignTool.candidate,",field_key='CAPABILITY',scope_reference=null,resource_reference=null,capability_reference='capability'"],
    ];
    for(const [table,column,value,extra]of scenarios){
      const y=await fields();
      const rules=await c.owner(`select coalesce(string_agg(format('alter table gov_repo.%I disable rule %I;',c.relname,r.rulename),' '),'') from pg_rewrite r join pg_class c on c.oid=r.ev_class where c.oid='gov_repo.${table}'::regclass and r.rulename<>'_RETURN'`);
      const q=`begin; alter table gov_repo.${table} disable trigger all; ${rules} update gov_repo.${table} set ${column}=${lit(value)}${extra??''} where organisation_id='${y.org}' and ctid=(select min(ctid) from gov_repo.${table} where organisation_id='${y.org}'); ${rules.replaceAll('disable rule','enable rule')} alter table gov_repo.${table} enable trigger all; commit;`;
      await c.sql(q,'m16_bootstrap');
      assert.ok(Number(lastLine(await c.owner(`select count(*) from gov_repo.${table} where organisation_id='${y.org}' and ${column}=${lit(value)}`)))>0);
      const v=await raw(y.actor,await at());assert.equal(v.type,'HUB_TENANT_FIELDS_UNKNOWN_V1',`${table}.${column}: ${v.type}`);
    }
  });

});
