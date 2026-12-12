const fs=require('node:fs');
const src=fs.readFileSync('apps/dashboard/tests/benchmarks/ta003-s3-perf-full-scale.ts','utf8');
const imports=src.slice(src.indexOf("import assert"),src.indexOf('const out=')).replaceAll("from '../helpers/","from '../../../apps/dashboard/tests/helpers/");
const begin=src.indexOf('  for(const file of readdirSync(migrations)');
const end=src.indexOf("  session=c.session('m16_bootstrap');",begin);
const prep=src.slice(begin,end);
if(begin<0||end<begin)throw Error('preparation source anchor missing');
const runner=imports+`
const out=resolve('.artifacts/agent/s3perf-small-n'),migrations=resolve('supabase/migrations');
const receipt=join(out,'measurement.json');
if(existsSync(receipt))throw Error('This small-N diagnostic has already started; never repeat automatically.');
if(existsSync(join(out,'run.json'))){const previous=JSON.parse(readFileSync(join(out,'run.json'),'utf8'));assert.match(previous.error,/3F000: schema/);assert.ok(!previous.events.some((s:string)=>s.includes('single EXPLAIN ANALYZE BUFFERS START')),'an executed volume must never be repeated');}
const record:any={authorization:'Carlos: push branch, no PR, no code change; S3C 250/500/1000/2000 once each, 60s, full EXPLAIN ANALYZE BUFFERS',source_head:'7ca468fb229d4af6a5de6503ea94687b9f4e2ace',status:'STARTED',samples:[],events:[],migration_sha256:createHash('sha256').update(readFileSync(join(migrations,perfMigration),'utf8').replaceAll('\\r\\n','\\n')).digest('hex')};
const save=()=>writeFileSync(receipt,JSON.stringify(record,null,2));
const note=(s:string)=>{console.log(s);record.events.push(new Date().toISOString()+' '+s);save();};
async function measure(size:number){
 const volume:any={size,status:'PREPARING'};record.samples.push(volume);save();
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s))note(s);},{horizon:'M17S7B'});
 let session:ReturnType<typeof c.session>|undefined;
 try{
${prep}
  await c.owner(readFileSync(join(migrations,perfMigration),'utf8'));
  session=c.session('m16_bootstrap');
  async function run(q:string){const r=await session!.run(q,65000);if(/ERROR:|FATAL:/.test(r.err))throw Error(r.err);return r;}
  await run(\`set timezone='UTC';set datestyle='ISO,YMD';set work_mem='16MB';set statement_timeout='60s';set track_io_timing=on;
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
   grant execute on function pg_temp.check_wire(jsonb,integer,numeric) to service_role;\`);
  const args={...c.principal(ctx.member),p_verified_session_iat:String(Math.floor(Date.now()/1000)-10),p_verified_session_exp:String(Math.floor(Date.now()/1000)+14400),p_effective_at:lit(at),p_recorded_cutoff:lit(at),p_page_size:'1000',p_acquisition_id:lit(randomUUID())};
  const query=\`set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(\$\{named(args)\}) wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,\$\{size\},extract(epoch from(ended-started_at))*1000) from finished;
   reset role;\`;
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
async function main(){for(const n of [250,500,1000,2000])await measure(n);record.status='COMPLETE';save();}
main().catch(e=>{record.status='ERROR_STOP';record.error=String(e.stack??e);save();console.error(record.status+': '+String(e.message??e).slice(0,1000));process.exitCode=2;});
`;
// Restore embedded template expressions generated in the collector source.
fs.writeFileSync('.artifacts/agent/s3perf-small-n/run.ts',runner.replaceAll('\\$\\{','${'));
