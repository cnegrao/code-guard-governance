import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import type {L14Cluster} from './m16-l14-fixtures';
import {lit} from './m16-governed-write-fixtures';
import {rm1aGraphSql,rm1aMigration} from './ta003-rm1a-differential';
export const rm1bDependencyMigration='20261230010000_ta003_rm1b_dependency_projection_v1.sql';
const directory=new URL('../../../../supabase/migrations/',import.meta.url);
export async function replayRm1a(c:L14Cluster){
 for(const n of readdirSync(directory).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=rm1aMigration).sort())await c.owner(readFileSync(new URL(n,directory),'utf8'));
}
export const installRm1bDependency=(c:L14Cluster)=>c.owner(readFileSync(new URL(rm1bDependencyMigration,directory),'utf8'));

/** Independent reference uses original S3C nodes/admission/dependencies. Model
 * population uses the unchanged independent RM-1a temporal diagnostic. Physical
 * scope is seeded BEFORE times; only then are current wire-member nodes selected
 * and the effective local closure computed. Auxiliary hydration nodes and old
 * versions are counted separately, never passed off as extra wire members.
 * This offline whole-fixture verifier is not proposed production-reader SQL.
 */
export function dependencyClosureSql(org:string,effective:string,recorded:string,subject:string,referencePrefix?:string){
 const existing=rm1aGraphSql(org,effective,recorded),end=existing.indexOf(" SELECT jsonb_build_object('hwm'");assert.ok(end>0);
 let prefix=existing.slice(0,end);const o=lit(org)+'::uuid',key=lit(subject);
 if(referencePrefix){
  assert.match(referencePrefix,/^pg_temp\.r_$/);
  const cut=prefix.indexOf('m_frontier AS MATERIALIZED');assert.ok(cut>0);
  let reference=prefix.slice(0,cut);
  const sourceNames=[...readFileSync(new URL(rm1aMigration,directory),'utf8').matchAll(/WHEN 'gov_repo\.(\w+)'::regclass THEN RETURN '\{"pk"/g)].map(m=>m[1]!);
  for(const table of sourceNames)reference=reference.replace(new RegExp('\\bgov_repo\\.'+table+'\\b','g'),referencePrefix+table);
  prefix=reference+prefix.slice(cut);
  // The 4k verifier must not populate RM-1a's entire diagnostic model graph.
  // Restrict that independent population calculation to physical raw_scope
  // first; the oracle fixture above is still selected independently. A missing
  // required model node therefore remains absent and fails set equality.
  const sourceJoin='FROM gov_repo.hub_rm_node n LEFT JOIN gov_repo.canonical_relationships rel';
  assert.ok(prefix.includes(sourceJoin));
  prefix=prefix.replace(sourceJoin,'FROM gov_repo.hub_rm_node n JOIN raw_scope physical ON physical.node_key=n.node_key LEFT JOIN gov_repo.canonical_relationships rel');
  prefix=prefix.replace('regexp_replace(node_key,','regexp_replace(n.node_key,');
 }
 return `${prefix}, oracle_arcs(a,b) AS (
  SELECT parent_key,child_key FROM admission_edges UNION SELECT child_key,parent_key FROM admission_edges
  UNION SELECT n.key,d.key FROM nodes n CROSS JOIN LATERAL unnest(n.dependencies) d(key)
 ), oracle_scope(key) AS (
  SELECT key FROM nodes WHERE key=${key} UNION SELECT a.b FROM oracle_scope s JOIN oracle_arcs a ON a.a=s.key
 ), raw_scope(node_key) AS (
  SELECT sm.node_key FROM gov_repo.hub_rm_subject_member sm WHERE sm.organisation_id=${o} AND sm.subject_key=
   CASE WHEN left(${key},13)='RELATIONSHIP:' THEN (SELECT 'RELATIONSHIP:'||relationship_id FROM gov_repo.canonical_relationships WHERE organisation_id=${o} AND relationship_state_id=substr(${key},14)) ELSE ${key} END
  UNION
  SELECT CASE WHEN route.kind=0 THEN e.parent_key ELSE d.required_key END
   FROM raw_scope s CROSS JOIN (VALUES(0),(1)) route(kind)
   LEFT JOIN gov_repo.hub_rm_edge e ON route.kind=0 AND e.organisation_id=${o} AND e.child_key=s.node_key
   LEFT JOIN gov_repo.hub_rm_dependency d ON route.kind=1 AND d.organisation_id=${o} AND d.dependent_key=s.node_key
   WHERE e.parent_key IS NOT NULL OR d.required_key IS NOT NULL
 ), scoped_members AS MATERIALIZED (
  SELECT n.node_key,n.base_key FROM raw_scope s JOIN m_nodes n ON n.node_key=s.node_key
  JOIN m_graph_nodes population ON population.key=n.base_key
 ), local_arcs(a,b) AS (
  SELECT c.base_key,p.base_key FROM gov_repo.hub_rm_edge e JOIN scoped_members p ON p.node_key=e.parent_key JOIN scoped_members c ON c.node_key=e.child_key WHERE e.organisation_id=${o}
  UNION
  SELECT p.base_key,c.base_key FROM gov_repo.hub_rm_dependency d JOIN scoped_members p ON p.node_key=d.dependent_key JOIN scoped_members c ON c.node_key=d.required_key WHERE d.organisation_id=${o}
 ), model_scope(key) AS (
  SELECT base_key FROM scoped_members WHERE base_key=${key}
  UNION SELECT a.b FROM model_scope s JOIN local_arcs a ON a.a=s.key
 ) SELECT jsonb_build_object('subject',${key},'raw_nodes',(SELECT count(*) FROM raw_scope),
  'oracle',(SELECT coalesce(jsonb_agg(n.key ORDER BY n.key COLLATE "C"),'[]') FROM oracle_scope s JOIN nodes n ON n.key=s.key),
  'model',(SELECT coalesce(jsonb_agg(key ORDER BY key COLLATE "C"),'[]') FROM model_scope))`;
}
export async function rm1bDependencyDifferential(c:L14Cluster,receipt='rm1b-dependency-completeness.json',install=true){
 if(install)await installRm1bDependency(c);
 const data:any={status:'RUNNING',comparisons:[]};const out=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(out,{recursive:true});
 const save=()=>writeFileSync(new URL(receipt,out),JSON.stringify(data,null,2)+'\n');save();
 async function compare(org:string,effective:string,recorded:string,subject:string,label:string){
  const value=JSON.parse(await c.owner("set timezone='UTC';"+dependencyClosureSql(org,effective,recorded,subject)));
  data.comparisons.push({org,effective_at:effective,recorded_cutoff:recorded,subject,label,raw_nodes:value.raw_nodes,oracle_members:value.oracle.length,model_members:value.model.length});
  if(JSON.stringify(value.model)!==JSON.stringify(value.oracle)){data.status='STOP_CLOSURE_DIFFERENCE';data.difference=value;save();}
  assert.deepEqual(value.model,value.oracle,'complete closure equality: '+label+' / '+subject);data.status='PASS';save();return value;
 }
 const wrapped:L14Cluster={...c,svc:async query=>{
  const actual=await c.svc(query);
  if(/^\s*select gov_repo\.hub_read_tenant_support_v1\(/i.test(query)){
   const arg=(name:string)=>query.match(new RegExp(name+"\\s*=>\\s*'((?:[^']|'')*)'",'i'))?.[1]?.replaceAll("''","'");
   const org=arg('p_verified_organisation_id'),e=arg('p_effective_at'),r=arg('p_recorded_cutoff');
   if(org&&e&&r){
    const subjects=JSON.parse(await c.owner(`select coalesce(jsonb_agg(key order by key collate "C"),'[]') from (
     select 'OBJECT:'||canonical_object_id key from gov_repo.canonical_objects where organisation_id=${lit(org)}
     union select 'RELATIONSHIP:'||relationship_state_id from gov_repo.canonical_relationships where organisation_id=${lit(org)}) subjects`));
    for(const subject of subjects)await compare(org,e,r,subject,'all_S3C_fixture_subjects');
   }
  }
  return actual;
 }};
 return {wrapped,compare,evidence:data};
}
