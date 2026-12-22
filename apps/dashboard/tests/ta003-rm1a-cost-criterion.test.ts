import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rm1aCostCriterion} from './helpers/ta003-rm1a-cost-criterion';
test('DEC-COST-CRITERION admits either discovery ceiling, including both exact boundaries',()=>{
 assert.equal(rm1aCostCriterion('discovery_4',1000,1250).passed,true);
 assert.equal(rm1aCostCriterion('discovery_4',1000,1251).passed,false);
 assert.equal(rm1aCostCriterion('discovery_52',10000,11000).passed,true);
 assert.equal(rm1aCostCriterion('discovery_52',10000,11001).passed,false);
});
test('human criterion remains absolute +50ms without discovery exception',()=>{
 assert.equal(rm1aCostCriterion('human_decision',20,70).passed,true);
 assert.equal(rm1aCostCriterion('human_decision',20,70.001).passed,false);
});
test('the 18 preserved samples pass the new criterion without a new measurement',()=>{
 const text=readFileSync(new URL('../../../docs/codex/evidence/2026-12-22-ta003-rm1a-allocator-cost.json',import.meta.url),'utf8').replaceAll('\r\n','\n');
 assert.equal(createHash('sha256').update(text).digest('hex'),'4b8b5d94a9cbc2f882cc600aefbd64171d3839fc887d3a46d5b1e12f69b0db99');
 const receipt=JSON.parse(text);assert.equal(receipt.samples.length,18);assert.equal(receipt.status,'STOP_COST_CRITERION','historical receipt must stay intact');
 for(const profile of ['discovery_4','discovery_52','human_decision']){
  const median=(version:string)=>receipt.samples.filter((x:any)=>x.profile===profile&&x.version===version).map((x:any)=>x.ms).sort((a:number,b:number)=>a-b)[1];
  assert.equal(receipt.samples.filter((x:any)=>x.profile===profile).length,6);
  assert.equal(rm1aCostCriterion(profile,median('baseline'),median('current')).passed,true);
 }
});
