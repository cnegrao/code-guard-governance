import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {l14Cluster} from '../../../apps/dashboard/tests/helpers/m16-l14-fixtures';
import {completeObjectFixture,completePerfFixtureCluster} from '../../../apps/dashboard/tests/helpers/ta003-s3-perf-fixtures';
import {seedAdmittedPerfVolume} from '../../../apps/dashboard/tests/helpers/ta003-s3-perf-volume';
import {responsibilityKit} from '../../../apps/dashboard/tests/helpers/m16-l14-responsibility-fixtures';
import {lit,named} from '../../../apps/dashboard/tests/helpers/m16-governed-write-fixtures';
import {perfReaders,perfMigration} from '../../../apps/dashboard/tests/helpers/ta003-s3-perf-differential';


const out=resolve('.artifacts/agent/s3perf-small-n'),migrations=resolve('supabase/migrations');
const receipt=join(out,'remaining.json');
if(existsSync(receipt))throw Error('This small-N diagnostic has already started; never repeat automatically.');
if(existsSync(join(out,'run.json'))){const previous=JSON.parse(readFileSync(join(out,'run.json'),'utf8'));assert.match(previous.error,/3F000: schema/);assert.ok(!previous.events.some((s:string)=>s.includes('single EXPLAIN ANALYZE BUFFERS START')),'an executed volume must never be repeated');}
const record:any={authorization:'Carlos: push branch, no PR, no code change; S3C 250/500/1000/2000 once each, 60s, full EXPLAIN ANALYZE BUFFERS',source_head:'7ca468fb229d4af6a5de6503ea94687b9f4e2ace',status:'STARTED',samples:[],events:[],migration_sha256:createHash('sha256').update(readFileSync(join(migrations,perfMigration),'utf8').replaceAll('\r\n','\n')).digest('hex')};
const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));
const note=(s:string)=>{console.log(s);record.events.push(new Date().toISOString()+' '+s);save();};
async function measure(size:number){
 const volume:any={size,status:'PREPARING'};record.samples.push(volume);save();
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

  await c.owner(readFileSync(join(migrations,perfMigration),'utf8'));
  session=c.session('m16_bootstrap');
  async function run(q:string){const r=await session!.run(q,65000);if(/ERROR:|FATAL:/.test(r.err))throw Error(r.err);return r;}
  await run(`set timezone='UTC';set datestyle='ISO,YMD';set work_mem='16MB';set statement_timeout='60s';set track_io_timing=on;
   load 'auto_explain';set auto_explain.log_nested_statements=on;set auto_explain.log_min_duration='100ms';set auto_explain.log_analyze=on;set auto_explain.log_timing=on;set auto_explain.log_buffers=on;set auto_explain.log_verbose=on;set auto_explain.log_format='json';set auto_explain.log_level='notice';
   create temporary table diagnostic_marker(unused integer);
   create function pg_temp.check_wire(wire jsonb,expected integer,elapsed_ms numeric) returns integer language plpgsql as $check$
   declare root_count integer; member_count integer; begin
    if wire->>'type' is distinct from 'HUB_TENANT_SUPPORT_WIRE_V1' then raise exception 'EARLY_UNKNOWN %',wire->>'type';end if;
    select count(*) into root_count from jsonb_array_elements(wire->'pages') p cross join lateral jsonb_array_elements(p->'members') m where (m->>'payload')::jsonb->>'record_type'='OBJECT' and (m->>'payload')::jsonb->>'record_id' ~ '^canonical-object:s3-perf-admitted-[0-9]+$';
    select sum(jsonb_array_length(p->'members')) into member_count from jsonb_array_elements(wire->'pages') p;
    if root_count<>expected or member_count<expected*15 then raise exception 'INCOMPLETE_VOLUME % %',root_count,member_count;end if;
    raise notice 'S3PERF_SUMMARY %',jsonb_build_object('type',wire->>'type','expected',expected,'cloned_roots',root_count,'members',member_count,'wire_bytes',pg_column_size(wire),'wrapper_ms',elapsed_ms);
    return member_count;
   end $check$;
   do $temp_acl$ begin execute format('grant usage on schema %I to service_role',pg_my_temp_schema()::regnamespace::text);end $temp_acl$;
   grant execute on function pg_temp.check_wire(jsonb,integer,numeric) to service_role;`);
  const args={...c.principal(ctx.member),p_verified_session_iat:String(Math.floor(Date.now()/1000)-10),p_verified_session_exp:String(Math.floor(Date.now()/1000)+14400),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
  const query=`set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(${named(args)}) wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,${size},extract(epoch from(ended-started_at))*1000) from finished;
   reset role;`;
  writeFileSync(join(out,'query-'+size+'.sql'),query);
  note('S3C '+size+' single EXPLAIN ANALYZE BUFFERS START, timeout 60s');
  volume.status='MEASURING';save();
  const heartbeat=setInterval(()=>console.log('S3C '+size+': running; one execution only'),20000);
  let r:{out:string;err:string};try{r=await session.run(query,65000);}finally{clearInterval(heartbeat);}
  writeFileSync(join(out,'outer-'+size+'.json'),r.out);writeFileSync(join(out,'nested-'+size+'.log'),r.err);
  if(/ERROR:|FATAL:/.test(r.err))throw Error(r.err.slice(0,12000));
  const summary=r.err.split(String.fromCharCode(10)).find(s=>s.includes('S3PERF_SUMMARY '));
  assert.ok(summary,'measured invocation must assert full acquired volume');
  volume.summary=JSON.parse(summary.slice(summary.indexOf('S3PERF_SUMMARY ')+'S3PERF_SUMMARY '.length));volume.status='COMPLETE';save();
  note('S3C '+size+' COMPLETE '+JSON.stringify(volume.summary));
 }finally{if(session)await session.close();await c.stop();}
}
async function main(){
 for(const n of [1000,2000]){
  try{await measure(n);}catch(error){
   if(!String(error).includes('57014'))throw error;
   const point=record.samples.at(-1);point.status='TIMEOUT';point.error=String(error);save();
   note('S3C '+n+' censored at 60s; no retry; continue only to the next explicitly requested independent volume');
  }
 }
 record.status=record.samples.some((s:any)=>s.status==='TIMEOUT')?'COMPLETE_WITH_TIMEOUTS':'COMPLETE';save();
}
main().catch(e=>{record.status='ERROR_STOP';record.error=String(e.stack??e);save();console.error(record.status+': '+String(e.message??e).slice(0,1000));process.exitCode=2;});
