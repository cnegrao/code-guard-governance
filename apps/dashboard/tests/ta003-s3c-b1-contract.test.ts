import {REGISTERED_TA003_RM0_CAPACITY,REGISTERED_TA003_RM1A_GRAPH,REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const rm0Migration='supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name;
const rm1aMigration='supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name;
const dependencyMigration='supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name;
test('S3C B1: only additive RPC replacement, exact transport ACL, one snapshot and explicit admission closure',()=>{
  const name='supabase/migrations/20261207190000_ta003_s3c_admission_paths_v2.sql';
  const root=fileURLToPath(new URL('../../../',import.meta.url));
  const paths=execFileSync('git',['diff','--name-only','eba32ab183dbb740352f929f2ec29d4c40e74977','--',':(glob)**/migrations/**'],{cwd:root,encoding:'utf8'}).trim();
  assert.ok(paths===''||[dependencyMigration,rm1aMigration,rm0Migration,name,'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql', 'supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql'].includes(paths)||paths.split(/\r?\n/).every(p=>[dependencyMigration,rm1aMigration,rm0Migration,name,'supabase/migrations/20261209023402_ta003_s3e_m16_passport_v1.sql', 'supabase/migrations/20261208152355_ta003_s3d_technical_execution_v1.sql'].includes(p)),paths);
  const sql=readFileSync(new URL('../../../'+name,import.meta.url),'utf8').replace(/--[^\n]*/g,'');
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION/g)??[]).length,1);
  assert.match(sql,/CREATE OR REPLACE FUNCTION gov_repo\.hub_read_tenant_support_v1/);
  assert.equal((sql.match(/GRANT EXECUTE/g)??[]).length,1);
  assert.doesNotMatch(sql,/ALTER TABLE|CREATE (?:TABLE|TYPE|POLICY|ROLE)|GRANT\s+[^;]*\b(?:PUBLIC|anon|authenticated)\b|GRANT[^;]*(?:l14_session_basis|discovery_machine)/i);
  assert.equal((sql.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g)??[]).length,2);
  assert.equal((sql.match(/INTO v_result FROM proof/g)??[]).length,1);
  for(const cte of ['merge_sets','admission_edges','admission_reachable','admission_unknown','admitted_nodes'])assert.match(sql,new RegExp(cte+'(?:\\(| AS MATERIALIZED)'));
  assert.match(sql,/'contributingCandidateIds'/);assert.match(sql,/'IMMUTABLE_MERGE_DECLARED_SET'/);
  assert.match(sql,/n\.admission_state='UNKNOWN'/);assert.match(sql,/'resolver_version','TA003_S3C_V2'/);
});
