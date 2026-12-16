// Historical first B1 attempt: stopped at a small-source Seq Scan. That plan
// criterion was replaced by the architect. Retained as executable provenance;
// do not rerun. Current accepted completion: ta003-rm0-b1-resume.test.ts/receipts.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {capacitySources,capacityUnion,capacityLimitedUnion} from '../helpers/ta003-rm0-capacity-metric';
import {REGISTERED_TA003_RM0_CAPACITY} from '../helpers/m17-canonical-migration-chain';
import {lit,named} from '../helpers/m16-governed-write-fixtures';

test('RM-0 B1: org-only current/historical 1x5x20x median3 and default indexed large-source plans',{timeout:1_200_000},async t=>{
 const out=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(out,{recursive:true});
 const receipt=new URL('rm0-b1-bounded-matrix.json',out);assert.ok(!existsSync(receipt),'B1 matrix already attempted; do not repeat');
 const calibration=JSON.parse(readFileSync(new URL('../../../../docs/codex/evidence/2026-12-15-ta003-rm0-b1-budget.json',import.meta.url),'utf8'));
 const budgets:Record<string,number>=Object.fromEntries(calibration.budgets.map((b:{reader:string;budget:number})=>[b.reader,b.budget]));
 const record:any={status:'PREPARING',criterion:'median3<=250ms; T20/T1<=1.5 for each reader/cutoff',source_migration:calibration.candidate_migration,budgets,points:[],index_proofs:{},events:[]};
 const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));save();
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s)){record.events.push(s);save();}},{horizon:'M17S7B'});
 const walk=(p:any):any[]=>[p,...(p.Plans??[]).flatMap(walk)];
 try{
  const dir=new URL('../../../../supabase/migrations/',import.meta.url);
  for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=REGISTERED_TA003_RM0_CAPACITY.name).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
  const {ctx,label,assignment}=await setupRm0(c);
  const bind=(q:string,budget:number)=>q.replaceAll('p_verified_organisation_id',lit(ctx.org)).replaceAll('v_capacity_budget',String(budget));
  const jobs=Object.entries(budgets).flatMap(([reader,budget])=>[1,5,20].map(factor=>({reader,budget,factor,size:Math.ceil((factor*budget+1-calibration.fixture_baseline_units)/calibration.fixture_units_per_clone)}))).sort((a,b)=>a.size-b.size||a.reader.localeCompare(b.reader));
  let previous=0;
  for(const job of jobs){
   if(job.size>previous){await seedAdmittedRm0Volume(c,ctx.org,label,assignment.stateId,job.size,previous+1);previous=job.size;}
   await c.owner('select pg_sleep(0.12)');
   const at=await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
   const units=Number(await c.owner(`select count(*) from (${bind(capacityUnion,job.budget)}) s`));
   assert.ok(units>job.factor*job.budget&&units<=job.factor*job.budget+calibration.fixture_units_per_clone);
   for(const cutoff of [{label:'current',at},{label:'historical',at:'2000-01-01T00:00:00.000000Z'}]){
    const point:any={...job,units,cutoff_label:cutoff.label,recorded_cutoff:cutoff.at,samples:[]};record.points.push(point);save();
    for(let i=0;i<3;i++){
     const args={...c.principal(ctx.member),p_effective_at:lit(at),p_recorded_cutoff:lit(cutoff.at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
     const value=JSON.parse(await c.svc(`with started as materialized(select clock_timestamp() at),acquired as materialized(select gov_repo.${job.reader}(${named(args)}) wire,at from started),finished as materialized(select wire,at,clock_timestamp() ended from acquired) select jsonb_build_object('wire',wire,'ms',extract(epoch from(ended-at))*1000) from finished;`));
     point.samples.push(value);save();
     const type=job.reader.includes('support')?'SUPPORT':job.reader.includes('fields')?'FIELDS':'M16';
     assert.deepEqual(value.wire,{type:`HUB_TENANT_${type}_UNKNOWN_V1`,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}});
    }
    point.median_ms=point.samples.map((s:any)=>s.ms).sort((a:number,b:number)=>a-b)[1];save();
    assert.ok(point.median_ms<=250,`${job.reader} ${job.factor}x ${cutoff.label}: ${point.median_ms}ms`);
   }
   const plan=JSON.parse(await c.owner(`EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) select count(*) from (${bind(capacityLimitedUnion,job.budget)} LIMIT ${job.budget+1}) s`))[0].Plan;
   const limits=walk(plan).filter(p=>p['Node Type']==='Limit');assert.equal(limits.length,55);assert.equal(limits[0]['Actual Rows'],job.budget+1);
   assert.ok(limits.every(p=>p['Actual Rows']<=job.budget+1));
   record.points.filter((p:any)=>p.reader===job.reader&&p.factor===job.factor).forEach((p:any)=>{p.aggregate_plan={limits:55,rows:limits[0]['Actual Rows'],skipped:limits.slice(1).filter(n=>n['Actual Loops']===0).length};});save();
   if(job.factor===20&&!record.index_proofs[job.budget]){
    const proofs:any[]=[];record.index_proofs[job.budget]=proofs;save();
    for(const {table}of capacitySources){
     const index=JSON.parse(await c.owner(`select coalesce(json_agg(ci.relname),'[]') from pg_index i join pg_class ci on ci.oid=i.indexrelid join pg_am am on am.oid=ci.relam join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0] where i.indrelid='gov_repo.${table}'::regclass and a.attname='organisation_id' and am.amname='btree' and i.indpred is null and i.indisvalid and i.indisready`));
     assert.ok(index.length,table+' full tenant-leading B-tree');
     const row_count=Number(await c.owner(`select count(*) from gov_repo.${table} where organisation_id=${lit(ctx.org)}`));
     const proof:any={table,row_count,indexes:index,plans:[]};proofs.push(proof);save();
     // Empty relations have no large source workload; report them explicitly.
     // Every populated source is probed at this 20x volume, with default GUCs.
     if(row_count===0){proof.empty_source=true;save();continue;}
     for(const [tenant,org]of [['populated',ctx.org],['absent',randomUUID()]] as const){
      const q=`select 1 from gov_repo.${table} where organisation_id=${lit(org)} limit ${job.budget+1}`;
      const explain=JSON.parse(await c.owner(`EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) ${q}`))[0];
      const nodes=walk(explain.Plan);const p={tenant,node_types:nodes.map(n=>n['Node Type']),indexes:nodes.filter(n=>n['Index Name']).map(n=>n['Index Name']),rows:explain.Plan['Actual Rows']};proof.plans.push(p);save();
      writeFileSync(new URL(`rm0-b1-plan-${job.budget}-${table}-${tenant}.json`,out),JSON.stringify(explain,null,2));
      assert.ok(!nodes.some(n=>n['Node Type']==='Seq Scan')&&nodes.some(n=>['Index Scan','Index Only Scan'].includes(n['Node Type'])),table+' '+tenant+' must use indexed large-source access: '+JSON.stringify(p));
     }
    }
   }
  }
  record.ratios=Object.keys(budgets).flatMap(reader=>['current','historical'].map(cutoff=>{
   const one=record.points.find((p:any)=>p.reader===reader&&p.factor===1&&p.cutoff_label===cutoff),twenty=record.points.find((p:any)=>p.reader===reader&&p.factor===20&&p.cutoff_label===cutoff);
   return {reader,cutoff,T1:one.median_ms,T20:twenty.median_ms,ratio:twenty.median_ms/one.median_ms};
  }));save();assert.ok(record.ratios.every((p:any)=>p.ratio<=1.5),JSON.stringify(record.ratios));
  record.status='PASS';save();t.diagnostic(JSON.stringify(record.ratios));
 }catch(error){record.status='FAIL_STOP';record.error=String(error);save();throw error;}
 finally{await c.stop();save();}
});
