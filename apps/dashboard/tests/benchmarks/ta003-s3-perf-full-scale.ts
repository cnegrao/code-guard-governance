/** One authorized full-wrapper matrix, no retry/tuning path.
 * node --conditions=react-server --import tsx apps/dashboard/tests/benchmarks/ta003-s3-perf-full-scale.ts
 * Owned disposable PG17 only. Every measured statement has a 60 s server limit.
 */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture,completePerfFixtureCluster} from '../helpers/ta003-s3-perf-fixtures';
import {seedAdmittedPerfVolume} from '../helpers/ta003-s3-perf-volume';
import {responsibilityKit} from '../helpers/m16-l14-responsibility-fixtures';
import {lit,named} from '../helpers/m16-governed-write-fixtures';
import {perfReaders,perfMigration} from '../helpers/ta003-s3-perf-differential';

const out=resolve('.artifacts/agent/s3-perf-scale');mkdirSync(out,{recursive:true});
// Preserve the two known preparation receipts verbatim, neither contains a
// baseline observation or capacity sample. Never restart a capacity run.
const receipt=join(out,'capacity.json');
if(existsSync(receipt))throw Error('Measurement already recorded; do not repeat or erase automatically.');
for(const name of ['result.json','measurement.json'])if(existsSync(join(out,name))){
 const prior=JSON.parse(readFileSync(join(out,name),'utf8'));
 assert.equal(prior.status,'FULL_SCALE_ERROR_STOP');
 assert.match(prior.error,/template must be fully acquired|duplicate key value violates unique constraint "outbox_events_pkey"/);
 assert.ok(prior.volumes.every((v:any)=>!v.fixture&&!v.before&&v.readings.length===0));
 assert.ok(!prior.events.some((e:string)=>/sample|baseline/.test(e)),'prior measured work forbids another run');
}
const migrations=resolve('supabase/migrations');
const record:{status:string;source_sha256:string;volumes:any[];events:string[];gate?:any;error?:string}={status:'STARTED',source_sha256:createHash('sha256').update(readFileSync(join(migrations,perfMigration),'utf8').replaceAll('\r\n','\n')).digest('hex'),volumes:[],events:[]};
const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));
const note=(s:string)=>{console.log(s);record.events.push(new Date().toISOString()+' '+s);save();};
const median=(values:number[])=>[...values].sort((a,b)=>a-b)[1]!;

