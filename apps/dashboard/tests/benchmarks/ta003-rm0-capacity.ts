/** One local PG17 measurement matrix; never run by CI or automatically retry.
 * node --conditions=react-server --import tsx apps/dashboard/tests/benchmarks/ta003-rm0-capacity.ts
 * Existing main readers only, called as service_role -> SECURITY DEFINER.
 * Owner-only metric calibration stays outside the timed official acquisition.
 */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {capacityUnion} from '../helpers/ta003-rm0-capacity-metric';
import {lit,named} from '../helpers/m16-governed-write-fixtures';

async function main(){
 // Optional explicit failed-harness receipt + new output path; never overwrite.
 const priorPath=process.argv[2];
 const path=process.argv[3]??'.artifacts/agent/rm0-measurement-resumed.json';mkdirSync('.artifacts/agent',{recursive:true});
 assert.ok(!existsSync(path),'Measurement already started: stop, do not repeat');
 const readers=['support','fields','m16'].map(n=>'hub_read_tenant_'+n+'_v1');
 const prior=priorPath?JSON.parse(readFileSync(priorPath,'utf8')):undefined;
 if(prior)assert.match(prior.error,/governed M16 state and live proposal graph/);
 // Resume the same matrix: keep every existing valid sample, never retime it.
 // Resolved M16 keys yield Passport + fact + outcome (3), not 4 rows/key.
 for(const v of prior?.volumes??[])for(const r of v.readings)for(const s of r.samples){
  assert.equal(s.clone_objects,v.size);assert.equal(s.metric,v.metric);
  if(r.reader.endsWith('m16_v1'))assert.equal(s.m16_rows,3*(v.size+1));
 }
 const record:any=prior?{...prior,status:'PREPARING',resumedFrom:priorPath}:{status:'PREPARING',base:'50b0901ed4fb4341ff6212918f53ad6907a8945d',metric:'tenant source row units (54 indexed base branches)',margin:0.20,volumes:[],events:[]};delete record.error;
 const save=()=>writeFileSync(path,JSON.stringify(record,null,2));
 const note=(s:string)=>{console.log(s);record.events.push(s);save();};save();
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s))note(s);},{horizon:'M17S7B'});
 let session:ReturnType<typeof c.session>|undefined;
 try{
  for(const f of readdirSync('supabase/migrations').filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<='20261209023402_ta003_s3e_m16_passport_v1.sql').sort())await c.owner(readFileSync('supabase/migrations/'+f,'utf8'));
  const {ctx,label,assignment}=await setupRm0(c);
  session=c.session('m16_bootstrap');
  const run=async(q:string)=>{const r=await session!.run(q,20000);assert.doesNotMatch(r.err,/ERROR:|FATAL:/);return r.out;};
  await run(`set timezone='UTC';set datestyle='ISO,YMD';set work_mem='16MB';set statement_timeout='15s';`);
  const active=new Set(readers),last=new Map<string,{metric:number;size:number;median_ms:number}>();
  let previous=0;
  for(const size of [1,4,8,16,24,32,48,64,96,128,192,256,384,512]){
   if(!active.size)break;
   await seedAdmittedRm0Volume(c,ctx.org,label,assignment.stateId,size,previous+1);previous=size;
   await c.owner('select pg_sleep(0.12)');
   const at=await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
   const union=capacityUnion.replaceAll('p_verified_organisation_id',lit(ctx.org)).replaceAll('p_recorded_cutoff',lit(at)+'::timestamptz');
   const metric=Number(await c.owner(`select count(*) from (${union}) source_units`));
   let volume:any=record.volumes.find((v:any)=>v.size===size);
   if(volume)assert.equal(volume.metric,metric,'resumed fixture shape must match');
   else {volume={size,metric,readings:[]};record.volumes.push(volume);}save();
   for(const reader of [...active]){
    let reading:any=volume.readings.find((r:any)=>r.reader===reader);
    if(!reading){reading={reader,samples:[]};volume.readings.push(reading);}save();
    for(let sample=reading.samples.length+1;sample<=3;sample++){
     const args={...c.principal(ctx.member),p_verified_session_iat:String(Math.floor(Date.now()/1000)-10),p_verified_session_exp:String(Math.floor(Date.now()/1000)+14400),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
     note(`${reader} keys=${size} source_units=${metric} sample=${sample}/3`);
     const summary=JSON.parse(await run(`set role service_role;
      with started as materialized(select clock_timestamp() at),
      acquired as materialized(select gov_repo.${reader}(${named(args)}) wire,at from started),
      finished as materialized(select wire,at,clock_timestamp() ended from acquired),
      base as materialized(select *,case when ${lit(reader)}='hub_read_tenant_m16_v1' then wire->'fields' else wire end support from finished)
      select jsonb_build_object('type',wire->>'type','ms',extract(epoch from(ended-at))*1000,'metric',${metric},'bytes',pg_column_size(wire),
       'nodes',(select sum(jsonb_array_length(p->'members')) from jsonb_array_elements(support->'pages') p),
       'clone_objects',(select count(*) from jsonb_array_elements(support->'pages') p cross join lateral jsonb_array_elements(p->'members') m where (m->>'payload')::jsonb->>'record_type'='OBJECT' and (m->>'payload')::jsonb->>'record_id' ~ '^canonical-object:rm0-admitted-[0-9]+$'),
       'm16_rows',case when ${lit(reader)}='hub_read_tenant_m16_v1' then (select sum(jsonb_array_length(p->'members')) from jsonb_array_elements(wire->'pages') p) else 0 end,
       'read_counts',(select jsonb_object_agg(read_id,amount) from(select (m->>'payload')::jsonb->>'read_id' read_id,count(*) amount from jsonb_array_elements(wire->'pages') p cross join lateral jsonb_array_elements(p->'members') m where (m->>'payload')::jsonb ? 'read_id' group by 1) counts)) from base;
      reset role;`));
     reading.samples.push(summary);save();
     assert.equal(summary.type,reader==='hub_read_tenant_support_v1'?'HUB_TENANT_SUPPORT_WIRE_V1':reader==='hub_read_tenant_fields_v1'?'HUB_TENANT_FIELDS_WIRE_V1':'HUB_TENANT_M16_WIRE_V1');
     assert.equal(summary.clone_objects,size);assert.ok(summary.nodes>=size*15);assert.equal(summary.metric,metric);
     if(reader.endsWith('m16_v1')){
      assert.equal(summary.read_counts['R-M16-PASSPORT'],size+1,'every cloned admitted M16 fact plus template must reach Passport');
      assert.equal(summary.read_counts['R-M16-CONFLICT'],2*(size+1),'resolved outcome and governed fact per key');
     }
     note(`  ${summary.ms} ms, ${summary.nodes} nodes, ${summary.m16_rows} M16 rows`);
    }
    reading.median_ms=reading.samples.map((s:any)=>Number(s.ms)).sort((a:number,b:number)=>a-b)[1];
    if(reading.median_ms<=2000)last.set(reader,{metric,size,median_ms:reading.median_ms});
    else {assert.ok(last.has(reader),'even the smallest admitted volume exceeds 2 seconds');active.delete(reader);}
    save();
   }
  }
  assert.equal(active.size,0,'matrix must bracket the 2-second crossing for all readers');
  record.budgets=readers.map(reader=>({reader,...last.get(reader),budget:Math.floor(last.get(reader)!.metric*0.8)}));
  record.status='MEASURED';save();note(JSON.stringify(record.budgets));
 }catch(e){record.status='ERROR_STOP';record.error=String(e);save();throw e;}
 finally{if(session)await session.close();await c.stop();save();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
