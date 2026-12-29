import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {test} from 'node:test';
import {l14Cluster,lastLine} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {rm1aMigration,rm1aGraphSql} from '../helpers/ta003-rm1a-differential';
import {installRm1bDependency,rm1bDependencyDifferential} from '../helpers/ta003-rm1b-dependency-fixtures';
import {lit,named} from '../helpers/m16-governed-write-fixtures';
const dir=new URL('../../../../supabase/migrations/',import.meta.url);

test('RM-1b-dep preserves HWM105 population: ledger frontier never excludes timeless S3C junctions',{timeout:300_000},async t=>{
 const c=await l14Cluster(m=>t.diagnostic(m),{horizon:'M17S7B'});t.after(()=>c.stop());
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=rm1aMigration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
 const parent=completeObjectFixture(org,'rm1a-frontier-parent','AGENT'),v=completeObjectFixture(org,'rm1a-frontier-version','AGENT_VERSION',parent.objectId);
 const proposal='rm1a-frontier-proposal';
 await c.owner(`begin;${parent.sql}${v.sql}
  insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
  values('${org}','${proposal}',${lit(v.candidate)},'sha256','1',repeat('b',64),'1.0');
  insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
  values('${org}',${lit(v.objectId)},'${proposal}','sha256','1',repeat('b',64));
  insert into gov_repo.agent_version_technical_profile_materializations values('rm1a-frontier-application','${org}',${lit(v.objectId)},'${proposal}','APPLIED',now(),now());commit;`);
 await c.owner('select pg_sleep(0.15)');
 const cut=await c.owner(`select (clock_timestamp()-interval '110 milliseconds')::text`);
 const graph=()=>c.owner("SET timezone='UTC';"+rm1aGraphSql(org,cut,cut)).then(JSON.parse);
 const wire=()=>c.svc(`select gov_repo.hub_read_tenant_support_v1(${named({...c.principal(actor),p_effective_at:lit(cut),p_recorded_cutoff:lit(cut),p_page_size:'100',p_acquisition_id:lit('f7777777-7777-4777-8777-777777777777')})})`).then(s=>JSON.parse(lastLine(s)));
 const before=await graph(),wireBefore=await wire();
 assert.deepEqual(before.model_nodes,before.oracle_nodes);assert.deepEqual(before.model_edges,before.oracle_edges);
 assert.equal(wireBefore.type,'HUB_TENANT_SUPPORT_WIRE_V1');
 // Exact existing S3C temporal case: service_role appends source support rows
 // with no own time columns after the fixed cutoff; no source UPDATE is used.
 await c.svc(`insert into gov_repo.agent_version_technical_profile_proposal_field_assertions values('${org}','${proposal}','behaviorFingerprint',${lit(v.assertion)});
 insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${org}','${proposal}','behaviorFingerprint',${lit(v.evidence)});`);
 const after=await graph(),wireAfter=await wire();
 assert.equal(wireAfter.type,'HUB_TENANT_SUPPORT_WIRE_V1');
 const minus=(a:unknown[],b:unknown[])=>a.filter(x=>!new Set(b.map(y=>JSON.stringify(y))).has(JSON.stringify(x)));
 const missingNodes=minus(after.oracle_nodes,after.model_nodes),missingEdges=minus(after.oracle_edges,after.model_edges);
 const extraNodes=minus(after.model_nodes,after.oracle_nodes),extraEdges=minus(after.model_edges,after.oracle_edges);
 const lateMembers=wireAfter.pages.flatMap((p:any)=>p.members.map((r:any)=>JSON.parse(r.payload))).filter((m:any)=>m.record_type==='JUNCTION'&&m.metadata.owner_id===proposal);
 const receipts=JSON.parse(await c.owner(`select jsonb_agg(jsonb_build_object('node_key',node_key,'ledger_seq',ledger_seq,'recorded_at',recorded_at,'receipt_basis',receipt_basis,'source_recorded_at',source_recorded_at,'valid_from',valid_from,'source_pk',source_pk)) from gov_repo.hub_rm_node where organisation_id='${org}' and source_pk->>'proposal_id'='${proposal}' and record_type='JUNCTION'`));
 const outcome={status:missingNodes.length||missingEdges.length||extraNodes.length||extraEdges.length?'STOP_GRAPH_DIFFERENTIAL':'PASS',organisation:org,effective_at:cut,recorded_cutoff:cut,before,after,differences:{missingNodes,missingEdges,extraNodes,extraEdges},late_rpc_members:lateMembers,late_projection_receipts:receipts,source_updates:0};
 const path=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(path,{recursive:true});writeFileSync(new URL('rm1b-dependency-recording-frontier-baseline.json',path),JSON.stringify(outcome,null,2)+'\n');
 t.diagnostic(JSON.stringify({status:outcome.status,hwm:after.hwm,missing_nodes:missingNodes,missing_edges:missingEdges}));
 assert.equal(after.hwm,105);
 assert.equal(after.model_nodes.length,31);assert.equal(after.model_edges.length,39);
 assert.equal(receipts.length,2);
 for(const receipt of receipts){assert.ok(receipt.ledger_seq>after.hwm);assert.equal(receipt.receipt_basis,'LIVE');assert.equal(receipt.source_recorded_at,null);assert.equal(receipt.valid_from,null);}
 assert.equal(lateMembers.length,2);
 for(const member of lateMembers)assert.equal(member.temporal.state,'UNKNOWN');
 assert.deepEqual(after.model_nodes,after.oracle_nodes,'criterion (a): preserve source-owned temporal population independently of hwm');
 assert.deepEqual(after.model_edges,after.oracle_edges,'criterion (a): exact admission-edge population at the same temporal pair');
 await installRm1bDependency(c);
 const d=await rm1bDependencyDifferential(c,'rm1b-dependency-recording-frontier.json',false);
 for(const subject of [parent.objectId,v.objectId])await d.compare(org,cut,cut,'OBJECT:'+subject,'HWM105_31nodes_39edges');
});
