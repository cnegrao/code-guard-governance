import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {rm0Differential,rm0Readers} from '../helpers/ta003-rm0-differential';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {capacityUnion,capacitySources} from '../helpers/ta003-rm0-capacity-metric';
import {lit,named} from '../helpers/m16-governed-write-fixtures';
import {readTenantSupport} from '../../../../packages/assurance-hub-contracts/src/tenant-support';
import {readTenantFields} from '../../../../packages/assurance-hub-contracts/src/tenant-fields';
import {readTenantM16} from '../../../../packages/assurance-hub-contracts/src/tenant-m16';

test('RM-0 PG17: demo differential, measured limits, opaque fast capacity and authorization precedence',{timeout:1_200_000},async t=>{
 const raw=await l14Cluster(s=>t.diagnostic(s),{horizon:'M17S7B'});t.after(()=>raw.stop());
 const results:any={capacity:[],admitted:[],denied:[]};
 const c=await rm0Differential(raw,'20261019130000_m17_s7b_passport_risk_overlay_v1.sql',pins=>{results.resolver_digests=pins;});
 const {ctx,label,assignment}=await setupRm0(raw);
 const otherOrg=await c.newOrg(),otherActor=await c.mkUser(otherOrg,[c.memberRole]);
 const at=async()=>{await c.owner('select pg_sleep(0.12)');return c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);};
 const args=(time:string,override:Record<string,string>={})=>({...c.principal(ctx.member),p_effective_at:lit(time),p_recorded_cutoff:lit(time),p_page_size:'1000',p_acquisition_id:lit(randomUUID()),...override});
 const metric=async(_time:string,org=ctx.org)=>Number(await c.owner(`select count(*) from (${capacityUnion.replaceAll('p_verified_organisation_id',lit(org))}) source_units`));
 const measure=async(reader:string,time:string,override:Record<string,string>={})=>JSON.parse(await raw.svc(`with started as materialized(select clock_timestamp() at),acquired as materialized(select gov_repo.${reader}(${named(args(time,override))}) wire,at from started),finished as materialized(select *,clock_timestamp() ended from acquired) select jsonb_build_object('wire',wire,'ms',extract(epoch from(ended-at))*1000) from finished;`));
 const capacity=(reader:string)=>({type:reader.includes('support')?'HUB_TENANT_SUPPORT_UNKNOWN_V1':reader.includes('fields')?'HUB_TENANT_FIELDS_UNKNOWN_V1':'HUB_TENANT_M16_UNKNOWN_V1',snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}});
 await t.test('exactly 16 demo objects: main/candidate byte differential; no catalog or ACL drift',async()=>{
  await seedAdmittedRm0Volume(raw,ctx.org,label,assignment.stateId,3);
  const time=await at();assert.equal(await c.owner(`select count(*) from gov_repo.canonical_objects where organisation_id='${ctx.org}'`),'16');
  const currentUnits=await metric(time);assert.ok(currentUnits>0);
  assert.equal(await metric('2000-01-01T00:00:00.000000Z'),currentUnits,'capacity counts every organisation row independently of cutoff');
  for(const reader of rm0Readers){
   const value=JSON.parse(await c.svc(`select gov_repo.${reader}(${named(args(time))})`));
   assert.match(value.type,/_WIRE_V1$/);assert.equal((reader.includes('m16')?value.fields:value).complete,false);
  }
  for(const source of capacitySources){
   assert.equal(await c.owner(`select exists(select from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0] where i.indrelid='gov_repo.${source.table}'::regclass and a.attname='organisation_id' and i.indisvalid)`),'t',source.table+' tenant-leading index');
  }
 });
 await t.test('largest fixture below each safety budget still completes within two seconds (median of three)',async()=>{
  // Calibration proxy from the one official matrix is 173 + 49*N source rows.
  await seedAdmittedRm0Volume(raw,ctx.org,label,assignment.stateId,37,4);
  let time=await at();assert.equal(await metric(time),1986);
  for(const reader of rm0Readers.slice(1)){
   const samples=[];for(let i=0;i<3;i++){const v=await measure(reader,time);assert.match(v.wire.type,/_WIRE_V1$/);samples.push(v.ms);}
   const median=[...samples].sort((a,b)=>a-b)[1]!;assert.ok(median<=2000,reader+' '+median+'ms');results.admitted.push({reader,units:1986,samples,median});
  }
  await seedAdmittedRm0Volume(raw,ctx.org,label,assignment.stateId,50,38);time=await at();assert.equal(await metric(time),2623);
  const samples=[];for(let i=0;i<3;i++){const v=await measure(rm0Readers[0],time);assert.match(v.wire.type,/_WIRE_V1$/);samples.push(v.ms);}
  const median=[...samples].sort((a,b)=>a-b)[1]!;assert.ok(median<=2000,rm0Readers[0]+' '+median+'ms');results.admitted.push({reader:rm0Readers[0],units:2623,samples,median});
 });
 await t.test('above budget at precheck: same closed bytes for three volumes; latency belongs to the single bounded matrix',async()=>{
  let previous=50;
  for(const size of [56,112,224]){
   await seedAdmittedRm0Volume(raw,ctx.org,label,assignment.stateId,size,previous+1);previous=size;
   const time=await at(),units=await metric(time);assert.ok(units>2647);
   for(const reader of rm0Readers)for(const cutoff of [time,'2000-01-01T00:00:00.000000Z']){
    const v=await measure(reader,time,{p_recorded_cutoff:lit(cutoff)});assert.deepEqual(v.wire,capacity(reader));
    results.capacity.push({reader,keys:size,units,cutoff,ms:v.ms});
   }
  }
  const time=await at();
  const principal={organisationId:ctx.org,actorUserId:ctx.member.id,credentialEpoch:ctx.member.epoch,issuedAtSeconds:Math.floor(Date.now()/1000)-10,expiresAtSeconds:Math.floor(Date.now()/1000)+3600};
  const transport={async rpc(name:string,values:Readonly<Record<string,string|number>>){return {data:JSON.parse(await raw.svc(`select gov_repo.${name}(${named(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,typeof v==='number'?String(v):lit(v)])))})`)),error:null};}};
  for(const [read,reader]of [[readTenantSupport,rm0Readers[0]],[readTenantFields,rm0Readers[1]],[readTenantM16,rm0Readers[2]]] as const){
   assert.deepEqual(await read(transport,principal,{effective_at:time,recorded_cutoff:time,page_size:1000}),capacity(reader));
  }
  for(const reader of rm0Readers){
   const foreign=JSON.parse(await raw.svc(`select gov_repo.${reader}(${named({...args(time),...c.principal(otherActor)})})`));
   assert.match(foreign.type,/_WIRE_V1$/,'large unrelated organisation must not trigger capacity');
  }
 });
 await t.test('denied, other organisation and invalid principal never reach the volume tables',async()=>{
  const lock=raw.session('postgres');const r=await lock.run('begin;lock table gov_repo.acquisition_runs in access exclusive mode;');assert.equal(r.err,'');
  try{
   const time=await at();
   const overrides:Record<string,string>[]=[{p_verified_actor_user_id:lit(otherActor.id)},{p_verified_actor_user_id:lit(randomUUID())},{p_verified_session_exp:'1'},{p_verified_organisation_id:lit(otherOrg)}];
   for(const reader of rm0Readers)for(const override of overrides){
    const value=await measure(reader,time,override);assert.deepEqual(value.wire,{type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'});
    assert.ok(value.ms<100,'authorization denial must not wait on the first capacity table');results.denied.push({reader,ms:value.ms});
   }
  }finally{await lock.run('rollback;');await lock.close();}
 });
 const out=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(out,{recursive:true});writeFileSync(new URL('rm0-b1-functional.json',out),JSON.stringify(results,null,2));
 t.diagnostic(JSON.stringify(results));
});
