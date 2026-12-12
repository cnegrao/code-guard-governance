import assert from 'node:assert/strict';
import {admissionDifferential} from '../helpers/ta003-s3-perf-differential';
import { readTenantM16,TENANT_M16_RPC,type TenantM16Transport } from '../../../../packages/assurance-hub-contracts/src/tenant-m16';
import { responsibilityKit } from '../helpers/m16-l14-responsibility-fixtures';
import { readProjectionKit } from '../helpers/m16-l14-read-projection-fixtures';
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

const migration = '20261209023402_ta003_s3e_m16_passport_v1.sql';
const dir = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const denied = { type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

test('TA-003-S3E PG17: atomic M16 Passport conflict policy and S3D cycle guards', { timeout: 1_200_000 }, async t => {
  let c = await l14Cluster(m => t.diagnostic(m), { horizon: 'M17S7B' });
  t.after(() => c.stop());
  for (const f of readdirSync(dir).filter(n => /^\d{14}_.*\.sql$/.test(n)
    && n > '20261019130000_m17_s7b_passport_risk_overlay_v1.sql' && n < migration).sort()) await c.owner(readFileSync(join(dir,f),'utf8'));
  const before=await c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace and proname<>'hub_read_tenant_fields_v1'`);
  const privileges=()=>c.owner(`select jsonb_build_object('relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))::text`);
  const beforePrivileges=await privileges();
  await c.owner(readFileSync(join(dir,migration),'utf8'));
  assert.equal(await c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace and proname not in ('hub_read_tenant_fields_v1','hub_read_tenant_m16_v1')`),before);
  assert.equal(await privileges(),beforePrivileges);
  c=await admissionDifferential(c,'20261209023402_ta003_s3e_m16_passport_v1.sql');
  await t.test('preflight rejects VOLATILE on each transitive dependency and frame_identity without persisting catalog changes',async()=>{
    const names=['l14_governance_party_valid_state_v1','l14_domain_valid_state_v1','l14_policy_version_valid_state_v1','l14_control_definition_valid_state_v1','l14_resolve_relationship_state_target_v1','frame_identity'];
    const functions=JSON.parse(await c.owner(`select json_agg(json_build_object('sig',oid::regprocedure::text,'name',proname,'volatility',provolatile)) from pg_proc where pronamespace='gov_repo'::regnamespace and proname in (${names.map(n=>`'${n}'`).join(',')})`)) as {sig:string;name:string;volatility:string}[];
    assert.equal(functions.length,6);
    const preflight=readFileSync(join(dir,migration),'utf8').split('DO $preflight$')[1]!.split('END $preflight$;')[0]!;
    for(const f of functions){
      assert.equal(f.volatility,f.name==='frame_identity'?'i':'s');
      await c.rejects(c.owner(`begin; alter function ${f.sig} volatile; DO $preflight$${preflight}END $preflight$; rollback;`),'55000');
      assert.equal(await c.owner(`select provolatile from pg_proc where oid='${f.sig}'::regprocedure`),f.volatility);
    }
  });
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
  const mtransport=(mutate:(v:any)=>any=v=>v):TenantM16Transport=>({async rpc(name,args){
    const q=Object.fromEntries(Object.entries(args).map(([k,v])=>[k,typeof v==='number'?String(v):lit(v)]));
    return {data:mutate(JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(q)})`)))),error:null};
  }});
  // The historical M16 fixture builds canonical identities without the later Hub
  // acquisition receipts. Seed only those missing test receipts; M16 writes below
  // still go through the real governed RPCs, never a stub or replacement.
  async function hubReceipts(org:string,objects:Record<string,string>){
    await c.sql(`begin; set local session_replication_role=replica;
      update gov_repo.canonical_normalized_object_mappings set parent_canonical_object_id=case canonical_object_kind when 'AGENT_VERSION' then ${lit(objects.agent)} when 'DATA_ELEMENT' then ${lit(objects.asset)} end where organisation_id='${org}' and canonical_object_kind in ('AGENT_VERSION','DATA_ELEMENT'); commit;`,'m16_bootstrap');
    await c.owner(`insert into gov_repo.review_subjects(review_subject_id,organisation_id,finding_id,candidate_kind,source_connection_id,source_external_type,source_external_id,state,detected_at)
      select 'review-s3e-'||candidate_id,organisation_id,finding_id,candidate_kind,source_connection_id,source_external_type,source_external_id,'CERTIFIED',now() from gov_repo.discovery_candidates where organisation_id='${org}';
      insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,review_subject_id,actor_reference,subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
      select 'auth-s3e-'||candidate_id,organisation_id,'review-s3e-'||candidate_id,'fixture-admin','CANDIDATE',candidate_id,'CREATE_NEW','ALLOW',now(),'fixture' from gov_repo.discovery_candidates where organisation_id='${org}';
      insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,review_subject_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
      select 'inv-s3e-'||d.decision_id,'cmd-s3e-'||d.decision_id,'fp-s3e-'||d.decision_id,d.organisation_id,'review-s3e-'||d.subject_candidate_id,'auth-s3e-'||d.subject_candidate_id,d.decision_id,'CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL' from gov_repo.reconciliation_decisions d where d.organisation_id='${org}' and d.family='OBJECT';
      insert into gov_repo.materialization_operations(materialization_operation_id,organisation_id,reconciliation_decision_id,invocation_id,decision_family,outcome,status,idempotency_fingerprint,resulting_canonical_object_id,applied_at)
      select 'op-s3e-'||mapping_id,organisation_id,created_by_decision_id,'inv-s3e-'||created_by_decision_id,'OBJECT','CREATE_NEW','APPLIED',repeat('a',64),canonical_object_id,valid_from from gov_repo.canonical_normalized_object_mappings where organisation_id='${org}';
      insert into gov_repo.outbox_events(organisation_id,event_type,payload,payload_hash,occurred_at)
      select '${org}','GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED',p,encode(sha256(convert_to(p::text,'UTF8')),'hex'),now() from
      (select jsonb_build_object('organisationId',organisation_id,'reconciliationDecisionId',created_by_decision_id,'materializationOperationId','op-s3e-'||mapping_id,'canonicalObjectId',canonical_object_id,'outcome','CREATE_NEW','mappingId',mapping_id) p from gov_repo.canonical_normalized_object_mappings where organisation_id='${org}') s;
      update gov_repo.acquisition_runs set status='SUCCEEDED',completed_at=clock_timestamp() where organisation_id='${org}';`);
  }
  await t.test('exact grants, immutable M16 routines and private resolvers; one atomic snapshot; empty never green',async()=>{
    const sig=`gov_repo.${TENANT_M16_RPC}(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)`;
    assert.equal(await c.owner(`select proacl::text from pg_proc where oid='${sig}'::regprocedure`),'{postgres=X/postgres,service_role=X/postgres}');
    for(const role of ['anon','authenticated'] as const)await c.rejects(c.sql(call(x.actor,await at(),TENANT_M16_RPC),role),'42501');
    const r=await at(),wire=await raw(x.actor,r,TENANT_M16_RPC);
    assert.equal(wire.type,'HUB_TENANT_M16_WIRE_V1',JSON.stringify(wire));
    const v=await readTenantM16(mtransport(),principal(x.actor),r);assert.equal(v.type,'HUB_TENANT_M16_V1',JSON.stringify(v));
    if(v.type==='HUB_TENANT_M16_V1'){assert.equal(v.complete,false);assert.equal(v.policy.available,false);assert.equal(v.evaluation.state,'UNKNOWN');assert.ok(v.components.every(c=>!c.complete));assert.equal(v.snapshot.database_snapshot,v.support.snapshot.database_snapshot);}
    const org=await c.newOrg(),a=await c.mkUser(org,[c.memberRole]),empty=await readTenantM16(mtransport(),principal(a),await at());assert.equal(empty.type,'HUB_TENANT_M16_V1');if(empty.type==='HUB_TENANT_M16_V1'){assert.equal(empty.members.length,0);assert.equal(empty.complete,false);assert.equal(empty.policy.state,'UNKNOWN');}
  });
  await t.test('forged revoked expired cross-organisation principals deny without existence or counts',async()=>{
    const r=await at(),revoked=await c.mkUser(x.org,[c.memberRole]);await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
    for(const o of [{p_verified_organisation_id:lit(foreign.org)},{p_verified_actor_user_id:lit(foreign.actor.id)},{p_verified_actor_user_id:lit(randomUUID())},{p_verified_session_iat:'1',p_verified_session_exp:'2'},{p_verified_credential_epoch:"'2000-01-01'"}] as Record<string,string>[])assert.deepEqual(await raw(x.actor,r,TENANT_M16_RPC,o),denied);
    assert.deepEqual(await raw(revoked,r,TENANT_M16_RPC),denied);
  });
  await t.test('TECH/EXEC self-reference, A to B to A and missing root return UNKNOWN in SQL for both RPCs',async()=>{
    for(const prefix of ['tech','exec'])for(const mode of ['self','cycle','orphan']){
      const y=await fields(),table=prefix==='tech'?'technical':'execution',obj=prefix==='tech'?y.asset:y.version;
      const state=`${prefix}-state-${obj.label}`,decision=`${prefix}-dec-${obj.label}`,prior=mode==='self'?state:mode==='cycle'?'cycle-B':'missing-root';
      const tables=[`${table}_field_states`,`${table}_field_decisions`];
      const disable=(await c.owner(`select coalesce(string_agg(format('alter table gov_repo.%I disable rule %I;',c.relname,r.rulename),' '),'') from pg_rewrite r join pg_class c on c.oid=r.ev_class where c.relname in (${tables.map(lit).join(',')}) and r.rulename<>'_RETURN'`));
      await c.sql(`begin; ${tables.map(t=>`alter table gov_repo.${t} disable trigger all;`).join(' ')} ${disable}
        ${mode==='cycle'?`insert into gov_repo.${table}_field_decisions select (jsonb_populate_record(null::gov_repo.${table}_field_decisions,to_jsonb(d)||jsonb_build_object('decision_id','cycle-B-dec','expected_current_state_id',${lit(state)}))).* from gov_repo.${table}_field_decisions d where organisation_id='${y.org}' and decision_id=${lit(decision)};
        insert into gov_repo.${table}_field_states select (jsonb_populate_record(null::gov_repo.${table}_field_states,to_jsonb(s)||jsonb_build_object('state_id','cycle-B','previous_state_id',${lit(state)},'decision_id','cycle-B-dec'))).* from gov_repo.${table}_field_states s where organisation_id='${y.org}' and state_id=${lit(state)};`:''}
        update gov_repo.${table}_field_states set previous_state_id=${lit(prior)} where organisation_id='${y.org}' and state_id=${lit(state)};
        update gov_repo.${table}_field_decisions set expected_current_state_id=${lit(prior)} where organisation_id='${y.org}' and decision_id=${lit(decision)};
        ${disable.replaceAll('disable rule','enable rule')} ${tables.map(t=>`alter table gov_repo.${t} enable trigger all;`).join(' ')} commit;`,'m16_bootstrap');
      assert.equal(await c.owner(`select previous_state_id from gov_repo.${table}_field_states where organisation_id='${y.org}' and state_id=${lit(state)}`),prior);
      for(const rpc of [TENANT_FIELDS_RPC,TENANT_M16_RPC])assert.equal((await raw(y.actor,await at(),rpc)).type,rpc===TENANT_FIELDS_RPC?'HUB_TENANT_FIELDS_UNKNOWN_V1':'HUB_TENANT_M16_UNKNOWN_V1',`${prefix} ${mode} ${rpc}`);
    }
  });
  await t.test('TECH/EXEC never as-of values; post-effective decisions are explicitly diagnostic',async()=>{
    const y=await fields(),r=await at();
    for(const prefix of ['tech','exec']){
      const table=prefix==='tech'?'technical':'execution',obj=prefix==='tech'?y.asset:y.version;
      await c.owner(`begin;
        insert into gov_repo.${table}_field_decisions select (jsonb_populate_record(null::gov_repo.${table}_field_decisions,to_jsonb(d)||jsonb_build_object('decision_id','after-${prefix}','expected_current_state_id','${prefix}-state-${obj.label}','decided_at',now()))).* from gov_repo.${table}_field_decisions d where organisation_id='${y.org}' and decision_id='${prefix}-dec-${obj.label}';
        insert into gov_repo.${table}_field_states select (jsonb_populate_record(null::gov_repo.${table}_field_states,to_jsonb(s)||jsonb_build_object('state_id','after-${prefix}','previous_state_id','${prefix}-state-${obj.label}','decision_id','after-${prefix}','recorded_at',now()))).* from gov_repo.${table}_field_states s where organisation_id='${y.org}' and state_id='${prefix}-state-${obj.label}'; commit;`);
    }
    const baseline=await readTenantFields(transport(),principal(y.actor),r);assert.equal(baseline.type,'HUB_TENANT_FIELDS_V1',JSON.stringify(baseline));
    if(baseline.type==='HUB_TENANT_FIELDS_V1')for(const m of baseline.members.filter(m=>m.record_type.startsWith('TECH_')||m.record_type.startsWith('EXEC_'))){assert.equal(m.temporal.state,'UNKNOWN');assert.equal((m as any).diagnostic.basis,'DATABASE_SNAPSHOT_ONLY');}
    if(baseline.type==='HUB_TENANT_FIELDS_V1')for(const tag of ['TECH_DECISION','EXEC_DECISION','TECH_STATE','EXEC_STATE']){
      const later=baseline.members.find(m=>m.record_type===tag&&m.record_id.startsWith('after-')) as any;
      assert.equal(later.diagnostic.decided_after_effective_at,true,tag);
      if(tag.endsWith('_STATE'))assert.equal(later.metadata.decided_at,undefined,'state flag uses its own diagnostic recorded_at');
      const original=baseline.members.find(m=>m.record_type===tag&&!m.record_id.startsWith('after-')) as any;
      assert.equal(original.diagnostic.decided_after_effective_at,false,tag);
    }
  });
  await t.test('root-only chain walk: valid-wire differential; 5000 TECH and EXEC revisions have bounded time, buffers and no path arrays',async()=>{
    const y=await fields();
    async function appendChain(prefix:'tech'|'exec',first:number,last:number){
      const table=prefix==='tech'?'technical':'execution',obj=prefix==='tech'?y.asset:y.version;
      const root=`${prefix}-state-${obj.label}`,decision=`${prefix}-dec-${obj.label}`;
      await c.owner(`begin;
        insert into gov_repo.${table}_field_decisions
        select (jsonb_populate_record(null::gov_repo.${table}_field_decisions,to_jsonb(d)||jsonb_build_object(
          'decision_id','linear-${prefix}-decision-'||i,'expected_current_state_id',case when i=1 then ${lit(root)} else 'linear-${prefix}-state-'||(i-1) end))).*
        from gov_repo.${table}_field_decisions d cross join generate_series(${first},${last}) i where d.organisation_id='${y.org}' and d.decision_id=${lit(decision)} order by i;
        insert into gov_repo.${table}_field_states
        select (jsonb_populate_record(null::gov_repo.${table}_field_states,to_jsonb(s)||jsonb_build_object(
          'state_id','linear-${prefix}-state-'||i,'decision_id','linear-${prefix}-decision-'||i,
          'previous_state_id',case when i=1 then ${lit(root)} else 'linear-${prefix}-state-'||(i-1) end))).*
        from gov_repo.${table}_field_states s cross join generate_series(${first},${last}) i where s.organisation_id='${y.org}' and s.state_id=${lit(root)} order by i;
        commit;`);
    }
    for(const prefix of ['tech','exec'] as const)await appendChain(prefix,1,31);
    const signatures=[TENANT_FIELDS_RPC,TENANT_M16_RPC].map(rpc=>`gov_repo.${rpc}(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)`);
    const definitions=(await Promise.all(signatures.map(sig=>c.owner(`select pg_get_functiondef('${sig}'::regprocedure)`)))).map(def=>def.replaceAll('\r\n','\n'));
    const start=definitions[0]!.indexOf('tech_chain('),end=definitions[0]!.indexOf('  ), component_status',start);
    const kernel=definitions[0]!.slice(start,end);
    assert.ok(kernel.length>0&&definitions[1]!.includes(kernel),'both RPCs use the same detector');
    const oldDefinitions=definitions.map(def=>{
      for(const prefix of ['tech','exec']){
        const a=def.indexOf(`${prefix}_chain(`),b=def.indexOf(prefix==='tech'?'  ), exec_chain(':'  ), component_status',a);
        assert.ok(a>0&&b>a);
        def=def.slice(0,a)+`${prefix}_chain(origin,state_id,previous_state_id,path,cycle) AS (
          SELECT state_id,state_id,previous_state_id,ARRAY[state_id]::text[],false FROM ${prefix}_states
          UNION ALL SELECT c.origin,p.state_id,p.previous_state_id,c.path||p.state_id,p.state_id=ANY(c.path)
          FROM ${prefix}_chain c JOIN ${prefix}_states p ON p.state_id=c.previous_state_id WHERE NOT c.cycle
`+def.slice(b);
        def=def.replace(`OR EXISTS(SELECT 1 FROM ${prefix}_state_counts s LEFT JOIN ${prefix}_chain_counts c USING(canonical_object_id,field_key)
      WHERE c.reached IS DISTINCT FROM s.total)`,`OR EXISTS(SELECT 1 FROM ${prefix}_chain WHERE cycle)
          OR EXISTS(SELECT 1 FROM ${prefix}_states s WHERE NOT EXISTS(SELECT 1 FROM ${prefix}_chain c WHERE c.origin=s.state_id AND c.previous_state_id IS NULL))`);
      }
      assert.ok(!def.includes('tech_state_counts')&&!def.includes('exec_state_counts'),'old detector fixture must replace both definitions and guards');
      return def;
    });
    const r={...await at(),page_size:1000},healthy=await Promise.all([TENANT_FIELDS_RPC,TENANT_M16_RPC].map(rpc=>raw(y.actor,r,rpc)));
    try{
      for(const def of oldDefinitions)await c.owner(def);
      for(const [i,rpc]of [TENANT_FIELDS_RPC,TENANT_M16_RPC].entries()){
        const prior=await raw(y.actor,r,rpc),current=healthy[i]!;
        const base=(v:any)=>rpc===TENANT_FIELDS_RPC?v:v.fields;
        assert.equal(current.type,rpc===TENANT_FIELDS_RPC?'HUB_TENANT_FIELDS_WIRE_V1':'HUB_TENANT_M16_WIRE_V1');
        assert.equal(prior.type,current.type);
        assert.deepEqual(base(prior).pages,base(current).pages,'identical ordered payloads/digests for every valid historical member');
        assert.deepEqual(JSON.parse(base(prior).proof.payload).components,JSON.parse(base(current).proof.payload).components);
      }
    }finally{for(const def of definitions)await c.owner(def);}
    for(const prefix of ['tech','exec'] as const)await appendChain(prefix,32,4999);
    const detector=`WITH RECURSIVE tech_states AS MATERIALIZED (select * from gov_repo.technical_field_states where organisation_id='${y.org}'),
      exec_states AS MATERIALIZED (select * from gov_repo.execution_field_states where organisation_id='${y.org}'),
      ${kernel.replaceAll('p_verified_organisation_id',`'${y.org}'::uuid`)}
      ) SELECT (SELECT count(*) FROM tech_chain) tech_reached,(SELECT count(*) FROM exec_chain) exec_reached,
      EXISTS(SELECT 1 FROM tech_state_counts s LEFT JOIN tech_chain_counts c USING(canonical_object_id,field_key) WHERE c.reached IS DISTINCT FROM s.total)
      OR EXISTS(SELECT 1 FROM exec_state_counts s LEFT JOIN exec_chain_counts c USING(canonical_object_id,field_key) WHERE c.reached IS DISTINCT FROM s.total) invalid`;
    const result=JSON.parse(await c.owner(`select row_to_json(d) from (${detector}) d`));
    assert.deepEqual(result,{tech_reached:5001,exec_reached:5000,invalid:false});
    const plan=JSON.parse(await c.owner(`begin; set local statement_timeout='10s'; set local work_mem='4MB'; EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) ${detector}; commit;`))[0];
    const walk=(p:any):any[]=>[p,...(p.Plans??[]).flatMap(walk)],nodes=walk(plan.Plan);
    assert.deepEqual(nodes.filter(n=>n['Node Type']==='Recursive Union').map(n=>n['Actual Rows']).sort((a,b)=>a-b),[5000,5001]);
    assert.ok(plan['Execution Time']<5000,`detector ${plan['Execution Time']}ms`);
    assert.ok((plan.Plan['Temp Written Blocks']??0)<128,'no path-array spill');
    for(const table of ['technical_field_states','execution_field_states'])
      assert.ok(nodes.some(n=>n['Node Type']==='Index Scan'&&n['Relation Name']===table&&n['Actual Loops']>=5000&&n['Index Cond'].includes('previous_state_id')),'parameterized successor index: '+table);
    t.diagnostic(`5000 revisions per chain: ${plan['Execution Time']}ms, shared hits ${plan.Plan['Shared Hit Blocks']}, temp written ${plan.Plan['Temp Written Blocks']??0}; recursive rows 5001/5000 including second TECH root`);
    // Closed 5000-state cycles have no root; no recursion is entered. Then test
    // an orphaned 5000-state chain. Both use the exact production detector CTEs.
    for(const mode of ['cycle','orphan']){
      for(const [prefix,table,obj]of [['tech','technical',y.asset],['exec','execution',y.version]] as const){
        const rules=await c.owner(`select coalesce(string_agg(format('alter table gov_repo.%I disable rule %I;',c.relname,r.rulename),' '),'') from pg_rewrite r join pg_class c on c.oid=r.ev_class where c.oid='gov_repo.${table}_field_states'::regclass and r.rulename<>'_RETURN'`);
        await c.sql(`begin; alter table gov_repo.${table}_field_states disable trigger all; ${rules}
          update gov_repo.${table}_field_states set previous_state_id=${lit(mode==='cycle'?`linear-${prefix}-state-4999`:'missing-root')} where organisation_id='${y.org}' and state_id=${lit(`${prefix}-state-${obj.label}`)};
          ${rules.replaceAll('disable rule','enable rule')} alter table gov_repo.${table}_field_states enable trigger all; commit;`,'m16_bootstrap');
      }
      const invalid=JSON.parse(await c.owner(`select row_to_json(d) from (${detector}) d`));
      assert.equal(invalid.invalid,true,mode);assert.equal(invalid.tech_reached,1);assert.equal(invalid.exec_reached,0);
    }
  });
  const rk=await responsibilityKit(c),ctx=await rk.setup();
  await hubReceipts(ctx.org,ctx.objects as unknown as Record<string,string>);
  const pin=await rk.party(ctx,'s3e'),logical=rk.keyOf('AGENT',ctx.objects.agent,'BUSINESS_OWNER',pin.partyId);
  const assignment=await rk.assign(ctx,'s3e',logical,pin),projection=readProjectionKit(c);
  const rehash=(v:any,edit:(rows:any[],proof:any)=>void)=>{
    const rows=v.pages.flatMap((p:any)=>p.members),members=rows.map((m:any)=>JSON.parse(m.payload)),proof=JSON.parse(v.proof.payload);
    edit(members,proof);rows.forEach((row:any,i:number)=>{row.payload=JSON.stringify(members[i]);row.digest=hash(row.payload);});
    proof.membership_digest=hash(rows.map((r:any)=>r.digest).join(''));v.proof.payload=JSON.stringify(proof);v.proof.digest=hash(v.proof.payload);return v;
  };
  await t.test('adapter rejects rehashed components, snapshot, identity, coordinates, partial pages and unknown columns',async()=>{
    const r={...await at(),page_size:1};
    const edits=[(rows:any[],p:any)=>{p.components[0].complete=true;},(rows:any[],p:any)=>{p.database_snapshot='1:2:';},
      (rows:any[])=>{rows.find(r=>r.read_id==='R-M16-PASSPORT').upstream_row.target_canonical_object_id=foreign.agent.objectId;},
      (rows:any[])=>{rows.find(r=>r.read_id==='R-M16-PASSPORT').upstream_row.read_effective_at='2000-01-01T00:00:00Z';},
      (rows:any[])=>{rows[0].upstream_row.private_content='must not escape';},(rows:any[],p:any)=>{p.base_proof_digest='a'.repeat(64);}];
    for(const edit of edits)assert.equal((await readTenantM16(mtransport(v=>rehash(v,edit)),principal(ctx.member),r)).type,'HUB_TENANT_M16_UNKNOWN_V1');
    assert.equal((await readTenantM16(mtransport(v=>{v.pages.pop();return v;}),principal(ctx.member),r)).type,'HUB_TENANT_M16_UNKNOWN_V1');
    assert.equal((await readTenantM16(mtransport(v=>{v.fields.pages.pop();return v;}),principal(ctx.member),r)).type,'HUB_TENANT_M16_UNKNOWN_V1');
    assert.equal((await readTenantM16(mtransport(v=>{v.proof.digest='a'.repeat(64);return v;}),principal(ctx.member),r)).type,'HUB_TENANT_M16_UNKNOWN_V1');
  });
  await t.test('exact Passport and conflict rows equal unchanged M16 RPCs; all five key families remain closed',async()=>{
    const r=await at(),v=await readTenantM16(mtransport(),principal(ctx.member),r);
    assert.equal(v.type,'HUB_TENANT_M16_V1',JSON.stringify(v));if(v.type!=='HUB_TENANT_M16_V1')return;
    const passport=JSON.parse(lastLine(await c.svc(`set timezone='UTC'; ${projection.passportSql(ctx.member,ctx.objects.agent,null,lit(r.effective_at),lit(r.recorded_cutoff))}`)));
    assert.equal(passport.length,1);
    assert.deepEqual(v.members.filter(m=>m.read_id==='R-M16-PASSPORT').map(m=>m.upstream_row),passport);
    const conflict=await projection.conflict(ctx.member,{subjectKind:'RESPONSIBILITY_ASSIGNMENT',targetType:'CANONICAL_OBJECT',targetCanonicalKind:'AGENT',targetCanonicalObjectId:ctx.objects.agent,responsibilityRole:'BUSINESS_OWNER',governancePartyId:pin.partyId},{at:lit(r.effective_at),cutoff:lit(r.recorded_cutoff)});
    const original=JSON.parse(lastLine(await c.svc(`set timezone='UTC'; ${projection.conflictSql(ctx.member,{subjectKind:'RESPONSIBILITY_ASSIGNMENT',targetType:'CANONICAL_OBJECT',targetCanonicalKind:'AGENT',targetCanonicalObjectId:ctx.objects.agent,responsibilityRole:'BUSINESS_OWNER',governancePartyId:pin.partyId},lit(r.effective_at),lit(r.recorded_cutoff))}`)));
    assert.equal(conflict.outcome,'RESOLVED');
    const rows=v.members.filter(m=>m.read_id==='R-M16-CONFLICT').map(m=>m.upstream_row);
    assert.deepEqual([...rows].sort((a:any,b:any)=>a.row_kind.localeCompare(b.row_kind)),[...original].sort((a:any,b:any)=>a.row_kind.localeCompare(b.row_kind)));
    assert.ok(v.members.every((m:any)=>m.temporal.state==='UNKNOWN'&&!m.temporal.complete));
  });
  await t.test('late M16 proposals and support insertions never become complete or borrow timestamps; revocation preserves historical readback',async()=>{
    const r=await at(),prior=await readTenantM16(mtransport(),principal(ctx.member),r);assert.equal(prior.type,'HUB_TENANT_M16_V1');
    await c.owner(`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash) values('${ctx.org}','late-m16-support','HASH_ONLY',now(),repeat('a',64),'1.0','{}',repeat('a',64));
      insert into gov_repo.l14_support_links(organisation_id,support_link_id,owner_kind,fact_state_id,evidence_id) values('${ctx.org}','${randomUUID()}','FACT_STATE','${assignment.stateId}','late-m16-support');`);
    const late=await readTenantM16(mtransport(),principal(ctx.member),r);assert.equal(late.type,'HUB_TENANT_M16_V1');
    if(late.type==='HUB_TENANT_M16_V1'){assert.ok(JSON.stringify(late.members).includes('late-m16-support'));assert.ok(late.components.every(c=>!c.complete));assert.ok(late.members.every((m:any)=>m.temporal.state==='UNKNOWN'));}
    await rk.revoke(ctx,'s3e',logical,pin.stateId,assignment.stateId);
    const historical=await readTenantM16(mtransport(),principal(ctx.member),r),current=await readTenantM16(mtransport(),principal(ctx.member),await at());
    assert.equal(historical.type,'HUB_TENANT_M16_V1');assert.equal(current.type,'HUB_TENANT_M16_V1');
    if(historical.type==='HUB_TENANT_M16_V1'&&current.type==='HUB_TENANT_M16_V1'){
      assert.equal(historical.members.filter(m=>m.read_id==='R-M16-PASSPORT').length,1);
      assert.equal(current.members.filter(m=>m.read_id==='R-M16-PASSPORT').length,0);
      assert.ok(current.components.every(c=>!c.complete));
    }
    const submitted=await rk.submit(ctx,ctx.member,'s3e-late',rk.validateProposal(logical,pin.stateId));assert.ok(submitted.proposal_id);
    const old=await readTenantM16(mtransport(),principal(ctx.member),r);assert.equal(old.type,'HUB_TENANT_M16_V1');if(old.type==='HUB_TENANT_M16_V1')assert.ok(!JSON.stringify(old.members).includes(submitted.proposal_id));
    const now=await readTenantM16(mtransport(),principal(ctx.member),await at());assert.equal(now.type,'HUB_TENANT_M16_V1',JSON.stringify(now));
    if(now.type==='HUB_TENANT_M16_V1'){assert.ok(JSON.stringify(now.members).includes(submitted.proposal_id));assert.ok(now.components.every(c=>!c.complete));}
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
  await t.test('READ COMMITTED only; expiry after a source lock is revalidated before release',async()=>{
    const r=await at();assert.deepEqual(JSON.parse(lastLine(await c.svc(`begin isolation level repeatable read; ${call(x.actor,r,TENANT_M16_RPC)} rollback;`))),denied);
    {
      const a=await c.mkUser(x.org,[c.memberRole]),writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader);
      try{
        assert.equal((await writer.run('begin; lock table gov_repo.l14_support_links in access exclusive mode;')).err,'');
        const pending=reader.run(call(a,r,TENANT_M16_RPC,{p_verified_session_exp:String(Math.floor(Date.now()/1000)+2)}));
        await blocked(rp,wp);
        await new Promise(resolve=>setTimeout(resolve,2200));await writer.run('commit;');const v=await pending;assert.equal(v.err,'');assert.deepEqual(JSON.parse(lastLine(v.out)),denied);
      }finally{await writer.run('rollback;');}
    }
  });
  await t.test('source timeout after eligibility is UNKNOWN; initial eligibility timeout denies',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at();
    try{
      await writer.run(`begin; select 1 from gov_repo.organisations where organisation_id='${x.org}' for update;`);
      let pending=reader.run(call(x.actor,r,TENANT_M16_RPC));await blocked(rp,wp);let v=await pending;assert.equal(v.err,'');assert.deepEqual(JSON.parse(lastLine(v.out)),denied);await writer.run('rollback;');
      await writer.run('begin; lock table gov_repo.l14_support_links in access exclusive mode;');pending=reader.run(call(x.actor,r,TENANT_M16_RPC));await blocked(rp,wp);v=await pending;assert.equal(v.err,'');assert.equal(JSON.parse(lastLine(v.out)).type,'HUB_TENANT_M16_UNKNOWN_V1');
    }finally{await writer.run('rollback;');}
  });
  await t.test('same instruction snapshot spans M16 and support pages during a committed late write',async()=>{
    const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),r=await at(),pending=kit(ctx.org,'AGENT');
    try{
      assert.equal((await writer.run(`begin; lock table gov_repo.l14_support_links in access exclusive mode; ${pending.sql}`)).err,'');
      const reading=reader.run(call(ctx.member,r,TENANT_M16_RPC));await blocked(rp,wp);await writer.run('commit;');
      const v=await reading;assert.equal(v.err,'');const wire=JSON.parse(lastLine(v.out));assert.equal(wire.type,'HUB_TENANT_M16_WIRE_V1');
      const outer=JSON.parse(wire.proof.payload),base=JSON.parse(wire.fields.proof.payload);assert.equal(outer.database_snapshot,base.database_snapshot);
      assert.ok(!JSON.stringify(wire.fields.pages).includes(pending.objectId));
    }finally{await writer.run('rollback;');}
  });
});
