import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import type {L14Cluster} from './m16-l14-fixtures';
import {lit} from './m16-governed-write-fixtures';
import {installRm1aAllocationProbe,assertRm1aAllocationBudget} from './ta003-rm1a-allocation-budget';
export const rm1aMigration='20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql';
const directory=new URL('../../../../supabase/migrations/',import.meta.url);
const merged=readFileSync(new URL('20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql',directory),'utf8');
const start=merged.indexOf('WITH RECURSIVE',merged.indexOf('AS $support$'));
const end=merged.indexOf('), admission_reachable(key)',start);
assert.ok(start>0&&end>start);
const oracle=merged.slice(start,end)+')';
assert.deepEqual([...new Set(oracle.match(/\bp_[a-z_]+/g))].sort(),['p_effective_at','p_recorded_cutoff','p_verified_organisation_id']);

/** Offline verifier only, not a Hub reader. Graph identity is (typed source key)
 * and (parent key, child key); projection-version suffixes are normalized away.
 * Payload metadata, resolver-derived digests and admission belong to RM-1b.
 * The durable relationship node key uses its source PK relationship_id. Only
 * this graph comparison aliases it to the unchanged oracle's relationship_state_id.
 * DEC-TA-003-RM1A-POPULATION: the recording frontier is diagnostic only;
 * it never filters graph population. Use stored edges and source-owned times.
 * Immutable source PK joins
 * hydrate only mapping -> operation/event references, not integrity predicates.
 * NULL own dates retain the current oracle's UNKNOWN population rules; receipts
 * are not silently promoted to missing temporal proof. Historical mutable-source
 * version-selection differences are recorded separately under obligation (e).
 */