async function measure(size:number){
 const volume:any={size,readings:[]};record.volumes.push(volume);save();
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s))note(s);},{horizon:'M17S7B'});
 let session:ReturnType<typeof c.session>|undefined;
 try{
  for(const file of readdirSync(migrations).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<perfMigration).sort())await c.owner(readFileSync(join(migrations,file),'utf8'));
  const rk=await responsibilityKit(completePerfFixtureCluster(c)),ctx=await rk.setup();
  const label='s3-perf-template',object=completeObjectFixture(ctx.org,label,'AGENT'),version=completeObjectFixture(ctx.org,label+'-version','AGENT_VERSION',object.objectId);
  await c.owner(object.sql+version.sql);
  const pin=await rk.party(ctx,'perf'),logical=rk.keyOf('AGENT',object.objectId,'BUSINESS_OWNER',pin.partyId);
  const assignment=await rk.assign(ctx,'perf',logical,pin);
  await c.owner(`begin; insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
    values('${ctx.org}','proposal-${version.label}',${lit(version.candidate)},'sha256','1',repeat('b',64),'1.0');
   insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
    values('${ctx.org}',${lit(version.objectId)},'proposal-${version.label}','sha256','1',repeat('b',64));
   insert into gov_repo.agent_version_technical_profile_materializations values('mat-${version.label}','${ctx.org}',${lit(version.objectId)},'proposal-${version.label}','APPLIED',now(),now());
   insert into gov_repo.execution_source_snapshots values('${ctx.org}','exec-${version.label}','scope-${version.label}',${lit(version.candidate)},${lit(version.connection)},'catalog','fixture','source',${lit(version.externalId)},'decl','snapshot-${version.label}',repeat('b',32),'1.0','UNKNOWN',now(),repeat('b',64));
   insert into gov_repo.execution_source_heads values('${ctx.org}','scope-${version.label}','exec-${version.label}');
   insert into gov_repo.execution_source_facts(organisation_id,snapshot_id,ordinal,field_key,scope_reference,resource_reference,assertion_id,evidence_id)
    values('${ctx.org}','exec-${version.label}',0,'REQUESTED_SCOPE','read','resource',${lit(version.assertion)},${lit(version.evidence)});
   insert into gov_repo.execution_field_policies values('${ctx.org}','exec-policy-${version.label}','v1','REQUESTED_SCOPE','catalog','fixture',${lit(version.connection)},'CONTRIBUTING');
   insert into gov_repo.execution_field_policy_heads values('${ctx.org}','exec-policy-${version.label}','v1');
   insert into gov_repo.execution_field_decisions values('${ctx.org}','exec-dec-${version.label}',${lit(version.objectId)},'AGENT_VERSION','exec-${version.label}','REQUESTED_SCOPE',null,'exec-policy-${version.label}','v1','ACCEPT_PROPOSED','fixture-admin',now(),repeat('b',64));
   insert into gov_repo.execution_field_states values('${ctx.org}','exec-state-${version.label}',${lit(version.objectId)},'REQUESTED_SCOPE','exec-${version.label}','exec-dec-${version.label}',null,now()); commit;`);
  // Fixture admission precondition at template size, before the capacity run.
  // This is functional setup, not a discarded 4k/20k warm-up sample.
  await c.owner('select pg_sleep(0.12)');
  const templateAt=await c.owner(`select (clock_timestamp()-interval '110 milliseconds')::text`);
  for(const reader of perfReaders){
   const args={...c.principal(ctx.member),p_effective_at:lit(templateAt),p_recorded_cutoff:lit(templateAt),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
   const wire=JSON.parse(await c.svc(`set statement_timeout='60s';select gov_repo.${reader}(${named(args)});`));
   assert.equal(wire.type,reader==='hub_read_tenant_support_v1'?'HUB_TENANT_SUPPORT_WIRE_V1':reader==='hub_read_tenant_fields_v1'?'HUB_TENANT_FIELDS_WIRE_V1':'HUB_TENANT_M16_WIRE_V1','template must be fully acquired');
   if(reader==='hub_read_tenant_m16_v1')assert.ok(wire.pages.flatMap((p:any)=>p.members).some((m:any)=>JSON.parse(m.payload).read_id==='R-M16-PASSPORT'),'actual M16 fact must reach payload');
  }
  note(`Preparing ${size} exact M16 keys; proportional complete graph, profiles, execution states and two live proposals/key`);
  volume.fixture=await seedAdmittedPerfVolume(c,ctx.org,label,assignment.stateId,size);save();
  await c.owner('select pg_sleep(0.12)');
  const at=await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
  session=c.session('m16_bootstrap');
  const run=async(q:string)=>{const r=await session!.run(q,65000);if(/ERROR:|FATAL:/.test(r.err))throw Error(r.err);return r;};
  await run(`set track_functions='all';set track_io_timing=on;set stats_fetch_consistency=none;set timezone='UTC';set datestyle='ISO,YMD';set work_mem='16MB';set statement_timeout='60s';
   load 'auto_explain';set auto_explain.log_nested_statements=on;set auto_explain.log_min_duration='100ms';set auto_explain.log_analyze=on;set auto_explain.log_timing=off;set auto_explain.log_buffers=on;set auto_explain.log_verbose=on;set auto_explain.log_format='json';set auto_explain.log_level='notice';`);
  if(size===4000){
   volume.before=[];
   for(const reader of perfReaders){
    note(`MAIN baseline ${reader} ${size}, one bounded observation (60s)`);
    const args={...c.principal(ctx.member),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
    const result=await session.run(`set role service_role;
     with started as materialized(select clock_timestamp() started_at),acquired as materialized(select gov_repo.${reader}(${named(args)}) wire,started_at from started),finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
     select jsonb_build_object('type',wire->>'type','wrapper_ms',extract(epoch from(ended-started_at))*1000,'wire_bytes',pg_column_size(wire)) from finished;reset role;`,65000);
    writeFileSync(join(out,`before-${reader}-${size}.log`),result.err);
    volume.before.push({reader,...(/ERROR:|FATAL:/.test(result.err)?{error:result.err.slice(0,1000),censored_at_ms:60000}:JSON.parse(result.out))});save();
   }
  }
  await c.owner(readFileSync(join(migrations,perfMigration),'utf8'));
  for(const reader of perfReaders){
   const reading:any={reader,samples:[]};volume.readings.push(reading);save();
   for(let index=1;index<=3;index++){
    const args={...c.principal(ctx.member),p_verified_session_iat:String(Math.floor(Date.now()/1000)-10),p_verified_session_exp:String(Math.floor(Date.now()/1000)+14400),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
    note(`${reader} ${size} sample ${index}/3 START (60s)`);
    const heartbeat=setInterval(()=>console.log(`${reader} ${size} sample ${index}: running; no retry`),20000);
    let result:{out:string;err:string};
    try{result=await session.run(`set role service_role;
     with started as materialized(select clock_timestamp() started_at),
     acquired as materialized(select gov_repo.${reader}(${named(args)}) wire,started_at from started),
     finished as materialized(select wire,started_at,clock_timestamp() ended from acquired),
     base as materialized(select *,case when ${lit(reader)}='hub_read_tenant_m16_v1' then wire->'fields' else wire end support from finished)
     select jsonb_build_object('type',wire->>'type','wrapper_ms',extract(epoch from(ended-started_at))*1000,'wire_bytes',pg_column_size(wire),
      'base_rows',(select sum(jsonb_array_length(p->'members')) from jsonb_array_elements(support->'pages') p),
      'clone_objects',(select count(*) from jsonb_array_elements(support->'pages') p cross join lateral jsonb_array_elements(p->'members') m where (m->>'payload')::jsonb->>'record_type'='OBJECT' and (m->>'payload')::jsonb->>'record_id' ~ '^canonical-object:s3-perf-admitted-[0-9]+$'),
      'read_counts',(select jsonb_object_agg(read_id,amount) from(select (m->>'payload')::jsonb->>'read_id' read_id,count(*) amount from jsonb_array_elements(wire->'pages') p cross join lateral jsonb_array_elements(p->'members') m where (m->>'payload')::jsonb ? 'read_id' group by 1) counts)) from base;
     reset role;`,65000);}finally{clearInterval(heartbeat);}
    writeFileSync(join(out,`nested-${reader}-${size}-${index}.log`),result.err);
    if(/ERROR:|FATAL:/.test(result.err))throw Error(result.err.slice(0,12000));
    const summary=JSON.parse(result.out);reading.samples.push(summary);save();
    assert.equal(summary.type,reader==='hub_read_tenant_support_v1'?'HUB_TENANT_SUPPORT_WIRE_V1':reader==='hub_read_tenant_fields_v1'?'HUB_TENANT_FIELDS_WIRE_V1':'HUB_TENANT_M16_WIRE_V1','early UNKNOWN cannot count');
    assert.equal(summary.clone_objects,size);assert.ok(summary.base_rows>=size*15,'full graph payload assembled');
    if(reader==='hub_read_tenant_m16_v1'){assert.ok(summary.read_counts['R-M16-PASSPORT']>=size);assert.ok(summary.read_counts['R-M16-CONFLICT']>=size*3);}
    note(`${reader} ${size} sample ${index}: ${summary.wrapper_ms}ms, ${summary.wire_bytes} bytes`);
   }
   reading.median_ms=median(reading.samples.map((s:any)=>Number(s.wrapper_ms)));save();
  }
 }finally{if(session)await session.close();await c.stop();}
}
async function main(){
 for(const n of [4000,20000])await measure(n);
 record.gate=perfReaders.map(reader=>{const a=record.volumes[0].readings.find((r:any)=>r.reader===reader).median_ms,b=record.volumes[1].readings.find((r:any)=>r.reader===reader).median_ms;return {reader,ms_4k:a,ms_20k:b,ratio:b/a,pass:a<=500&&b<=2000&&b/a<=6};});
 record.status=record.gate.every((g:any)=>g.pass)?'FULL_SCALE_PASS':'FULL_SCALE_FAIL_STOP';save();note(record.status);if(record.status!=='FULL_SCALE_PASS')process.exitCode=2;
}
main().catch(e=>{record.status='FULL_SCALE_ERROR_STOP';record.error=String(e.stack??e);save();console.error(record.status+': '+String(e.message??e).slice(0,1000));process.exitCode=2;});
