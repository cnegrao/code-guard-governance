import {REGISTERED_TA003_RM0_CAPACITY,REGISTERED_TA003_RM1A_GRAPH,REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readTenantSupport, type TenantSupportTransport } from '../../../packages/assurance-hub-contracts/src/tenant-support';
import { tenantSessionBinding } from '../../../packages/assurance-hub-contracts/src/tenant-inventory';
const migration='supabase/migrations/20261207021500_ta003_s3c_evidence_profiles_v1.sql';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const at='2026-10-01T00:00:00.123456Z';
const principal={organisationId:'ABCDEFAB-1111-2222-3333-123456ABCDEF',actorUserId:'FEDCBAFE-1111-2222-3333-FEDCBA654321',issuedAtSeconds:1,expiresAtSeconds:2,credentialEpoch:at};
const request={effective_at:at,recorded_cutoff:at,page_size:1};
function transport(mutate:(v:any)=>any=v=>v,empty=false):TenantSupportTransport {return {async rpc(_name,args){
  const payload=JSON.stringify({key:'RUN:run-1',record_type:'RUN',record_id:'run-1',record_version:'1',organisation_id:principal.organisationId.toLowerCase(),
    effective_from:null,recorded_at:null,state_digest:'a'.repeat(64),dependencies:[],component:'RUNS',temporal:{state:'UNKNOWN',proof_basis:null,reason_codes:['TEMPORAL_PROOF_UNAVAILABLE']},
    admitted_by:[],admission:{state:'UNKNOWN',reason_codes:['TEMPORAL_PROOF_UNAVAILABLE']},
    metadata:{source_connection_id:'connection',source_system_id:'catalog',adapter_name:'scanner',adapter_version:'1',mode:'FULL',status:'SUCCEEDED',source_version:null,declared_started_at:at,declared_completed_at:at}});
  const rows=empty?[]:[{payload,digest:hash(payload)}];
  const proof=JSON.stringify({organisation_id:principal.organisationId.toLowerCase(),acquisition_id:args.p_acquisition_id,effective_at:at,recorded_cutoff:at,
    database_snapshot:'1:10:2',resolver_version:'TA003_S3C_V2',resolver_digest:'b'.repeat(64),page_size:1,membership_digest:hash(rows.map(r=>r.digest).join('')),session_binding:tenantSessionBinding(principal),
    components:['EVIDENCE','IDENTITY','PROFILE','RECONCILIATION','RUNS'].map(component=>({component,complete:!['PROFILE','RUNS'].includes(component),temporal_state:['PROFILE','RUNS'].includes(component)?'UNKNOWN':'PROVEN',reason_codes:['PROFILE','RUNS'].includes(component)?['TEMPORAL_PROOF_UNAVAILABLE']:[]}))});
  return {data:mutate({type:'HUB_TENANT_SUPPORT_WIRE_V1',proof:{payload:proof,digest:hash(proof)},pages:empty?[]:[{page:0,members:rows}],pages_complete:true,complete:false,snapshot_state:'ATOMIC'}),error:null};
}};}
function rehash(v:any,edit:(m:any)=>void){const row=v.pages[0].members[0],m=JSON.parse(row.payload);edit(m);row.payload=JSON.stringify(m);row.digest=hash(row.payload);
  const proof=JSON.parse(v.proof.payload);proof.membership_digest=hash(v.pages.flatMap((p:any)=>p.members.map((m:any)=>m.digest)).join(''));
  v.proof.payload=JSON.stringify(proof);v.proof.digest=hash(v.proof.payload);return v;}

