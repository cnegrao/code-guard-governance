import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {l14Cluster,lastLine} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {lit,named} from '../helpers/m16-governed-write-fixtures';
import {replayRm1a,installRm1bDependency,rm1bDependencyDifferential} from '../helpers/ta003-rm1b-dependency-fixtures';

test('RM-1b-dep: separate append-only dependencies, backfill/LIVE, complete 29-member parent closure, no admission change',{timeout:600_000},async t=>{
 const c=await l14Cluster(s=>t.diagnostic(s),{horizon:'M17S7B'});t.after(()=>c.stop());await replayRm1a(c);
 const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
 const parent=completeObjectFixture(org,'dep-parent','AGENT'),version=completeObjectFixture(org,'dep-version','AGENT_VERSION',parent.objectId);
 await c.owner(parent.sql+version.sql);
 await c.owner(`begin;insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
 values('${org}','dep-proposal',${lit(version.candidate)},'sha256','1',repeat('b',64),'1.0');
 insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
 values('${org}',${lit(version.objectId)},'dep-proposal','sha256','1',repeat('b',64));
 insert into gov_repo.agent_version_technical_profile_materializations values('dep-materialization','${org}',${lit(version.objectId)},'dep-proposal','APPLIED',now(),now());commit;`);
 const signature='gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)';
 const before=await c.owner(`select pg_get_functiondef('${signature}'::regprocedure)`);
 const oldEdges=await c.owner(`select jsonb_agg(to_jsonb(e) order by parent_key,child_key,edge_kind) from gov_repo.hub_rm_edge e where organisation_id='${org}'`);
 await installRm1bDependency(c);
 assert.equal(await c.owner(`select pg_get_functiondef('${signature}'::regprocedure)`),before);
 assert.equal(await c.owner(`select jsonb_agg(to_jsonb(e) order by parent_key,child_key,edge_kind) from gov_repo.hub_rm_edge e where organisation_id='${org}'`),oldEdges,'dependency backfill cannot change admission edges');
 assert.equal(await c.owner(`select count(*) from gov_repo.hub_rm_dependency where organisation_id='${org}' and receipt_basis<>'BACKFILL'`),'0');
 const d=await rm1bDependencyDifferential(c,'rm1b-dependency-directed.json',false);
 const now=()=>c.owner('select clock_timestamp()::text');let at=await now();
 const proof=await d.compare(org,at,at,'OBJECT:'+version.objectId,'mapping_parent_backfill');assert.equal(proof.oracle.length,29);assert.equal(proof.model.length,29);
 for(const delta of [-1,0,1]){const point=await c.owner(`select (${lit(at)}::timestamptz+${delta}*interval '1 second')::text`);await d.compare(org,point,at,'OBJECT:'+version.objectId,'effective_'+delta);await d.compare(org,at,point,'OBJECT:'+version.objectId,'recorded_'+delta);}
 const live=completeObjectFixture(org,'dep-live','DATA_ASSET');await c.owner(live.sql);at=await now();
 await d.compare(org,at,at,'OBJECT:'+live.objectId,'live_full_closure');
 assert.notEqual(await c.owner(`select count(*) from gov_repo.hub_rm_dependency where organisation_id='${org}' and receipt_basis='LIVE'`),'0');
 const state=()=>c.owner(`select jsonb_build_array((select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'),(select count(*) from gov_repo.hub_rm_node where organisation_id='${org}'),(select count(*) from gov_repo.hub_rm_dependency where organisation_id='${org}'))`);
 const priorState=await state(),rollback=completeObjectFixture(org,'dep-rollback','MCP_SERVER');
 await assert.rejects(c.owner(`begin;${rollback.sql}set constraints gov_repo.hub_rm_project immediate;select 1/0;commit;`),/22012|division by zero/);
 assert.equal(await state(),priorState,'source, drained projections/dependencies and ledger roll back together');
 await c.owner(`update gov_repo.acquisition_runs set status='PARTIAL',completed_at=clock_timestamp() where run_id='run-${version.label}'`);at=await now();
 await d.compare(org,at,at,'OBJECT:'+version.objectId,'current_run_version_rebind');
 await c.owner(`update gov_repo.acquisition_runs set status='SUCCEEDED',completed_at=clock_timestamp() where run_id='run-${version.label}'`);
 await c.owner(`update gov_repo.agent_version_technical_profiles set build_reference='build:unbacked',revision=revision+1,updated_at=clock_timestamp() where organisation_id='${org}'`);at=await now();
 await d.compare(org,at,at,'OBJECT:'+version.objectId,'profile_version_rebind');
 const seed=await c.owner(`select node_key from gov_repo.hub_rm_node where organisation_id='${org}' order by node_key limit 1`);
 for(const sql of [`update gov_repo.hub_rm_dependency set receipt_basis='LIVE' where organisation_id='${org}'`,`delete from gov_repo.hub_rm_dependency where organisation_id='${org}'`,'truncate gov_repo.hub_rm_dependency'])await assert.rejects(c.owner(sql),/HUB_RM_APPEND_ONLY|55000/);
 for(const role of ['anon','authenticated','service_role'] as const){assert.equal(await c.owner(`select has_table_privilege('${role}','gov_repo.hub_rm_dependency','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')`),'f');await assert.rejects(c.sql('select * from gov_repo.hub_rm_dependency',role),/42501|permission denied/);}
 assert.equal(await c.owner("select count(*) from pg_policies where schemaname='gov_repo' and tablename='hub_rm_dependency'"),'0');
 for(const [dependent,required,name]of [['MISSING:v1',seed,'hub_rm_dependency_dependent_fkey'],[seed,'MISSING:v1','hub_rm_dependency_required_fkey']])await assert.rejects(c.owner(`begin;insert into gov_repo.hub_rm_dependency values('${org}',${lit(dependent!)},${lit(required!)},'MAPPING_PARENT_OBJECT',999999,clock_timestamp(),'LIVE');commit;`),new RegExp(name!));
 const other=await c.newOrg(),foreign=completeObjectFixture(other,'dep-foreign','AGENT');await c.owner(foreign.sql);
 const foreignNode=await c.owner(`select node_key from gov_repo.hub_rm_node where organisation_id='${other}' limit 1`);
 await assert.rejects(c.owner(`begin;insert into gov_repo.hub_rm_dependency values('${org}',${lit(seed)},${lit(foreignNode)},'MAPPING_PARENT_OBJECT',999999,clock_timestamp(),'LIVE');commit;`),/hub_rm_dependency_required_fkey/);
 // A dependency-only append cannot affect either the original admission state
 // or population. Compare complete member bytes, not MVCC proof timestamps.
 await c.owner(`update gov_repo.agent_version_technical_profiles set build_reference=null,revision=revision+1,updated_at=clock_timestamp() where organisation_id='${org}'`);
 await c.owner('select pg_sleep(0.12)');at=await c.owner("select (clock_timestamp()-interval '110 milliseconds')::text");
 const call=`select gov_repo.hub_read_tenant_support_v1(${named({...c.principal(actor),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())})})`;
 const a=JSON.parse(lastLine(await c.svc(call)));
 assert.equal(a.type,'HUB_TENANT_SUPPORT_WIRE_V1','separation test must exercise admitted members, not a cheap UNKNOWN');
 await c.owner(`select gov_repo.hub_rm_dependency_link_v1('${org}',${lit(seed)},${lit(seed)},'MAPPING_PARENT_OBJECT','LIVE')`);
 const b=JSON.parse(lastLine(await c.svc(call)));assert.equal(b.type,'HUB_TENANT_SUPPORT_WIRE_V1');
 assert.deepEqual(b.pages,a.pages,'dependency-only self-loop cannot change any admitted_by/admission/member byte');
 assert.deepEqual(JSON.parse(b.proof.payload).components,JSON.parse(a.proof.payload).components);
 const noComments=await c.owner("select count(*) from pg_attribute where attrelid='gov_repo.hub_rm_dependency'::regclass and attnum>0 and not attisdropped and col_description(attrelid,attnum) is null");assert.equal(noComments,'0');
 t.diagnostic(`${d.evidence.comparisons.length} complete node-set comparisons, exact 29=29 backfill case`);
});
