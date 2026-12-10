import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {readTenantRisk} from '../../../packages/assurance-hub-contracts/src/tenant-risk';
import {REGISTERED_TA003_S3F_RISK} from './helpers/m17-canonical-migration-chain';
const sql=readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_S3F_RISK.name,import.meta.url),'utf8').replaceAll('\r\n','\n');
test('S3F exact function inventory: one service-role wrapper, seven private stable invokers, no upstream/table/grant change',()=>{
 const code=sql.replace(/--[^\n]*/g,'');
 assert.equal((code.match(/CREATE FUNCTION /g)??[]).length,8);assert.equal((code.match(/GRANT EXECUTE /g)??[]).length,1);
 assert.equal((code.match(/STABLE SECURITY INVOKER/g)??[]).length,7);assert.equal((code.match(/VOLATILE SECURITY DEFINER/g)??[]).length,1);
 assert.equal((code.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g)??[]).length,2);
 assert.doesNotMatch(code,/CREATE OR REPLACE|ALTER TABLE|CREATE (?:TABLE|ROLE|TYPE|POLICY)|GRANT (?:SELECT|UPDATE)|(?:CREATE|ALTER|DROP) FUNCTION gov_repo\.l1[45]_/i);
 assert.match(code,/REVOKE ALL ON FUNCTION gov_repo\.hub_read_tenant_risk_v1\([^;]+FROM PUBLIC,anon,authenticated,service_role;/);
 assert.match(code,/GRANT EXECUTE ON FUNCTION gov_repo\.hub_read_tenant_risk_v1\([^;]+TO service_role;/);
 assert.equal((code.match(/INTO v_result FROM proof/g)??[]).length,1);
 assert.doesNotMatch(code,/gov_repo\.l15_read_\w+\(/);assert.doesNotMatch(code,/\bpath\|\||\bANY\(c\.path\)|chain\(origin/);
 assert.match(code,/'R-M17-SIGNALS','R-M17-HYPOTHESES'/);assert.doesNotMatch(code,/FROM gov_repo\.l15_risk_(?:signals|hypotheses)/);
 for(const name of ['l15_residual_dependency_cause_v1','l15_risk_scenario_definition_valid_state_v1','l14_governance_party_valid_state_v1','frame_identity'])assert.match(code,new RegExp(`'${name}'`));
});
test('S3F private reads preserve upstream bodies after removing eligibility and DB-time defaults; overlay nests only stable clone',()=>{
 const files:Record<string,string>={governed_risk_v1:'20261013140000_m17_s3_governed_risk_v1.sql',risk_assessment_v1:'20261013160000_m17_s4_inherent_risk_assessment_v1.sql',risk_assessment_v2:'20261016021012_m17_s6_residual_risk_acceptance_v1.sql',risk_treatment_v1:'20261015122639_m17_s5_risk_treatment_v1.sql',risk_acceptance_v1:'20261016021012_m17_s6_residual_risk_acceptance_v1.sql',risk_projections_v1:'20261017020733_m17_s7a_read_projections_v1.sql',passport_risk_overlay_v1:'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'};
 const body=(s:string,name:string)=>{const re=new RegExp(`CREATE (?:OR REPLACE )?FUNCTION gov_repo\\.${name}\\([\\s\\S]*?AS (\\$\\w*\\$)([\\s\\S]*?)\\1;`);const m=s.match(re);assert.ok(m,name);return m[2]!;};
 const normalize=(s:string)=>s.replace(/--[^\n]*/g,'').replace(/\s+/g,' ').trim();
 for(const [name,file]of Object.entries(files)){
  let expected=body(readFileSync(new URL('../../../supabase/migrations/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n'),'l15_read_'+name)
   .replace(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1\([\s\S]*?\);/g,'').replace(/(?:pg_catalog\.)?clock_timestamp\(\)/g,'p_effective_at')
   .replaceAll('gov_repo.l15_read_risk_projections_v1','gov_repo.hub_m17_risk_projections_v1_snapshot');
  assert.equal(normalize(body(sql,'hub_m17_'+name+'_snapshot')),normalize(expected),name);
 }
});
test('S3F transport failures and augmented denial remain opaque UNKNOWN',async()=>{
 const principal={organisationId:'abcdefab-1111-2222-3333-123456abcdef',actorUserId:'fedcbafe-1111-2222-3333-fedcba654321',issuedAtSeconds:1,expiresAtSeconds:2,credentialEpoch:'2026-10-01T00:00:00.123456Z'},request={effective_at:principal.credentialEpoch,recorded_cutoff:principal.credentialEpoch,page_size:1};
 const denied={type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'};
 for(const data of [{},null,{...denied,count:0},{type:'HUB_TENANT_RISK_WIRE_V1'}]){const r=await readTenantRisk({async rpc(){return {data,error:null};}},principal,request);assert.equal(r.type,'HUB_TENANT_RISK_UNKNOWN_V1');assert.ok(!('members'in r));}
 assert.deepEqual(await readTenantRisk({async rpc(){return {data:denied,error:null};}},principal,request),denied);
 assert.equal((await readTenantRisk({async rpc(){throw Error('private');}},principal,request)).type,'HUB_TENANT_RISK_UNKNOWN_V1');
});