export function rm1aGraphSql(org:string,effective:string,recorded:string){
 const o=lit(org)+'::uuid',e=lit(effective)+'::timestamptz',r=lit(recorded)+'::timestamptz';
 const reference=oracle.replaceAll('p_verified_organisation_id',o).replaceAll('p_effective_at',e).replaceAll('p_recorded_cutoff',r);
 return `${reference}, m_frontier AS MATERIALIZED (
  SELECT coalesce(max(ledger_seq),0) hwm FROM (
   SELECT ledger_seq,recorded_at,receipt_basis FROM gov_repo.hub_rm_node WHERE organisation_id=${o}
   UNION ALL SELECT ledger_seq,recorded_at,receipt_basis FROM gov_repo.hub_rm_edge WHERE organisation_id=${o}
  ) receipts WHERE receipt_basis='BACKFILL' OR recorded_at<=${r}
 ),
 m_nodes AS MATERIALIZED (
  SELECT DISTINCT ON (n.source_table,n.source_pk) n.*,
   CASE WHEN n.record_type='RELATIONSHIP' THEN 'RELATIONSHIP:'||rel.relationship_state_id ELSE regexp_replace(node_key,':v[0-9]+$','') END base_key
  FROM gov_repo.hub_rm_node n LEFT JOIN gov_repo.canonical_relationships rel
   ON rel.organisation_id=n.organisation_id AND n.record_type='RELATIONSHIP' AND rel.relationship_id=n.source_pk->>'relationship_id'
  WHERE n.organisation_id=${o} ORDER BY n.source_table,n.source_pk,n.ledger_seq DESC
 ), m_edges AS MATERIALIZED (
  SELECT x.*,p.base_key parent_base,c.base_key child_base FROM gov_repo.hub_rm_edge x
  JOIN m_nodes p ON p.node_key=x.parent_key JOIN m_nodes c ON c.node_key=x.child_key WHERE x.organisation_id=${o}
 ), m_objects AS MATERIALIZED (
  SELECT n.*,d.decided_at decision_effective_at,d.source_recorded_at decision_recorded_at
  FROM m_nodes n LEFT JOIN m_edges x ON x.parent_key=n.node_key AND x.edge_kind='CREATING_DECISION'
  LEFT JOIN m_nodes d ON d.node_key=x.child_key
  WHERE n.record_type='OBJECT' AND n.source_created_at<=${r}
   AND (d.decided_at<=${e} OR d.decided_at IS NULL) AND (d.source_recorded_at<=${r} OR d.source_recorded_at IS NULL)
 ), m_roots AS MATERIALIZED (
  SELECT node_key FROM m_objects UNION
  SELECT node_key FROM m_nodes WHERE record_type='RELATIONSHIP' AND source_created_at<=${r} AND source_recorded_at<=${r}
   AND valid_from<=${e} AND (valid_to IS NULL OR ${e}<valid_to)
 ), m_mappings AS MATERIALIZED (
  SELECT DISTINCT n.node_key FROM m_nodes n
  JOIN gov_repo.canonical_normalized_object_mappings x ON x.organisation_id=${o} AND x.mapping_id=n.source_pk->>'mapping_id'
  JOIN m_objects ob ON ob.base_key='OBJECT:'||x.canonical_object_id
  LEFT JOIN m_edges de ON de.parent_key=n.node_key AND de.edge_kind='CREATING_DECISION'
  LEFT JOIN m_nodes d ON d.node_key=de.child_key
  LEFT JOIN gov_repo.materialization_operations op ON op.organisation_id=x.organisation_id AND op.reconciliation_decision_id=x.created_by_decision_id
  LEFT JOIN m_nodes opn ON opn.source_table='gov_repo.materialization_operations'::regclass AND opn.source_pk=jsonb_build_object('materialization_operation_id',op.materialization_operation_id)
  LEFT JOIN gov_repo.outbox_events ev ON ev.organisation_id=x.organisation_id AND ev.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED'
   AND ev.payload->>'mappingId'=x.mapping_id AND ev.payload->>'materializationOperationId'=op.materialization_operation_id
  LEFT JOIN m_nodes evn ON evn.source_table='gov_repo.outbox_events'::regclass AND evn.source_pk=jsonb_build_object('outbox_event_id',ev.outbox_event_id)
  WHERE n.record_type='MAPPING' AND n.valid_from<=${e} AND ob.decision_effective_at<=${e} AND ob.decision_recorded_at<=${r}
   AND (d.decided_at<=${e} OR d.decided_at IS NULL) AND (d.source_recorded_at<=${r} OR d.source_recorded_at IS NULL)
   AND (opn.source_created_at<=${r} OR opn.source_created_at IS NULL) AND (evn.source_created_at<=${r} OR evn.source_created_at IS NULL)
 ), m_allowed AS MATERIALIZED (
  SELECT n.* FROM m_nodes n LEFT JOIN m_mappings mm ON mm.node_key=n.node_key
  WHERE (n.record_type<>'MAPPING' OR mm.node_key IS NOT NULL) AND (n.record_type<>'PROFILE' OR n.source_created_at<=${r})
 ), m_reachable(node_key) AS (
  SELECT node_key FROM m_roots UNION
  SELECT x.child_key FROM m_reachable v JOIN m_edges x ON x.parent_key=v.node_key JOIN m_allowed child ON child.node_key=x.child_key
 ), m_graph_nodes AS MATERIALIZED (
  SELECT n.base_key AS key,n.record_type FROM m_reachable s JOIN m_nodes n ON n.node_key=s.node_key
 ), m_graph_edges AS MATERIALIZED (
  SELECT DISTINCT x.parent_base parent_key,x.child_base child_key FROM m_edges x
  JOIN m_reachable p ON p.node_key=x.parent_key JOIN m_reachable c ON c.node_key=x.child_key
 ) SELECT jsonb_build_object('hwm',(SELECT hwm FROM m_frontier),
  'oracle_nodes',(SELECT coalesce(jsonb_agg(jsonb_build_array(key,record_type) ORDER BY key COLLATE "C"),'[]') FROM nodes),
  'model_nodes',(SELECT coalesce(jsonb_agg(jsonb_build_array(key,record_type) ORDER BY key COLLATE "C"),'[]') FROM m_graph_nodes),
  'oracle_edges',(SELECT coalesce(jsonb_agg(jsonb_build_array(parent_key,child_key) ORDER BY parent_key COLLATE "C",child_key COLLATE "C"),'[]') FROM admission_edges),
  'model_edges',(SELECT coalesce(jsonb_agg(jsonb_build_array(parent_key,child_key) ORDER BY parent_key COLLATE "C",child_key COLLATE "C"),'[]') FROM m_graph_edges))`;
}
export async function rm1aDifferential(c:L14Cluster){
 await c.owner(readFileSync(new URL(rm1aMigration,directory),'utf8'));
 await installRm1aAllocationProbe(c);
 let fixture='S3C setup';
 const tagged=(query:string)=>`set application_name=${lit(fixture.slice(0,63))};${query}`;
 const receipt=new URL('../../../../.artifacts/agent/rm1a-differential.json',import.meta.url);
 const evidence:any={status:'RUNNING',comparisons:[],differences:[]};
 const save=()=>{mkdirSync(new URL('../../../../.artifacts/agent/',import.meta.url),{recursive:true});writeFileSync(receipt,JSON.stringify(evidence,null,2)+'\n');};
 async function compare(org:string,effective:string,recorded:string,label:string){
  const value=JSON.parse(await c.owner('SET timezone=\'UTC\';'+rm1aGraphSql(org,effective,recorded)));
  const different=JSON.stringify(value.oracle_nodes)!==JSON.stringify(value.model_nodes)||JSON.stringify(value.oracle_edges)!==JSON.stringify(value.model_edges);
  evidence.comparisons.push({organisation:org,effective_at:effective,recorded_cutoff:recorded,label,nodes:value.oracle_nodes.length,edges:value.oracle_edges.length});
  if(different){evidence.status='STOP_GRAPH_DIFFERENTIAL';evidence.differences.push({organisation:org,effective_at:effective,recorded_cutoff:recorded,label,...value});save();}
  assert.deepEqual(value.model_nodes,value.oracle_nodes,'RM-1a bitemporal graph nodes: '+label);
  assert.deepEqual(value.model_edges,value.oracle_edges,'RM-1a bitemporal graph edges: '+label);
  evidence.status='PASS';save();return value;
 }
 const sourceMutation=/\b(?:insert\s+into|update|delete\s+from)\s+gov_repo\.(?:acquisition_runs|discovery_candidates|discovery_evidence|source_assertions|source_assertion_evidence|canonical_objects|canonical_relationships|canonical_normalized_object_mappings|materialization_operations|outbox_events|reconciliation_decision\w*|reconciliation_invocations|authorization_decisions|review_subjects|agent_version_technical_profile\w*)\b/i;
 async function afterWrite(query:string,label:string){
  const ids=[...new Set([...query.matchAll(/'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'/gi)].map(m=>m[1]!.toLowerCase()))];
  const orgs=JSON.parse(await c.owner(`select coalesce(jsonb_agg(organisation_id),'[]') from gov_repo.hub_rm_ledger_head ${ids.length?'where organisation_id in ('+ids.map(x=>lit(x)+'::uuid').join(',')+')':''}`));
  const now=await c.owner('select clock_timestamp()::text');
  for(const org of orgs)await compare(org,now,now,label);
 }
 async function afterRead(query:string,wire:string){
  let parsed:any;try{parsed=JSON.parse(wire);}catch{return;}
  if(parsed.type!=='HUB_TENANT_SUPPORT_WIRE_V1')return;
  const arg=(name:string)=>query.match(new RegExp(name+"\\s*=>\\s*'((?:[^']|'')*)'",'i'))?.[1]?.replaceAll("''","'");
  const org=arg('p_verified_organisation_id'),effective=arg('p_effective_at'),recorded=arg('p_recorded_cutoff');
  if(org&&effective&&recorded)await compare(org,effective,recorded,'existing_S3C_read_pair');
 }
 const wrapSession=(role:Parameters<typeof c.session>[0])=>{
  const s=c.session(role);let pending='';
  return {...s,run:async(query:string,timeout?:number)=>{
   if(sourceMutation.test(query))pending+='\n'+query;
   const out=await s.run(tagged(query),timeout);
   if(/\brollback\b/i.test(query))pending='';
   else if(/\bcommit\b/i.test(query)&&!out.err&&pending){const saved=pending;pending='';await afterWrite(saved,'existing_S3C_session_commit');}
   return out;
  }};
 };
 const wrapped:L14Cluster={...c,session:wrapSession,
  owner:async query=>{const v=await c.owner(tagged(query));if(sourceMutation.test(query))await afterWrite(query,'existing_S3C_source_write');return v;},
  svc:async query=>{const v=await c.svc(tagged(query));if(sourceMutation.test(query))await afterWrite(query,'existing_S3C_service_source_write');else await afterRead(query,v);return v;},
  sql:async(query,role)=>{const v=await c.sql(tagged(query),role);if(sourceMutation.test(query))await afterWrite(query,'existing_S3C_source_login_write');return v;},
 };
 return {wrapped,compare,evidence,setFixture:(name:string)=>{fixture=name;},assertBudget:()=>assertRm1aAllocationBudget(c,'rm1a-s3c-allocation-budget.json')};
}
