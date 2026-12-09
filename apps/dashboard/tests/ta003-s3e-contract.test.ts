import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readTenantM16 } from '../../../packages/assurance-hub-contracts/src/tenant-m16';
import { REGISTERED_TA003_S3E_M16 } from './helpers/m17-canonical-migration-chain';
const sql=readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_S3E_M16.name,import.meta.url),'utf8').replace(/--[^\n]*/g,'');
test('S3E: only additive Hub functions, exact EXECUTE ACL, two revalidations each, no M16 alteration or nested volatile RPC',()=>{
  assert.equal((sql.match(/CREATE FUNCTION /g)??[]).length,1);
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION /g)??[]).length,1);
  assert.equal((sql.match(/GRANT EXECUTE /g)??[]).length,2);
  assert.doesNotMatch(sql,/ALTER TABLE|CREATE (?:TABLE|ROLE|TYPE|POLICY)|GRANT (?:SELECT|UPDATE)|(?:CREATE|ALTER|DROP) (?:OR REPLACE )?FUNCTION gov_repo\.l14_|gov_repo\.l14_read_(?:passport|fact_conflict|policy_descriptors)/i);
  for(const fn of ['hub_read_tenant_fields_v1','hub_read_tenant_m16_v1']){
    assert.match(sql,new RegExp(`REVOKE ALL ON FUNCTION gov_repo\\.${fn}\\([^;]+FROM PUBLIC,anon,authenticated,service_role;`));
    assert.match(sql,new RegExp(`GRANT EXECUTE ON FUNCTION gov_repo\\.${fn}\\([^;]+TO service_role;`));
  }
  assert.equal((sql.match(/PERFORM 1 FROM gov_repo\.l14_session_basis_v1/g)??[]).length,4);
  assert.equal((sql.match(/INTO v_result FROM proof/g)??[]).length,2);
  for(const p of ['tech','exec']){
    assert.equal((sql.match(new RegExp(`${p}_chain\\(canonical_object_id,field_key,state_id\\)`,'g'))??[]).length,2);
    assert.equal((sql.match(new RegExp(`FROM ${p}_states WHERE previous_state_id IS NULL`,'g'))??[]).length,2);
    assert.equal((sql.match(new RegExp(`FROM ${p}_state_counts s LEFT JOIN ${p}_chain_counts c USING\\(canonical_object_id,field_key\\)`,'g'))??[]).length,2);
  }
  assert.doesNotMatch(sql,/\bpath\|\||\bANY\(c\.path\)|chain\(origin/);
  assert.equal((sql.match(/WHERE c.reached IS DISTINCT FROM s.total/g)??[]).length,4);
  for(const n of ['governance_party_valid_state','domain_valid_state','policy_version_valid_state','control_definition_valid_state','resolve_relationship_state_target'])
    assert.match(sql,new RegExp(`'l14_${n}_v1'`));
  assert.match(sql,/proname=ANY\(v_names\)\)<>15/);
  assert.match(sql,/to_regprocedure\('gov_repo\.frame_identity\(text\[\]\)'\)[\s\S]*p\.provolatile='i'/);
  for(const f of ['responsibility_assignment','business_context_assignment','policy_applicability','control_applicability','control_assessment'])
    assert.match(sql,new RegExp(`gov_repo\\.l14_${f}_valid_state_v1`));
  assert.match(sql,/'AS_OF_CONTRACT_UNAVAILABLE'/);
});
test('S3E: forged transport, partial/augmented denial and parser failures release no rows',async()=>{
  const p={organisationId:'abcdefab-1111-2222-3333-123456abcdef',actorUserId:'fedcbafe-1111-2222-3333-fedcba654321',issuedAtSeconds:1,expiresAtSeconds:2,credentialEpoch:'2026-10-01T00:00:00.123456Z'};
  const r={effective_at:p.credentialEpoch,recorded_cutoff:p.credentialEpoch,page_size:1},denied={type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'};
  for(const transport of [{async rpc(){throw Error('private');}},{async rpc(){return {data:{...denied,count:0},error:null};}},{async rpc(){return {data:{},error:null};}}]){
    const result=await readTenantM16(transport,p,r);assert.equal(result.type,'HUB_TENANT_M16_UNKNOWN_V1');assert.ok(!('members'in result));assert.ok(!('support'in result));
  }
  assert.deepEqual(await readTenantM16({async rpc(){return {data:denied,error:null};}},p,r),denied);
});
test('S3E: all five families retain the entire original M16 query semantics after parameter binding',()=>{
  const upstream=readFileSync(new URL('../../../supabase/migrations/20261012120000_m16_read_projection_closure_v1.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
  const query=(tag:string)=>upstream.split(`AS $${tag}$`)[1]!.split(`$${tag}$;`)[0]!.split('  RETURN QUERY\n')[1]!.split('\nEND;')[0]!.trim().replace(/;$/,'');
  const normalize=(s:string)=>s.replace(/--[^\n]*/g,'').replace(/\s+/g,' ').trim();
  const bind=(s:string)=>s.replaceAll('v_org','p_verified_organisation_id').replaceAll('v_at','p_effective_at').replaceAll('v_cutoff','p_recorded_cutoff');
  let conflict=bind(query('read_conflict'));
  for(const n of ['subject_kind','target_type','target_canonical_kind','target_canonical_object_id','target_relationship_id','target_relationship_state_id','responsibility_role','governance_party_id','semantic_kind','policy_id','control_definition_id','control_applicability_state_id'])conflict=conflict.replaceAll('p_'+n,'k.'+n);
  for(const p of ['policy','control'])conflict=conflict.replaceAll(`v_${p}_key`,`gov_repo.l14_${p}_applicability_target_key_v1(k.target_type,k.target_canonical_kind,k.target_canonical_object_id,k.target_relationship_id,k.target_relationship_state_id)`);
  assert.ok(normalize(sql).includes(normalize(conflict)),'every original fact, live proposal, terminal/defer, typed digest, count and verdict clause must remain literal');
  const passport=bind(query('read_passport')).split('facts AS (')[1]!;
  assert.ok(normalize(sql).includes(normalize(passport)),'every original Passport family, exact resolver, lineage/support join and order clause must remain literal');
});
