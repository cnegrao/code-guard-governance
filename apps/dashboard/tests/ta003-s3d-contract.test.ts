import {REGISTERED_TA003_RM0_CAPACITY,REGISTERED_TA003_RM1A_GRAPH,REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readTenantFields } from '../../../packages/assurance-hub-contracts/src/tenant-fields';

const migration='supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql';
const rm0Migration='supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name;
const rm1aMigration='supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name;
const dependencyMigration='supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name;
test('S3D: additive only; exact service_role EXECUTE, unchanged historical migrations, single acquisition and principal revalidation',()=>{
  const root=fileURLToPath(new URL('../../../',import.meta.url));
  const paths=execFileSync('git',['diff','--name-only','89f08856c5566a456222b87d6ad5338ce8bd0f66','--',':(glob)**/migrations/**'],{cwd:root,encoding:'utf8'}).trim();
  assert.ok(paths===''||paths.split(/\r?\n/).every(p=>[dependencyMigration,rm1aMigration,rm0Migration,migration,'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql'].includes(p)),paths);
  const sql=readFileSync(new URL('../../../'+migration,import.meta.url),'utf8').replace(/--[^\n]*/g,'');
  assert.equal((sql.match(/CREATE FUNCTION /g)??[]).length,1);
  assert.equal((sql.match(/GRANT EXECUTE /g)??[]).length,1);
  assert.match(sql,/REVOKE ALL ON FUNCTION gov_repo\.hub_read_tenant_fields_v1\([^;]+FROM PUBLIC,anon,authenticated,service_role;/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION gov_repo\.hub_read_tenant_fields_v1\([^;]+TO service_role;/);
  assert.doesNotMatch(sql,/CREATE OR REPLACE|ALTER TABLE|CREATE (?:TABLE|TYPE|POLICY|ROLE)|GRANT SELECT|GRANT[^;]*(?:l14_session_basis|discovery_machine)|FROM gov_repo\.(?:agents|ai_systems|discovery_machine_admissions)\b/i);
  assert.equal((sql.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g)??[]).length,2);
  assert.equal((sql.match(/INTO v_result FROM proof/g)??[]).length,1);
  assert.match(sql,/'resolver_version','TA003_S3D_V1'/);
  assert.match(sql,/c\.component NOT IN \('PROFILE','RUNS','TECHNICAL','EXECUTION'\)/);
  assert.match(sql,/temporal_state='UNKNOWN' OR n\.admission_state='UNKNOWN'/);
  assert.match(sql,/record_type LIKE 'TECH\\_%' ESCAPE '\\' OR record_type LIKE 'EXEC\\_%' ESCAPE '\\' THEN false/);
});

test('S3D: transport failure and augmented denial never disclose members or existence',async()=>{
  const principal={organisationId:'abcdefab-1111-2222-3333-123456abcdef',actorUserId:'fedcbafe-1111-2222-3333-fedcba654321',issuedAtSeconds:1,expiresAtSeconds:2,credentialEpoch:'2026-10-01T00:00:00.123456Z'};
  const request={effective_at:principal.credentialEpoch,recorded_cutoff:principal.credentialEpoch,page_size:1};
  const denied={type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'};
  for(const transport of [{async rpc(){throw Error('private');}},{async rpc(){return {data:{...denied,count:0},error:null};}},{async rpc(){return {data:{},error:'private'};}}]){
    const v=await readTenantFields(transport,principal,request);assert.equal(v.type,'HUB_TENANT_FIELDS_UNKNOWN_V1');assert.ok(!('members'in v));
  }
  assert.deepEqual(await readTenantFields({async rpc(){return {data:denied,error:null};}},principal,request),denied);
});
