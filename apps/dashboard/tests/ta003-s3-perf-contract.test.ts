import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {test} from 'node:test';
import {REGISTERED_TA003_S3_PERF} from './helpers/m17-canonical-migration-chain';
const dir=new URL('../../../supabase/migrations/',import.meta.url);
const read=(name:string)=>readFileSync(new URL(name,dir),'utf8').replaceAll('\r\n','\n');
const sql=read(REGISTERED_TA003_S3_PERF.name);

// Inspect every SELECT-containing parenthesis. Mask SQL literals/comments but
// preserve positions; reject qualified references outside that SELECT's local
// FROM/JOIN aliases whenever it reads an admission_* CTE. Nested scopes are
// checked independently too. This catches ARRAY, EXISTS and scalar subqueries.
function noCorrelatedAdmission(source:string){
 const clean=source.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g,m=>' '.repeat(m.length))
  .replace(/'(?:''|[^'])*'/g,m=>' '.repeat(m.length));
 const stack:number[]=[];
 for(let i=0;i<clean.length;i++){
  if(clean[i]==='(')stack.push(i);
  if(clean[i]!==')')continue;
  const begin=stack.pop();if(begin===undefined)continue;
  const query=clean.slice(begin+1,i);
  if(!/^\s*SELECT\b/i.test(query)||! /\b(?:FROM|JOIN)\s+admission_\w+/i.test(query))continue;
  const locals=new Set([...query.matchAll(/\b(?:FROM|JOIN)\s+(\w+)(?:\s+(?:AS\s+)?(?!WHERE\b|ON\b|USING\b|GROUP\b|ORDER\b|LEFT\b|JOIN\b|RIGHT\b|UNION\b)(\w+))?/gi)].map(m=>(m[2]??m[1])!.toLowerCase()));
  for(const m of query.matchAll(/\b(\w+)\s*\./g))assert.ok(locals.has(m[1]!.toLowerCase()),'correlated admission CTE reference: '+m[0]);
 }
}

test('S3-PERF: canonical CTE bytes, UNION frontiers, one ordered parent aggregation, equality joins and unchanged security envelopes',()=>{
 const kernels=[...sql.matchAll(/  \), admission_vertices AS MATERIALIZED \([\s\S]*?-- TA003_S3_PERF_CANONICAL_END\n/g)].map(m=>m[0]);
 assert.equal(kernels.length,3);assert.equal(new Set(kernels).size,1);
 assert.equal((kernels[0]!.match(/UNION SELECT/g)??[]).length,2);
 assert.doesNotMatch(kernels[0]!,/UNION ALL|\bEXISTS\b|ARRAY\s*\(\s*SELECT/i);
 assert.match(kernels[0]!,/array_agg\(parent_key ORDER BY parent_key COLLATE "C"\)[\s\S]*GROUP BY child_key/);
 assert.match(kernels[0]!,/LEFT JOIN admission_reachable r ON r.key=n.key/);
 assert.match(kernels[0]!,/LEFT JOIN admission_unknown u ON u.key=n.key/);
 const code=sql.replace(/--[^\n]*/g,'');
 assert.equal((code.match(/CREATE OR REPLACE FUNCTION/g)??[]).length,3);
 assert.equal((code.match(/PERFORM 1 FROM gov_repo.l14_session_basis_v1/g)??[]).length,6);
 assert.equal((code.match(/INTO v_result FROM proof/g)??[]).length,3);
 assert.equal((code.match(/GRANT EXECUTE/g)??[]).length,3);
 assert.doesNotMatch(code,/CREATE (?:TABLE|INDEX|POLICY|ROLE|TYPE)|ALTER TABLE|GRANT (?:SELECT|UPDATE)|TO (?:anon|authenticated)/i);
 for(const name of ['support','fields','m16']){
  assert.match(code,new RegExp(`REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_${name}_v1\\([^;]+FROM PUBLIC,anon,authenticated,service_role;`));
  assert.match(code,new RegExp(`GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_${name}_v1\\([^;]+TO service_role;`));
 }
 assert.equal((code.match(/SET search_path=pg_catalog,pg_temp SET timezone='UTC' SET datestyle='ISO, YMD' SET lock_timeout='5s'/g)??[]).length,3);
 assert.equal((code.match(/VOLATILE SECURITY DEFINER/g)??[]).length,3);
 assert.doesNotMatch(code,/c.record_id IN \(d.metadata/);
});

test('S3-PERF: every new TA-003 migration rejects correlated admission subselects; original regressions and alias variants are detected',()=>{
 for(const f of readdirSync(dir).filter(n=>n>='20261212013732'&&/_ta003_/i.test(n)&&n.endsWith('.sql')))noCorrelatedAdmission(read(f));
 for(const source of [
  'ARRAY(SELECT e.parent_key FROM admission_edges e WHERE e.child_key=n.key ORDER BY e.parent_key)',
  'NOT EXISTS(SELECT 1 FROM admission_reachable r WHERE r.key=n.key)',
  'EXISTS(SELECT 1 FROM admission_unknown AS something WHERE something.key = outer_node.key)',
  '( SELECT u.key FROM admission_unknown u WHERE u.key=outside.key )',
 ])assert.throws(()=>noCorrelatedAdmission(source),/correlated admission/);
});
