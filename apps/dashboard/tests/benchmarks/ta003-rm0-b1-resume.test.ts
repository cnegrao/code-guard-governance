/** Architect-authorized resumption. Preserve all 16 valid prior points and the
 * completed source proof; acquire only the last two S3C points. Never retime them.
 * Source-cost fixture is independent from the admitted full-reader calibration.
 * No planner GUCs, schema changes, extra indexes or permissions.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {l14Cluster,type L14Cluster} from '../helpers/m16-l14-fixtures';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {capacitySources,capacityUnion,capacityLimitedUnion} from '../helpers/ta003-rm0-capacity-metric';
import {REGISTERED_TA003_RM0_CAPACITY} from '../helpers/m17-canonical-migration-chain';
import {lit,named} from '../helpers/m16-governed-write-fixtures';

const dir=new URL('../../../../supabase/migrations/',import.meta.url);
const out=new URL('../../../../.artifacts/agent/',import.meta.url);
const median=(v:number[])=>[...v].sort((a,b)=>a-b)[1]!;
const walk=(p:any):any[]=>[p,...(p.Plans??[]).flatMap(walk)];
const readers=['support','fields','m16'].map(n=>'hub_read_tenant_'+n+'_v1');
const budgets:Record<string,number>={ [readers[0]!]:2647,[readers[1]!]:2020,[readers[2]!]:2020 };
const capacity=(reader:string)=>({type:`HUB_TENANT_${reader.includes('support')?'SUPPORT':reader.includes('fields')?'FIELDS':'M16'}_UNKNOWN_V1`,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}});
const bind=(q:string,org:string,budget:number)=>q.replaceAll('p_verified_organisation_id',lit(org)).replaceAll('v_capacity_budget',String(budget));
async function load(c:L14Cluster){
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=REGISTERED_TA003_RM0_CAPACITY.name).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
}
async function acquire(c:L14Cluster,principal:Record<string,string>,reader:string,at:string,cutoff=at){
 const args={...principal,p_effective_at:lit(at),p_recorded_cutoff:lit(cutoff),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
 return JSON.parse(await c.svc(`with started as materialized(select clock_timestamp() at),acquired as materialized(select gov_repo.${reader}(${named(args)}) wire,at from started),finished as materialized(select wire,at,clock_timestamp() ended from acquired) select jsonb_build_object('wire',wire,'ms',extract(epoch from(ended-at))*1000) from finished;`));
}
const time=(c:L14Cluster)=>c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);

test('RM-0 B1 resumed: selective 200k individual source and complete interrupted matrix',{timeout:1_200_000},async t=>{
 mkdirSync(out,{recursive:true});const receipt=new URL('rm0-b1-resumed-acceptance-v3.json',out);
 assert.ok(!existsSync(receipt),'resumed acceptance already attempted: preserve evidence');
 const priorBytes=readFileSync(new URL('../../../../docs/codex/evidence/2026-12-15-ta003-rm0-b1-bounded-matrix.json',import.meta.url));
 const prior=JSON.parse(priorBytes.toString());assert.equal(prior.status,'FAIL_STOP');assert.equal(prior.points.length,14);
 assert.equal(prior.source_migration.sha256_lf,REGISTERED_TA003_RM0_CAPACITY.sha256_lf);
 const record:any={status:'PREPARING',criterion:'large individual source index access; guard median3<=250ms; full matrix median3<=250ms and T20/T1<=1.5',source_migration:prior.source_migration,budgets,
  resumed_from:{path:'2026-12-15-ta003-rm0-b1-bounded-matrix.json',sha256:createHash('sha256').update(priorBytes).digest('hex'),reused_points:14},points:prior.points,large_source:{table:'canonical_normalized_object_mappings',cases:[]},events:[]};
 const carryBytes=readFileSync(new URL('../../../../docs/codex/evidence/2026-12-16-ta003-rm0-b1-harness-cutoff.json',import.meta.url));
 const carry=JSON.parse(carryBytes.toString());
 assert.equal(carry.large_source.status,'PASS');assert.equal(carry.source_migration.sha256_lf,record.source_migration.sha256_lf);
 assert.match(carry.error,/SUPPORT_ACQUISITION_UNPROVEN/);
 record.points=carry.points.filter((p:any)=>p.samples.length===3&&typeof p.median_ms==='number');assert.equal(record.points.length,16);
 for(const p of record.points)for(const s of p.samples)assert.deepEqual(s.wire,capacity(p.reader));
 record.large_source=carry.large_source;
 record.continued_from={path:'2026-12-16-ta003-rm0-b1-harness-cutoff.json',sha256:createHash('sha256').update(carryBytes).digest('hex'),additional_reused_points:2,large_source_reused:true,excluded_invalid_input_samples:1};
 const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));save();
 let c:L14Cluster|undefined;
 try{
  if(record.large_source.status!=='PASS'){
  c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s)){record.events.push(s);save();}},{horizon:'M17S7B'});await load(c);
  const {ctx}=await setupRm0(c),foreign=await c.newOrg();
  await c.owner(completeObjectFixture(foreign,'b1-large-foreign').sql);
  const table='gov_repo.canonical_normalized_object_mappings';
  // Same existing parent/candidate/decision, distinct mapping identities. All FK/check
  // constraints remain enabled. This models index selectivity, not new governance facts.
  const insert=async(org:string,label:string,size:number)=>{
   record.setup_phase=`loading ${size} ${label}`;save();
   const session=c!.session('postgres');
   try{
    // Loader has a separate setup timeout; measurements retain their original path.
    const result=await session.run(`insert into ${table}(mapping_id,organisation_id,canonical_object_id,canonical_object_kind,source_connection_id,source_external_type,source_external_id,normalized_object_identity,candidate_id,parent_canonical_object_id,created_by_decision_id,match_method,valid_from)
     select ${lit(label)}||i,organisation_id,canonical_object_id,canonical_object_kind,source_connection_id,source_external_type,${lit(label)}||i,${lit(label)}||i,candidate_id,parent_canonical_object_id,created_by_decision_id,match_method,valid_from
     from (select * from ${table} where organisation_id=${lit(org)} limit 1) s cross join generate_series(1,${size}) i;`,300000);
    assert.doesNotMatch(result.err,/ERROR:|FATAL:/);
   }finally{await session.close();}
  };
  await insert(foreign,'b1-foreign-noise-',200000);await c.owner(`analyze ${table};`);
  const indexes=JSON.parse(await c.owner(`select json_agg(ci.relname) from pg_index i join pg_class ci on ci.oid=i.indexrelid join pg_am am on am.oid=ci.relam join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0] where i.indrelid='${table}'::regclass and a.attname='organisation_id' and am.amname='btree' and i.indpred is null and i.indisvalid and i.indisready`));
  assert.ok(indexes.length);record.large_source.indexes=indexes;
  record.large_source.planner_settings=JSON.parse(await c.owner(`select json_object_agg(name,setting) from pg_settings where name in ('enable_seqscan','enable_indexscan','enable_indexonlyscan','enable_bitmapscan','random_page_cost','seq_page_cost')`));save();
  for(const label of ['few','above_budget']){
   if(label==='above_budget'){await insert(ctx.org,'b1-target-more-',3000);await c.owner(`analyze ${table};`);}
   const counts=JSON.parse(await c.owner(`select jsonb_build_object('total',count(*),'target',count(*) filter(where organisation_id=${lit(ctx.org)}),'other',count(*) filter(where organisation_id<>${lit(ctx.org)})) from ${table}`));
   const point:any={label,...counts,plans:[],guard:[],rpc:[]};record.large_source.cases.push(point);save();
   assert.ok(counts.total>=200000&&counts.other>counts.total/2);
   assert.ok(label==='few'?counts.target<2020:counts.target>2647);
   for(const budget of [2020,2647]){
    const q=`select 1 from ${table} where organisation_id=${lit(ctx.org)} limit ${budget+1}`;
    const explain=JSON.parse(await c.owner(`explain(analyze,buffers,format json) ${q}`))[0];point.plans.push({budget,query:q,explain});save();
    const nodes=walk(explain.Plan),access=nodes.filter(n=>['Index Scan','Index Only Scan'].includes(n['Node Type']));
    assert.ok(!nodes.some(n=>n['Node Type']==='Seq Scan')&&access.length,'large source must use index access: '+JSON.stringify(explain));
    assert.ok(access.every(n=>indexes.includes(n['Index Name'])&&String(n['Index Cond']).includes('organisation_id')));
    const query=`select count(*) from (${bind(capacityLimitedUnion,ctx.org,budget)} limit ${budget+1}) s`;
    const samples=[];
    for(let i=0;i<3;i++)samples.push(JSON.parse(await c.owner(`with started as materialized(select clock_timestamp() at),counted as materialized(select (${query}) units,at from started),finished as materialized(select *,clock_timestamp() ended from counted) select jsonb_build_object('units',units,'ms',extract(epoch from(ended-at))*1000) from finished`)));
    const result={budget,samples,median_ms:median(samples.map(s=>s.ms))};point.guard.push(result);save();assert.ok(result.median_ms<=250);
    assert.ok(samples.every(s=>label==='few'?s.units<=budget:s.units===budget+1));
   }
   if(label==='above_budget')for(const reader of readers){
    const at=await time(c),samples=[];
    for(let i=0;i<3;i++){const value=await acquire(c,c.principal(ctx.member),reader,at,'2000-01-01T00:00:00.000000Z');samples.push(value);point.rpc.push({reader,...value});save();assert.deepEqual(value.wire,capacity(reader));}
    assert.ok(median(samples.map(s=>s.ms))<=250);
   }
  }
  record.large_source.status='PASS';save();await c.stop();c=undefined;
  }
  c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s)){record.events.push(s);save();}},{horizon:'M17S7B'});await load(c);
  const {ctx:resumed,label,assignment}=await setupRm0(c);
  // Only readers with missing 20x points; preserve every complete prior triple.
  let previous=0;
  for(const reader of readers.filter(reader=>!record.points.some((p:any)=>p.reader===reader&&p.factor===20))){
   const budget=budgets[reader]!,factor=20,size=Math.ceil((factor*budget+1-173)/49);
   await seedAdmittedRm0Volume(c,resumed.org,label,assignment.stateId,size,previous+1);previous=size;
   const units=Number(await c.owner(`select count(*) from (${bind(capacityUnion,resumed.org,budget)}) s`));assert.ok(units>20*budget&&units<=20*budget+49);
   const at=await time(c);
   for(const cutoff of [{label:'current',at},{label:'historical',at:'2000-01-01T00:00:00.000000Z'}]){
    assert.ok(!record.points.some((p:any)=>p.reader===reader&&p.factor===20&&p.cutoff_label===cutoff.label));
    const point:any={reader,budget,factor,size,units,cutoff_label:cutoff.label,recorded_cutoff:cutoff.at,samples:[]};record.points.push(point);save();
    for(let i=0;i<3;i++){const value=await acquire(c,c.principal(resumed.member),reader,at,cutoff.at);point.samples.push(value);save();assert.deepEqual(value.wire,capacity(reader));}
    point.median_ms=median(point.samples.map((s:any)=>s.ms));save();assert.ok(point.median_ms<=250,JSON.stringify(point));
   }
   const plan:any=JSON.parse(await c.owner(`explain(analyze,buffers,format json) select count(*) from (${bind(capacityLimitedUnion,resumed.org,budget)} limit ${budget+1}) s`))[0].Plan;
   const limits:any[]=walk(plan).filter(p=>p['Node Type']==='Limit');assert.equal(limits.length,55);assert.equal(limits[0]['Actual Rows'],budget+1);
   record.points.filter((p:any)=>p.reader===reader&&p.factor===20).forEach((p:any)=>{p.aggregate_plan={limits:55,rows:limits[0]['Actual Rows'],skipped:limits.slice(1).filter(n=>n['Actual Loops']===0).length};});save();
  }
  assert.equal(record.points.length,18);
  record.ratios=readers.flatMap(reader=>['current','historical'].map(cutoff=>{
   const one=record.points.find((p:any)=>p.reader===reader&&p.factor===1&&p.cutoff_label===cutoff),twenty=record.points.find((p:any)=>p.reader===reader&&p.factor===20&&p.cutoff_label===cutoff);
   return {reader,cutoff,T1:one.median_ms,T20:twenty.median_ms,ratio:twenty.median_ms/one.median_ms};
  }));save();assert.ok(record.ratios.every((p:any)=>p.ratio<=1.5),JSON.stringify(record.ratios));
  // Every source remains backed by an existing tenant-leading B-tree; small-source
  // sequential scans are accepted by the replacement criterion.
  for(const {table}of capacitySources)assert.equal(await c.owner(`select exists(select from pg_index i join pg_class ci on ci.oid=i.indexrelid join pg_am am on am.oid=ci.relam join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0] where i.indrelid='gov_repo.${table}'::regclass and a.attname='organisation_id' and am.amname='btree' and i.indpred is null and i.indisvalid and i.indisready)`),'t',table);
  record.status='PASS';save();t.diagnostic(JSON.stringify(record.ratios));
 }catch(error){record.status='FAIL_STOP';record.error=String(error);save();throw error;}
 finally{if(c)await c.stop();save();}
});