const rm0Migration='supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name;
const rm1aMigration='supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name;
const dependencyMigration='supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name;
test('S3C static: historical migrations unchanged; only three explicit Hub ACLs and single-statement acquisitions',()=>{
  const root=fileURLToPath(new URL('../../../',import.meta.url));
  const paths=execFileSync('git',['diff','--name-only','3d728b4d482d0e76514f7dce7d2100a429aadd85','--',':(glob)**/migrations/**'],{cwd:root,encoding:'utf8'}).trim();
  assert.ok(paths===''||paths.split(/\r?\n/).every(p=>[dependencyMigration,rm1aMigration,rm0Migration,migration, 'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql', "supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql",'supabase/migrations/20261207190000_ta003_s3c_admission_paths_v2.sql'].includes(p)),paths);
  const sql=readFileSync(new URL('../../../'+migration,import.meta.url),'utf8').replace(/--[^\n]*/g,'');
  assert.equal((sql.match(/CREATE FUNCTION /g)??[]).length,1);assert.equal((sql.match(/CREATE OR REPLACE FUNCTION /g)??[]).length,2);
  assert.equal((sql.match(/GRANT EXECUTE /g)??[]).length,3);assert.equal((sql.match(/TO service_role;/g)??[]).length,3);
  assert.doesNotMatch(sql,/GRANT\s+[^;]*\b(?:PUBLIC|anon|authenticated)\b/i);
  assert.doesNotMatch(sql,/ALTER TABLE|CREATE (?:TABLE|TYPE|POLICY|ROLE)|GRANT[^;]*(?:l14_session_basis|lock_and_resolve)|CREATE OR REPLACE FUNCTION gov_repo\.(?:l14|l15|materialize)/i);
  assert.equal((sql.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g)??[]).length,6);
  assert.equal((sql.match(/INTO v_result FROM proof/g)??[]).length,3);
  assert.equal((sql.match(/count\(\*\) OVER \(PARTITION BY m.mapping_id\) AS mapping_count/g)??[]).length,2);
  assert.doesNotMatch(sql,/AND count\(\*\) OVER/);
  assert.match(sql,/'resolver_version','TA003_S3A_V2'/);assert.match(sql,/'resolver_version','TA003_S3B_V2'/);
  assert.doesNotMatch(sql,/canonical_object_source_mappings|legacy_canonical|\.display_name|\.name\b/);
  assert.doesNotMatch(sql,/FROM gov_repo\.discovery_machine_admissions|GRANT\s+SELECT|TA003_S3C_BLOCKED_PROFILE_TEMPORAL_PROVENANCE/i);
  assert.match(sql,/NULL::timestamptz,NULL::timestamptz\s+FROM gov_repo\.agent_version_technical_profile_proposal_field_assertions/);
  assert.match(sql,/'pages_complete',true,'complete',false/);
});
test('S3C complete is snapshot-scoped; empty and nonempty retain UNKNOWN/HOLD; UUID binding is lowercase',async()=>{
  assert.equal(tenantSessionBinding(principal),tenantSessionBinding({...principal,organisationId:principal.organisationId.toLowerCase(),actorUserId:principal.actorUserId.toLowerCase()}));
  for(const empty of [true,false]){const v=await readTenantSupport(transport(v=>v,empty),principal,request);assert.equal(v.type,'HUB_TENANT_SUPPORT_V1');
    if(v.type==='HUB_TENANT_SUPPORT_V1'){assert.equal(v.pages_complete_for_database_snapshot,v.snapshot.database_snapshot);assert.equal(v.complete,false);assert.equal(v.temporal.state,'UNKNOWN');assert.equal(v.evaluation.state,'UNKNOWN');assert.equal(v.exposure.state,'HOLD');assert.ok(Object.isFrozen(v.members));}}
});
test('S3C partial/page/digest/rehashed metadata, foreign org, missing dependency, unknown versions and forged binding fail closed',async()=>{
  const cases=[(v:any)=>{v.pages=[];return v;},(v:any)=>{v.complete=true;return v;},(v:any)=>{v.pages_complete=false;return v;},(v:any)=>{v.pages[0].members[0].payload+=' ';return v;},
    (v:any)=>rehash(v,m=>{m.organisation_id='foreign';}),(v:any)=>rehash(v,m=>{m.dependencies=['EVIDENCE:missing'];}),
    (v:any)=>rehash(v,m=>{m.metadata.artifacts_scanned=0;}),(v:any)=>rehash(v,m=>{m.metadata.status='PARTIAL';}),
    (v:any)=>rehash(v,m=>{m.temporal={state:'PROVEN',proof_basis:'IMMUTABLE_ROW_TIMES',reason_codes:[]};m.effective_from=at;m.recorded_at=at;}),
    (v:any)=>rehash(v,m=>{m.admission={state:'PROVEN',reason_codes:[]};}),
    (v:any)=>rehash(v,m=>{m.component='IDENTITY';}),(v:any)=>rehash(v,m=>{m.record_type='UNKNOWN';}),
    (v:any)=>{const p=JSON.parse(v.proof.payload);p.session_binding='c'.repeat(64);v.proof.payload=JSON.stringify(p);v.proof.digest=hash(v.proof.payload);return v;}];
  for(const mutate of cases){const v=await readTenantSupport(transport(mutate),principal,request);assert.equal(v.type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');assert.ok(!('members'in v));}
  assert.equal((await readTenantSupport({async rpc(){throw Error('private');}},principal,request)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
  const denied={type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'};
  assert.deepEqual(await readTenantSupport({async rpc(){return {data:denied,error:null};}},principal,request),denied);
  assert.equal((await readTenantSupport({async rpc(){return {data:{...denied,count:0},error:null};}},principal,request)).type,'HUB_TENANT_SUPPORT_UNKNOWN_V1');
});
