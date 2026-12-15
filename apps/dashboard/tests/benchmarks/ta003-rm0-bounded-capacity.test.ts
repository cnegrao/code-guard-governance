import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {capacityUnion,capacityLimitedUnion} from '../helpers/ta003-rm0-capacity-metric';
import {REGISTERED_TA003_RM0_CAPACITY} from '../helpers/m17-canonical-migration-chain';
import {lit,named} from '../helpers/m16-governed-write-fixtures';

/** One local acceptance matrix under the architect's replacement criterion.
 * Fresh service_role backends for each full production-wrapper call; no warm-up
 * or discarded sample. Owner-only counts/EXPLAIN are outside the timing.
 */
test('RM-0 bounded capacity: one 1x/5x/20x matrix, median3 <=250ms, ratio <=1.5',{timeout:1_200_000},async t=>{
 const out=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(out,{recursive:true});
 const receipt=new URL('rm0-bounded-matrix.json',out);
 assert.ok(!existsSync(receipt),'matrix already attempted; preserve it and stop instead of repeating');
 const budgets={hub_read_tenant_support_v1:2647,hub_read_tenant_fields_v1:2020,hub_read_tenant_m16_v1:2020} as const;
 const record:any={status:'PREPARING',criterion:'median3 <=250 ms at 1x/5x/20x; T20/T1 <=1.5',budgets,points:[],events:[]};
 const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));save();
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s)){record.events.push(s);save();}},{horizon:'M17S7B'});
 try{
  const dir=new URL('../../../../supabase/migrations/',import.meta.url);
  for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=REGISTERED_TA003_RM0_CAPACITY.name).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
  const {ctx,label,assignment}=await setupRm0(c);
  const jobs=Object.entries(budgets).flatMap(([reader,budget])=>[1,5,20].map(factor=>({reader,budget,factor,size:Math.ceil((factor*budget+1-173)/49)}))).sort((a,b)=>a.size-b.size||a.reader.localeCompare(b.reader));
  let previous=0;
  for(const job of jobs){
   if(job.size>previous){await seedAdmittedRm0Volume(c,ctx.org,label,assignment.stateId,job.size,previous+1);previous=job.size;}
   await c.owner('select pg_sleep(0.12)');
   const at=await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
   const bind=(q:string)=>q.replaceAll('p_verified_organisation_id',lit(ctx.org)).replaceAll('p_recorded_cutoff',lit(at)+'::timestamptz').replaceAll('v_capacity_budget',String(job.budget));
   const units=Number(await c.owner(`select count(*) from (${bind(capacityUnion)}) s`));
   assert.ok(units>job.factor*job.budget&&units<=job.factor*job.budget+49,'minimum admitted fixture granularity for nominal multiple');
   const point:any={...job,units,actual_multiple:units/job.budget,samples:[]};record.points.push(point);save();
   for(let sample=1;sample<=3;sample++){
    const args={...c.principal(ctx.member),p_verified_session_iat:String(Math.floor(Date.now()/1000)-10),p_verified_session_exp:String(Math.floor(Date.now()/1000)+14400),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
    const value=JSON.parse(await c.svc(`with started as materialized(select clock_timestamp() at),acquired as materialized(select gov_repo.${job.reader}(${named(args)}) wire,at from started),finished as materialized(select wire,at,clock_timestamp() ended from acquired) select jsonb_build_object('wire',wire,'ms',extract(epoch from(ended-at))*1000) from finished;`));
    point.samples.push(value);save();
    const type=job.reader.includes('support')?'SUPPORT':job.reader.includes('fields')?'FIELDS':'M16';
    assert.deepEqual(value.wire,{type:`HUB_TENANT_${type}_UNKNOWN_V1`,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}});
   }
   point.median_ms=point.samples.map((s:any)=>Number(s.ms)).sort((a:number,b:number)=>a-b)[1];save();
   assert.ok(point.median_ms<=250,`${job.reader} ${job.factor}x median ${point.median_ms}ms >250`);
   // Supporting plan only, executed as owner after all timed samples.
   const query=`select count(*) from (${bind(capacityLimitedUnion)} LIMIT ${job.budget+1}) capacity_source`;
   const plan=JSON.parse(await c.owner(`EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) ${query}`))[0].Plan;
   const walk=(p:any):any[]=>[p,...(p.Plans??[]).flatMap(walk)];
   const limits=walk(plan).filter(p=>p['Node Type']==='Limit');
   assert.equal(limits.length,55,'54 source limits plus global limit');
   assert.equal(limits[0]['Actual Rows'],job.budget+1,'global aggregate stops at the first excess');
   assert.ok(limits.every(p=>p['Actual Rows']<=job.budget+1));
   point.plan={limit_nodes:limits.length,global_limit_rows:limits[0]['Actual Rows'],source_limits_not_executed:limits.slice(1).filter(p=>p['Actual Loops']===0).length,max_source_rows:Math.max(...limits.slice(1).map(p=>p['Actual Rows']))};save();
   t.diagnostic(`${job.reader} ${job.factor}x (${units} units), median ${point.median_ms}ms`);
  }
  record.ratios=Object.keys(budgets).map(reader=>{
   const one=record.points.find((p:any)=>p.reader===reader&&p.factor===1),twenty=record.points.find((p:any)=>p.reader===reader&&p.factor===20);
   return {reader,T1:one.median_ms,T20:twenty.median_ms,ratio:twenty.median_ms/one.median_ms};
  });save();
  assert.ok(record.ratios.every((p:any)=>p.ratio<=1.5),JSON.stringify(record.ratios));
  record.status='PASS';save();
 }catch(error){record.status='FAIL_STOP';record.error=String(error);save();throw error;}
 finally{await c.stop();save();}
});
