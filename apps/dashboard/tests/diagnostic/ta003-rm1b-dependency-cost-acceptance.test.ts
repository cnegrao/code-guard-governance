// Explicit cost gate only: outside normal dashboard/M16 globs and product code.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {l14Cluster,type L14Cluster} from '../helpers/m16-l14-fixtures';
import {producerCorpus,rm1aWriteProfiles,prepareRm1aWrite,runRm1aWrite} from '../helpers/ta003-rm1a-write-scenarios';
import {rm1aMigration} from '../helpers/ta003-rm1a-differential';
import {rm1bDependencyMigration} from '../helpers/ta003-rm1b-dependency-fixtures';
import {rm1aCostCriterion} from '../helpers/ta003-rm1a-cost-criterion';
const dir=new URL('../../../../supabase/migrations/',import.meta.url),artifact=new URL('../../../../.artifacts/agent/',import.meta.url);
const sql=readFileSync(new URL(rm1bDependencyMigration,dir),'utf8');
const sourceSql=readFileSync(new URL(rm1aMigration,dir),'utf8');
const sourceTables=[...sourceSql.matchAll(/CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo\.(\w+)/g)].map(m=>m[1]!);
const result:any={status:'RUNNING',sha256_lf:createHash('sha256').update(sql.replaceAll('\r\n','\n')).digest('hex'),track_functions:'all',samples:[],summary:[]};
const save=()=>{mkdirSync(artifact,{recursive:true});writeFileSync(new URL('rm1b-dependency-cost-acceptance.json',artifact),JSON.stringify(result,null,2)+'\n');};
test('RM-1b-dep DEC-COST-CRITERION: median3, human <=+50ms, discovery <=+10 percent OR <=+250ms',{timeout:1_200_000},async t=>{
 assert.equal(existsSync(new URL('rm1b-dependency-cost-acceptance.json',artifact)),false,'single cost matrix: retain the existing receipt, never silently retime');
 const clusters:Partial<Record<'baseline'|'current',L14Cluster>>={};save();const corpus=await producerCorpus();
 const get=async(version:'baseline'|'current')=>{
  if(clusters[version])return clusters[version]!;
  const c=await l14Cluster(m=>t.diagnostic(version+': '+m),{horizon:'M17S7B'});t.after(()=>c.stop());
  for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=rm1aMigration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
  if(version==='current')await c.owner(sql);
  await c.bootstrapSql("alter system set track_functions='all'");await c.bootstrapSql('select pg_reload_conf()');assert.equal(await c.owner('show track_functions'),'all');
  clusters[version]=c;return c;
 };
 const versions=['baseline','current'] as const;
 const census=(c:L14Cluster,org:string)=>c.owner(`select jsonb_build_object(${[...sourceTables,'discovery_findings','review_subject_evidence','review_audit_events'].map(table=>`'${table}',(select count(*) from gov_repo.${table} where organisation_id='${org}')`).join(',')})`).then(JSON.parse);
 for(const profile of rm1aWriteProfiles)for(let repeat=0;repeat<3;repeat++)for(let offset=0;offset<2;offset++){
  const version=versions[(offset+repeat)%2]!,c=await get(version),label=`accept_${version}_${profile.name}_${repeat}`;
  const scenario=await prepareRm1aWrite(c,corpus,profile,label),before=await census(c,scenario.org);await c.bootstrapSql('select pg_stat_reset()');
  const ms=await runRm1aWrite(c,scenario,label);
  const functions=JSON.parse(await c.owner("select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'calls',coalesce(s.calls,0),'total_ms',coalesce(s.total_time,0),'self_ms',coalesce(s.self_time,0)) order by p.proname),'[]') from pg_proc p left join pg_stat_user_functions s on s.funcid=p.oid where p.pronamespace='gov_repo'::regnamespace and p.proname like 'hub_rm_%'"));
  const after=await census(c,scenario.org),row_delta=Object.fromEntries(Object.keys(after).map(k=>[k,after[k]-before[k]]));
  result.samples.push({version,profile:profile.name,repeat,ms,business_rpcs:scenario.business,actor_sql_transactions:scenario.business+(profile.name==='human_decision'?2:3),row_delta,functions,measured_at:new Date().toISOString()});save();
 }
 const median=(values:number[])=>[...values].sort((a,b)=>a-b)[1]!;
 result.summary=rm1aWriteProfiles.map(p=>{
  const baseline=median(result.samples.filter((x:any)=>x.profile===p.name&&x.version==='baseline').map((x:any)=>x.ms)),current=median(result.samples.filter((x:any)=>x.profile===p.name&&x.version==='current').map((x:any)=>x.ms));
  return rm1aCostCriterion(p.name,baseline,current);
 });
 result.status=result.summary.every((x:any)=>x.passed)?'ACCEPTANCE_PASS':'STOP_COST_CRITERION';save();t.diagnostic(JSON.stringify(result.summary));
 for(const profile of rm1aWriteProfiles){const samples=result.samples.filter((x:any)=>x.profile===profile.name);for(const sample of samples)assert.deepEqual(sample.row_delta,samples[0].row_delta,'identical source row cardinalities across versions/repeats');}
 assert.ok(result.summary.every((x:any)=>x.passed),'STOP: new Carlos cost criterion failed; report without tuning/repeating the matrix');
});
