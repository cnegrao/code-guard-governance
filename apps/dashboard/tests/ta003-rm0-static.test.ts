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
 assert.equal(capacitySources.length,54);assert.doesNotMatch(capacityUnion,/\bWITH\b|_v1\(/i);
 assert.ok(capacitySources.every(s=>s.from.startsWith('gov_repo.')&&s.predicate.includes('p_recorded_cutoff')));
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
  assert.equal((current.slice(count,current.indexOf(mark)).match(/LIMIT v_capacity_budget\+1/g)??[]).length,55,'54 source limits and one global stop');
  assert.equal((current.match(/PERFORM 1 FROM gov_repo.l14_session_basis_v1/g)??[]).length,2);
  assert.ok(current.indexOf('END IF; -- Capacity')<current.lastIndexOf(end));
  assert.match(current,/IF v_source_units>v_capacity_budget THEN\s+v_result := '\{"type":"HUB_TENANT_(?:SUPPORT|FIELDS|M16)_UNKNOWN_V1","snapshot":\{"state":"UNKNOWN","reason_codes":\["CAPACITY_UNVERIFIED"\]\}\}'::jsonb;\s+ELSE/);
 }
});
test('RM-0: accepted budgets and immutable local bounded-matrix receipt match the exact migration',()=>{
 const record=JSON.parse(readFileSync(new URL('../../../docs/codex/evidence/2026-12-15-ta003-rm0-bounded-matrix.json',import.meta.url),'utf8'));
 assert.equal(record.status,'PASS');assert.equal(record.points.length,9);
 assert.equal(record.source_migration.name,REGISTERED_TA003_RM0_CAPACITY.name);
 assert.equal(record.source_migration.sha256_lf,REGISTERED_TA003_RM0_CAPACITY.sha256_lf);
 for(const m of definitions(sql))assert.ok(m[0].includes(`v_capacity_budget CONSTANT bigint := ${record.budgets[m[1]]};`));
 for(const p of record.points){
  assert.equal(p.samples.length,3);
  assert.equal([...p.samples].map((s:{ms:number})=>s.ms).sort((a:number,b:number)=>a-b)[1],p.median_ms);
  assert.ok(p.median_ms<=250);assert.ok(p.units>p.factor*p.budget&&p.units<=p.factor*p.budget+49);
  assert.equal(p.plan.limit_nodes,55);assert.equal(p.plan.global_limit_rows,p.budget+1);
 }
 for(const r of record.ratios){
  assert.equal(r.ratio,r.T20/r.T1);assert.ok(r.ratio<=1.5);
  assert.equal(r.T1,record.points.find((p:{reader:string;factor:number})=>p.reader===r.reader&&p.factor===1).median_ms);
  assert.equal(r.T20,record.points.find((p:{reader:string;factor:number})=>p.reader===r.reader&&p.factor===20).median_ms);
 }
});
