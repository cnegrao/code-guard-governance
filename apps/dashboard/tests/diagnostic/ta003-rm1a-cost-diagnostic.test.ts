// Diagnostic-only runner: never selected by the normal dashboard/M16 globs.
// No migration or function body is modified. auto_explain settings are local
// instrumentation in disposable clusters, after the primary timing pass.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,statSync,openSync,readSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {l14Cluster,type L14Cluster} from '../helpers/m16-l14-fixtures';
import {producerCorpus,provisionS3} from '../helpers/discovery-machine-s3-fixtures';
import {reviewedObjectKit,governedReconciliationArgs,named,lit} from '../helpers/m16-governed-write-fixtures';
import * as scanner from '../../../../packages/scanner/src/discovery/index';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const artifact=join(root,'.artifacts/agent/rm1a-diagnostic');mkdirSync(artifact,{recursive:true});
const migration='20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql';
const migrationDir=join(root,'supabase/migrations');
const oldSql=execFileSync('git',['show','9fd7d9fa16425014b94e9b8ee36872b99964b47a:supabase/migrations/'+migration],{cwd:root,encoding:'utf8',windowsHide:true});
// Historical diagnostic stays pinned after later allocator decisions change the file.
const currentSql=execFileSync('git',['show','57d6f194fe77c010fa06292a08f5c9fc0d59f3a8:supabase/migrations/'+migration],{cwd:root,encoding:'utf8',windowsHide:true});
const sourceTables=[...currentSql.matchAll(/CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo\.(\w+)/g)].map(m=>m[1]!).sort();
assert.equal(sourceTables.length,24);
const versions=['baseline','old','current'] as const;
type Version=typeof versions[number];
const profiles=[{name:'discovery_4',keys:4},{name:'discovery_52',keys:52},{name:'human_decision',keys:1}] as const;
const median=(n:number[])=>[...n].sort((a,b)=>a-b)[Math.floor(n.length/2)]!;
const resume=process.env.RM1A_DIAG_RESUME_TRACE==='1';
const state:any=resume?JSON.parse(readFileSync(join(artifact,'result.json'),'utf8')):{status:'RUNNING',started_at:new Date().toISOString(),head:'57d6f194fe77c010fa06292a08f5c9fc0d59f3a8',migration_sha256_lf:{old:createHash('sha256').update(oldSql.replaceAll('\r\n','\n')).digest('hex'),current:createHash('sha256').update(currentSql.replaceAll('\r\n','\n')).digest('hex')},primary:[],traces:[],digest:[],instrumentation:{track_functions:'all',primary_auto_explain:false,timing:'server clock_timestamp, includes autocommits, excludes provisioning and corpus'},clusters:[]};
if(resume){assert.equal(state.primary.length,27);state.trace_resume_at=new Date().toISOString();state.trace_harness_fix='Use superuser-configured role defaults for auto_explain; no function SET/SUSET parameter and no new app privilege. Preserve all 27 primary samples.';}
state.instrumentation.trace_auto_explain='Separate pass: nested analyze/timing JSON and root statement durations via privileged local role defaults; no function body/config modification';
const save=()=>writeFileSync(join(artifact,'result.json'),JSON.stringify(state,null,2)+'\n');
function jsonObject(text:string){const start=text.indexOf('{');if(start<0)return null;let depth=0,quoted=false,escape=false;for(let i=start;i<text.length;i++){const c=text[i];if(quoted){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){try{return JSON.parse(text.slice(start,i+1));}catch{return null;}}}return null;}
function tracePlans(log:string,label:string){const plans:any[]=[];for(const record of log.split(/^RM1A\|/m)){const [pid,application]=record.split('|');if(application!==label)continue;const duration=record.match(/duration:\s*([0-9.]+)\s*ms\s+plan:/);if(!duration)continue;const plan=jsonObject(record);if(plan)plans.push({pid:Number(pid),ms:Number(duration[1]),query:plan['Query Text'],plan:plan.Plan});}return plans;}
function rootDurations(log:string,label:string){const values:number[]=[];for(const record of log.split(/^RM1A\|/m)){if(record.split('|')[1]!==label)continue;const match=record.match(/duration:\s*([0-9.]+)\s*ms\s+statement:\s*(select\s+(?:to_json\(r\)\s+from\s+)?gov_repo\.(?:discovery_machine_|record_authorized_reconciliation_governed_v1)[\s\S]*)/i);if(match)values.push(Number(match[1]));}return {statements:values.length,total_ms:values.reduce((a,b)=>a+b,0)};}
function groupPlans(plans:any[]){const groups:Record<string,{calls:number;ms:number}>={};for(const p of plans){const q=String(p.query).trim();let category='other_sql';
 if(/^insert\s+into\s+(?:gov_repo\.hub_rm_node|pg_temp\.hub_rm_stage_node)\b/i.test(q))category=/pg_temp\.hub_rm_stage_node/i.test(q.split(/select|values/i)[0]!)?'insert_node_stage':'insert_node_durable';
 else if(/^insert\s+into\s+(?:gov_repo\.hub_rm_edge|pg_temp\.hub_rm_stage_edge)\b/i.test(q))category=/pg_temp\.hub_rm_stage_edge/i.test(q.split(/select|values/i)[0]!)?'insert_edge_stage':'insert_edge_durable';
 else if(/^insert\s+into\s+(?:gov_repo\.hub_rm_subject_member|pg_temp\.hub_rm_stage_member)\b/i.test(q))category=/pg_temp\.hub_rm_stage_member/i.test(q.split(/select|values/i)[0]!)?'insert_member_stage':'insert_member_durable';
 else if(/^with recursive members/i.test(q))category='recursive_members_insert';
 else if(/^select to_jsonb\(s\) from gov_repo\./i.test(q))category='ensure_dynamic_select';
 else if(/^update gov_repo\.hub_rm_ledger_head/i.test(q))category='allocator_head_update';
 else if(/^insert into gov_repo\.hub_rm_ledger_head/i.test(q))category='allocator_head_init';
 else if(/pg_class c/.test(q)&&/pg_my_temp_schema/.test(q))category='buffer_owner_acl_check';
 else if(/^insert into pg_temp\.hub_rm_events/i.test(q))category='event_queue_insert';
 else if(/^select \*\s+from pg_temp\.hub_rm_events/i.test(q))category='queue_scan';
 else if(/^select \* into v_prev|^select \* from (?:gov_repo\.hub_rm_node|pg_temp\.hub_rm_work_node)/i.test(q))category='previous_node_lookup';
 (groups[category]??={calls:0,ms:0}).calls++;groups[category]!.ms+=p.ms;
 }return groups;}

