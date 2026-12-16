import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {REGISTERED_TA003_RM0_CAPACITY} from './helpers/m17-canonical-migration-chain';
import {capacityUnion,capacityLimitedUnion,capacitySources} from './helpers/ta003-rm0-capacity-metric';
const dir=new URL('../../../supabase/migrations/',import.meta.url);
const sql=readFileSync(new URL(REGISTERED_TA003_RM0_CAPACITY.name,dir),'utf8').replaceAll('\r\n','\n');
const definitions=(s:string)=>[...s.matchAll(/CREATE (?:OR REPLACE )?FUNCTION gov_repo\.(hub_read_tenant_(?:support|fields|m16)_v1)\([\s\S]*?AS \$support\$[\s\S]*?\$support\$;/g)];
const frozen=new Map(['20261207190000_ta003_s3c_admission_paths_v2.sql','20261209023402_ta003_s3e_m16_passport_v1.sql'].flatMap(f=>definitions(readFileSync(new URL(f,dir),'utf8').replaceAll('\r\n','\n'))).map(m=>[m[1],m[0]]));
test('RM-0: exact successor receipt, only three replacements and no source/ACL/schema mutation',()=>{
 assert.equal(createHash('sha256').update(sql).digest('hex'),REGISTERED_TA003_RM0_CAPACITY.sha256_lf);
 assert.equal(definitions(sql).length,3);
 const code=sql.replace(/--[^\n]*/g,'');
 assert.doesNotMatch(code,/\b(?:CREATE TABLE|CREATE INDEX|CREATE FUNCTION|ALTER TABLE|GRANT|REVOKE|INSERT INTO|UPDATE gov_repo|DELETE FROM)\b/i);
 assert.equal(capacitySources.length,54);assert.equal(new Set(capacitySources.map(s=>s.table)).size,54);
 assert.doesNotMatch(capacityUnion,/\b(?:WITH|JOIN|EXISTS)\b|_v1\(|cutoff|effective_at/i);
 assert.ok(capacitySources.every(s=>/^[a-z_][a-z_0-9]*$/.test(s.table)));
 assert.equal(capacityUnion,capacitySources.map(s=>`SELECT 1 FROM gov_repo.${s.table} WHERE organisation_id=p_verified_organisation_id`).join('\n UNION ALL\n '));
});
test('RM-0: heavy statements byte-identical; guard after auth, before acquisition; original revalidation shared',()=>{
 for(const m of definitions(sql)){
  const current=m[0],prior=frozen.get(m[1])!;
  const mark=' -- One plain SELECT:',end='\n BEGIN\n  PERFORM 1 FROM gov_repo.l14_session_basis_v1';
  const heavy=prior.slice(prior.indexOf(mark),prior.lastIndexOf(end));
  assert.ok(heavy.length>10000&&current.includes(heavy),m[1]+' exact heavy SQL bytes');
  assert.equal(current.slice(0,current.indexOf('AS $support$')),prior.replace(/^CREATE (?:OR REPLACE )?FUNCTION/,'CREATE OR REPLACE FUNCTION').split('AS $support$')[0]);
  const count=current.indexOf('SELECT count(*) INTO v_source_units');
  assert.ok(current.indexOf('v_authorized := true;')<count&&count<current.indexOf(mark));
  assert.ok(current.includes(capacityLimitedUnion));
  assert.doesNotMatch(current.slice(count,current.indexOf('IF v_source_units>v_capacity_budget')),/cutoff|effective_at|\b(?:JOIN|EXISTS|WITH)\b/i,'guard must count all organisation rows without temporal or parent admission');
  assert.equal((current.slice(count,current.indexOf(mark)).match(/LIMIT v_capacity_budget\+1/g)??[]).length,55,'54 source limits and one global stop');
  assert.equal((current.match(/PERFORM 1 FROM gov_repo.l14_session_basis_v1/g)??[]).length,2);
  assert.ok(current.indexOf('END IF; -- Capacity')<current.lastIndexOf(end));
  assert.match(current,/IF v_source_units>v_capacity_budget THEN\s+v_result := '\{"type":"HUB_TENANT_(?:SUPPORT|FIELDS|M16)_UNKNOWN_V1","snapshot":\{"state":"UNKNOWN","reason_codes":\["CAPACITY_UNVERIFIED"\]\}\}'::jsonb;\s+ELSE/);
 }
});
test('RM-0: accepted budgets and immutable local bounded-matrix receipt match the exact migration',()=>{
 const record=JSON.parse(readFileSync(new URL('../../../docs/codex/evidence/2026-12-16-ta003-rm0-b1-resumed-acceptance.json',import.meta.url),'utf8'));
 assert.equal(record.status,'PASS');assert.equal(record.points.length,18);assert.equal(record.ratios.length,6);
 assert.equal(new Set(record.points.map((p:{reader:string;factor:number;cutoff_label:string})=>`${p.reader}/${p.factor}/${p.cutoff_label}`)).size,18);
 assert.equal(record.source_migration.name,REGISTERED_TA003_RM0_CAPACITY.name);
 assert.equal(record.source_migration.sha256_lf,REGISTERED_TA003_RM0_CAPACITY.sha256_lf);
 for(const m of definitions(sql))assert.ok(m[0].includes(`v_capacity_budget CONSTANT bigint := ${record.budgets[m[1]]};`));
 for(const p of record.points){
  assert.equal(p.samples.length,3);
  const type=p.reader.includes('support')?'SUPPORT':p.reader.includes('fields')?'FIELDS':'M16';
  for(const sample of p.samples)assert.deepEqual(sample.wire,{type:`HUB_TENANT_${type}_UNKNOWN_V1`,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}});
  assert.equal([...p.samples].map((s:{ms:number})=>s.ms).sort((a:number,b:number)=>a-b)[1],p.median_ms);
  assert.ok(p.median_ms<=250);assert.ok(p.units>p.factor*p.budget&&p.units<=p.factor*p.budget+49);
  assert.equal(p.aggregate_plan.limits,55);assert.equal(p.aggregate_plan.rows,p.budget+1);
  assert.ok(['current','historical'].includes(p.cutoff_label));
  if(p.cutoff_label==='historical')assert.equal(p.recorded_cutoff,'2000-01-01T00:00:00.000000Z');
 }
 for(const r of record.ratios){
  assert.equal(r.ratio,r.T20/r.T1);assert.ok(r.ratio<=1.5);
  assert.equal(r.T1,record.points.find((p:{reader:string;factor:number;cutoff_label:string})=>p.reader===r.reader&&p.factor===1&&p.cutoff_label===r.cutoff).median_ms);
  assert.equal(r.T20,record.points.find((p:{reader:string;factor:number;cutoff_label:string})=>p.reader===r.reader&&p.factor===20&&p.cutoff_label===r.cutoff).median_ms);
 }
 const oldBytes=readFileSync(new URL('../../../docs/codex/evidence/2026-12-15-ta003-rm0-b1-bounded-matrix.json',import.meta.url));
 assert.equal(record.resumed_from.sha256,createHash('sha256').update(oldBytes).digest('hex'));
 assert.deepEqual(record.points.slice(0,14),JSON.parse(oldBytes.toString()).points,'accepted samples preserved without retiming');
 const carryBytes=readFileSync(new URL('../../../docs/codex/evidence/2026-12-16-ta003-rm0-b1-harness-cutoff.json',import.meta.url));
 const carry=JSON.parse(carryBytes.toString());
 assert.equal(record.continued_from.sha256,createHash('sha256').update(carryBytes).digest('hex'));
 assert.deepEqual(record.points.slice(14,16),carry.points.slice(14,16));
 assert.deepEqual(record.large_source,carry.large_source);
 const calibration=JSON.parse(readFileSync(new URL('../../../docs/codex/evidence/2026-12-15-ta003-rm0-b1-budget.json',import.meta.url),'utf8'));
 for(const b of calibration.budgets){assert.equal(b.budget,Math.floor(b.metric*0.8));assert.equal(record.budgets[b.reader],b.budget);assert.ok(b.median_ms<=2000);}
 assert.equal(record.large_source.status,'PASS');assert.equal(record.large_source.cases.length,2);
 assert.equal(record.large_source.planner_settings.enable_seqscan,'on');
 const nodes=(p:any):any[]=>[p,...(p.Plans??[]).flatMap(nodes)];
 for(const c of record.large_source.cases){
  assert.ok(c.total>=200000&&c.other>c.total/2);assert.ok(c.label==='few'?c.target<2020:c.target>2647);
  assert.equal(c.plans.length,2);assert.equal(c.guard.length,2);
  for(const p of c.plans){
   const all=nodes(p.explain.Plan),indexes=all.filter(n=>['Index Scan','Index Only Scan'].includes(n['Node Type']));
   assert.ok(indexes.length&&!all.some(n=>n['Node Type']==='Seq Scan'));
   assert.ok(indexes.every(n=>record.large_source.indexes.includes(n['Index Name'])&&String(n['Index Cond']).includes('organisation_id')));
  }
  for(const g of c.guard){assert.equal(g.samples.length,3);assert.equal(g.median_ms,g.samples.map((s:{ms:number})=>s.ms).sort((a:number,b:number)=>a-b)[1]);assert.ok(g.median_ms<=250);}
 }
});
