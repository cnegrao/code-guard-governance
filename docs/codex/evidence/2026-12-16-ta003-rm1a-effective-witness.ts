import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {l14Cluster,lastLine} from '../../../apps/dashboard/tests/helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../../../apps/dashboard/tests/helpers/ta003-rm0-fixtures';
import {lit,named} from '../../../apps/dashboard/tests/helpers/m16-governed-write-fixtures';
async function main(){
 const c=await l14Cluster(console.log,{horizon:'M17S7B'});
 try{
  for(const f of readdirSync('supabase/migrations').filter(n=>/^\d{14}.*sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<='20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql').sort())await c.owner(readFileSync('supabase/migrations/'+f,'utf8'));
  const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
  const a=completeObjectFixture(org,'rm1a-effective-parent','AGENT');
  const v=completeObjectFixture(org,'rm1a-effective-version','AGENT_VERSION',a.objectId);
  await c.owner(a.sql);
  // Decide/materialize the second root with a later effective date; recorded rows
  // already exist before both reads. No source UPDATE/DELETE between the reads.
  const future=await c.owner(`select (clock_timestamp()+interval '5 seconds')::text`);
  let second=v.sql;
  const decisionStart=second.indexOf('insert into gov_repo.reconciliation_decisions');
  const decisionEnd=second.indexOf(';',decisionStart);
  const mappingStart=second.indexOf('insert into gov_repo.canonical_normalized_object_mappings');
  const mappingEnd=second.indexOf(';',mappingStart);
  assert.ok(decisionStart>=0&&mappingStart>=0);
  second=second.slice(0,mappingStart)+second.slice(mappingStart,mappingEnd).replaceAll('now()',`${lit(future)}::timestamptz`)+second.slice(mappingEnd);
  second=second.slice(0,decisionStart)+second.slice(decisionStart,decisionEnd).replaceAll('now()',`${lit(future)}::timestamptz`)+second.slice(decisionEnd);
  await c.owner(`begin; ${second}
   insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
    values('${org}','rm1a-effective-proposal',${lit(v.candidate)},'sha256','1',repeat('b',64),'1.0');
   insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
    values('${org}',${lit(v.objectId)},'rm1a-effective-proposal','sha256','1',repeat('b',64));
   insert into gov_repo.agent_version_technical_profile_field_evidence values('${org}',${lit(v.objectId)},'behaviorFingerprint',${lit(a.evidence)});
   insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${org}','rm1a-effective-proposal','behaviorFingerprint',${lit(a.evidence)});
   insert into gov_repo.agent_version_technical_profile_materializations values('rm1a-effective-application','${org}',${lit(v.objectId)},'rm1a-effective-proposal','APPLIED',now(),now()); commit;`);
  const cutoff=await c.owner(`select clock_timestamp()::text`);
  const early=await c.owner(`select clock_timestamp()::text`);
  assert.ok(new Date(early)<new Date(future),'first effective cut precedes future root');
  await c.owner(`select pg_sleep(greatest(0,extract(epoch from (${lit(future)}::timestamptz-clock_timestamp())))+0.25)`);
  const later=await c.owner(`select clock_timestamp()::text`);
  const sourceState=()=>c.owner(`select encode(sha256(convert_to(jsonb_build_object('evidence',(select to_jsonb(e) from gov_repo.discovery_evidence e where organisation_id='${org}' and evidence_id=${lit(a.evidence)}),'objects',(select jsonb_agg(to_jsonb(o) order by canonical_object_id) from gov_repo.canonical_objects o where organisation_id='${org}'),'profiles',(select jsonb_agg(to_jsonb(p) order by canonical_object_id) from gov_repo.agent_version_technical_profiles p where organisation_id='${org}'))::text,'UTF8')),'hex')`);
  const before=await sourceState();
  const source=readFileSync('supabase/migrations/20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql','utf8');
  const from=source.indexOf('WITH RECURSIVE',source.indexOf('AS $support$'));
  const to=source.indexOf('), component_status AS MATERIALIZED',from);
  assert.ok(from>0&&to>from,'extract exact oracle nodes/admission CTEs');
  const ctes=source.slice(from,to)+')';
  async function oracle(effective:string){
   const query=ctes.replaceAll('p_verified_organisation_id',lit(org)+'::uuid').replaceAll('p_recorded_cutoff',lit(cutoff)+'::timestamptz').replaceAll('p_effective_at',lit(effective)+'::timestamptz');
   return JSON.parse(await c.owner(`${query} select jsonb_build_object('key',key,'state_digest',state_digest,'temporal_state',temporal_state,'admission_state',admission_state,'admitted_by',admitted_by) from admitted_nodes where key=${lit('EVIDENCE:'+a.evidence)}`));
  }
  const first=await oracle(early),secondResult=await oracle(later);
  const actual=async(effective:string)=>JSON.parse(lastLine(await c.svc(`select gov_repo.hub_read_tenant_support_v1(${named({...c.principal(actor),p_effective_at:lit(effective),p_recorded_cutoff:lit(cutoff),p_page_size:'100',p_acquisition_id:lit('c7777777-7777-4777-8777-777777777777')})})`)));
  const wireA=await actual(early),wireB=await actual(later);
  const member=(wire:any)=>wire.pages?.flatMap((p:any)=>p.members.map((m:any)=>JSON.parse(m.payload))).find((m:any)=>m.key==='EVIDENCE:'+a.evidence);
  const after=await sourceState();
  const result={org,recorded_cutoff:cutoff,effective_early:early,effective_later:later,version_effective:future,early:first,later:secondResult,wire_early:{type:wireA.type,member:member(wireA)},wire_later:{type:wireB.type,member:member(wireB)},source_state_before:before,source_state_after:after};
  writeFileSync('.artifacts/agent/rm1a-effective-witness.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
  assert.equal(before,after);assert.equal(first.key,secondResult.key);assert.equal(first.state_digest,secondResult.state_digest);
  assert.equal(first.admission_state,'PROVEN');assert.equal(secondResult.admission_state,'UNKNOWN');
  assert.equal(wireA.type,'HUB_TENANT_SUPPORT_WIRE_V1');assert.equal(wireB.type,'HUB_TENANT_SUPPORT_WIRE_V1');
  assert.equal(member(wireA).admission.state,'PROVEN');assert.equal(member(wireB).admission.state,'UNKNOWN');
  console.log('WITNESS CONFIRMED: same immutable evidence version and recorded cutoff, different effective admission; no read-model migration executed.');
 }finally{c.stop();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