test('RM-1a diagnostic only: balanced same-harness old/current and function/SQL attribution',{timeout:1_700_000},async t=>{
 const clusters:Partial<Record<Version,{c:L14Cluster;log:string;body_hash:string}>>={};
 const corpus=await producerCorpus();
 const ensure=async(v:Version)=>{
  if(clusters[v])return clusters[v]!;
  const c=await l14Cluster(m=>t.diagnostic(v+': '+m),{horizon:'M17S7B'});t.after(()=>c.stop());
  for(const f of readdirSync(migrationDir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<migration).sort())await c.owner(readFileSync(join(migrationDir,f),'utf8'));
  if(v!=='baseline')await c.owner(v==='old'?oldSql:currentSql);
  await c.bootstrapSql("alter system set track_functions='all'");await c.bootstrapSql("alter system set log_line_prefix='RM1A|%p|%a|'");await c.bootstrapSql('select pg_reload_conf()');
  assert.equal(await c.owner('show track_functions'),'all');
  const data=await c.bootstrapSql('show data_directory'),log=join(dirname(data),'server.log');assert.ok(statSync(log).isFile());
  const body_hash=await c.owner("select coalesce(md5(string_agg(proname||':'||prosrc,'|' order by oid)),'none') from pg_proc where pronamespace='gov_repo'::regnamespace and proname like 'hub_rm_%'");
  const info={c,log,body_hash};clusters[v]=info;state.clusters.push({version:v,server:await c.owner('select version()'),body_hash});save();return info;
 };
 const census=(c:L14Cluster,org:string)=>c.owner(`select jsonb_build_object(${[...sourceTables,'discovery_findings','review_subject_evidence','review_audit_events'].map(table=>`${lit(table)},(select count(*) from gov_repo.${table} where organisation_id='${org}')`).join(',')})`).then(JSON.parse);
 async function caseRun(v:Version,profile:typeof profiles[number],repeat:number,trace:boolean){
  const {c,log,body_hash}=await ensure(v);const label=`rm1a_${trace?'trace':'primary'}_${v}_${profile.name}_${repeat}`;
  let org:string,role:string,commands:string[],business:number,expect:number;
  if(profile.name==='human_decision'){
   org=await c.newOrg();const actor=await c.mkUser(org,[c.adminRole]);const kit=reviewedObjectKit(org,label,'CERTIFIED');await c.owner(kit.sql);role='service_role';
   commands=[`select to_json(r) from gov_repo.record_authorized_reconciliation_governed_v1(${named({...c.principal(actor),...governedReconciliationArgs(label,org,kit,actor.id)})}) r;`];business=1;expect=1;
  }else{
   const pg={...c,login:(sql:string,r:string)=>c.sql(sql,r as never)};const m=await provisionS3(pg as never);org=m.org;role=m.role;
   const sorted=[...corpus.result.candidates].filter(x=>x.finding.candidateKind!=='RELATIONSHIP').sort((a,b)=>Number(a.finding.candidateKind==='DATA_ELEMENT')-Number(b.finding.candidateKind==='DATA_ELEMENT')).slice(0,profile.keys);assert.equal(sorted.length,profile.keys);
   commands=[`select gov_repo.discovery_machine_open_run_v1('${m.binding}','Acme/Producer-Fixtures','main','github','1.0','123','commit:${'a'.repeat(40)}','2026-10-02T12:00:00Z') AS opened \\gset`, `select (:'opened'::jsonb#>>'{provenance,run_id}') AS run \\gset`];
   for(const item of sorted){const normalized=scanner.normalizeObjectCandidate(item,{candidates:corpus.result.candidates});const candidate=normalized.status==='NORMALIZED'?normalized.candidate:null;const marker='__RM1A_RUN__';
    commands.push(`select gov_repo.discovery_machine_admit_observation_v1(:'run',${lit(JSON.stringify([item.evidence]))}::jsonb,replace(${lit(JSON.stringify({...item.assertion,runId:marker}))},${lit(marker)},:'run')::jsonb);`,
     `select gov_repo.discovery_machine_admit_finding_v1(:'run',${lit(JSON.stringify(item.finding))}::jsonb,${candidate?lit(JSON.stringify(candidate))+'::jsonb':'null'});`,
     `select gov_repo.discovery_machine_create_subject_v1(:'run',${lit(item.finding.findingId)});`);
   }
   const counts={artifactsScanned:corpus.files.size,findingsDetected:profile.keys,objectCandidates:profile.keys,relationshipCandidates:0,reviewSubjectsCreated:profile.keys,proposalsCreated:0,alreadyGoverned:0,itemFailures:0};
   commands.push(`select gov_repo.discovery_machine_complete_run_v1(:'run','SUCCEEDED',${lit(JSON.stringify(counts))}::jsonb,clock_timestamp(),null);`);business=profile.keys*3+2;expect=profile.keys*3+1;
  }
  if(trace){for(const [parameter,value]of [['session_preload_libraries','auto_explain'],['auto_explain.log_nested_statements','on'],['auto_explain.log_analyze','on'],['auto_explain.log_timing','on'],['auto_explain.log_format','json'],['auto_explain.log_min_duration','0'],['log_min_duration_statement','0']])await c.bootstrapSql(`alter role ${role} set ${parameter}=${lit(value!)}`);}
  const before=await census(c,org);
  await c.bootstrapSql('select pg_stat_reset()');
  const session=c.session(role as never);
  try{
   const setup=await session.run(`set application_name=${lit(label)};select pg_backend_pid();`);assert.equal(setup.err,'');
   const start=statSync(log).size;
   const out=await session.run([`select extract(epoch from clock_timestamp()) AS diag_start \\gset`,...commands,`select 'RM1A_DIAG_MS:'||((extract(epoch from clock_timestamp())-:diag_start)*1000)::text;`].join('\n'),240_000);assert.equal(out.err,'',out.err);
   const outcomes=out.out.split('\n').filter(x=>x.startsWith('{')).map(x=>JSON.parse(x));assert.equal(outcomes.length,expect);
   if(profile.name==='human_decision')assert.equal(outcomes[0].replay,false);else assert.ok(outcomes.every(x=>x.outcome==='APPLIED'));
   const ms=Number(out.out.match(/RM1A_DIAG_MS:([0-9.]+)/)![1]);
   await session.close();
   const functions=JSON.parse(await c.owner("select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'signature',p.oid::regprocedure::text,'calls',coalesce(s.calls,0),'total_ms',coalesce(s.total_time,0),'self_ms',coalesce(s.self_time,0)) order by p.proname),'[]') from pg_proc p left join pg_stat_user_functions s on s.funcid=p.oid where p.pronamespace='gov_repo'::regnamespace and p.proname like 'hub_rm_%'"));
   if(v!=='baseline')assert.ok(functions.some((x:any)=>x.calls>0),'function stats flushed by actor backend exit');
   const tableWrites=JSON.parse(await c.owner("select coalesce(jsonb_object_agg(relname,jsonb_build_object('inserted',n_tup_ins,'updated',n_tup_upd,'deleted',n_tup_del)),'{}') from pg_stat_user_tables where schemaname='gov_repo' and n_tup_ins+n_tup_upd+n_tup_del>0"));
   const after=await census(c,org),delta=Object.fromEntries(Object.keys(after).map(k=>[k,after[k]-before[k]]));
   const item:any={version:v,profile:profile.name,repeat,trace,ms,organisation:org,business_rpcs:business,actor_sql_transactions:business+(profile.name==='human_decision'?2:3),row_delta:delta,table_writes:tableWrites,functions,measured_at:new Date().toISOString()};
   if(trace){const fd=openSync(log,'r'),data=Buffer.alloc(statSync(log).size-start);try{readSync(fd,data,0,data.length,start);}finally{closeSync(fd);}const content=data.toString('utf8');const plans=tracePlans(content,label);assert.ok(plans.length>0,'auto_explain captured nested RM statements');item.plan_count=plans.length;item.sql_groups=groupPlans(plans);item.root_statements=rootDurations(content,label);assert.equal(item.root_statements.statements,business,'each business RPC committed once');
    item.business_functions=JSON.parse(await c.owner("select coalesce(jsonb_agg(jsonb_build_object('name',funcname,'calls',calls,'total_ms',total_time,'self_ms',self_time)),'[]') from pg_stat_user_functions where schemaname='gov_repo' and funcname in ('discovery_machine_open_run_v1','discovery_machine_admit_observation_v1','discovery_machine_admit_finding_v1','discovery_machine_create_subject_v1','discovery_machine_complete_run_v1','record_authorized_reconciliation_governed_v1')"));
    const byQuery=new Map<string,any>();for(const p of plans){const q=byQuery.get(p.query)??{query:p.query,calls:0,total_ms:0};q.calls++;q.total_ms+=p.ms;byQuery.set(p.query,q);}writeFileSync(join(artifact,label+'-queries.json'),JSON.stringify([...byQuery.values()],null,2)+'\n');state.traces.push(item);
   }else state.primary.push(item);
   save();t.diagnostic(JSON.stringify({version:v,profile:profile.name,repeat,trace,ms}));
   assert.equal(await c.owner("select coalesce(md5(string_agg(proname||':'||prosrc,'|' order by oid)),'none') from pg_proc where pronamespace='gov_repo'::regnamespace and proname like 'hub_rm_%'"),body_hash,'diagnostic never changes function bodies');
   return {item,org};
  }finally{await session.close();}
 }
 // Balanced version order for each repeat; fresh identities/rows/session in every sample.
 if(!resume)for(const profile of profiles)for(let repeat=0;repeat<3;repeat++)for(let offset=0;offset<3;offset++)await caseRun(versions[(offset+repeat)%3]!,profile,repeat,false);
 state.primary_summary=profiles.map(p=>{const byVersion=Object.fromEntries(versions.map(v=>[v,median(state.primary.filter((x:any)=>x.version===v&&x.profile===p.name).map((x:any)=>x.ms))]));return {profile:p.name,...byVersion,old_increment_ms:byVersion.old-byVersion.baseline,current_increment_ms:byVersion.current-byVersion.baseline,old_percent:100*(byVersion.old/byVersion.baseline-1),current_percent:100*(byVersion.current/byVersion.baseline-1)};});save();
 if(process.env.RM1A_DIAG_TRACE!=='0')for(const v of ['old','current'] as const){
  const {c}=await ensure(v);
  for(const profile of profiles)for(let repeat=0;repeat<3;repeat++){
   const {item,org}=await caseRun(v,profile,repeat,true);
   // Calibrate the unchanged digest expression separately; never patch it into a projector.
   const touched=sourceTables.filter(t=>item.table_writes[t]);
   const payloads=JSON.parse(await c.owner(`set timezone='UTC';select coalesce(jsonb_agg(payload),'[]') from (${touched.map(t=>`select to_jsonb(x) payload from gov_repo.${t} x where organisation_id='${org}'`).join(' union all ')}) q`));
   const s=c.session('postgres');try{
    assert.equal((await s.run(`create temp table rm1a_digest_input as select payload,encode(sha256(convert_to(payload::text,'UTF8')),'hex') stored from jsonb_array_elements(${lit(JSON.stringify(payloads))}::jsonb) p(payload);`)).err,'');
    const loops=Math.max(1,Math.ceil(30000/payloads.length));const samples:any={version:v,profile:profile.name,repeat,inputs:payloads.length,evaluations:payloads.length*loops};
    for(const [key,expression]of [['hash',"length(encode(sha256(convert_to(payload::text,'UTF8')),'hex'))"],['hash_compare',"(stored=encode(sha256(convert_to(payload::text,'UTF8')),'hex'))::integer"]]){
     const out=await s.run(`select extract(epoch from clock_timestamp()) AS hash_start \\gset
select sum(${expression}) from rm1a_digest_input cross join generate_series(1,${loops}) i;
select 'RM1A_HASH_MS:'||((extract(epoch from clock_timestamp())-:hash_start)*1000)::text;`,60000);assert.equal(out.err,'');samples[key+'_ms']=Number(out.out.match(/RM1A_HASH_MS:([0-9.]+)/)![1]);
    }state.digest.push(samples);save();
   }finally{await s.close();}
  }
 }
 for(const p of profiles){const rows=state.primary.filter((x:any)=>x.profile===p.name);for(const row of rows)assert.deepEqual(row.row_delta,rows[0].row_delta,'same input workload/row cardinalities in every version');}
 state.status='DIAGNOSTIC_COMPLETE_NOT_ACCEPTANCE';state.finished_at=new Date().toISOString();save();
});
