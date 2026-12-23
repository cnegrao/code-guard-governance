import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {l14Cluster,lastLine} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {producerCorpus,provisionS3} from '../helpers/discovery-machine-s3-fixtures';
import * as scanner from '../../../../packages/scanner/src/discovery/index';
import {lit} from '../helpers/m16-governed-write-fixtures';
import {rm1aGraphSql} from '../helpers/ta003-rm1a-differential';
const migration='20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql';
const dir=new URL('../../../../supabase/migrations/',import.meta.url);
const receipt=new URL('../../../../.artifacts/agent/rm1a-local.json',import.meta.url);
const result:any={status:'RUNNING',migration,sha256_lf:createHash('sha256').update(readFileSync(new URL(migration,dir),'utf8').replaceAll('\r\n','\n')).digest('hex'),checks:[],measurements:[]};
const save=()=>{mkdirSync(new URL('../../../../.artifacts/agent/',import.meta.url),{recursive:true});writeFileSync(receipt,JSON.stringify(result,null,2)+'\n');};

test('RM-1a PG17: immutable bitemporal source projections, rollback, deferred ledger and write cost',{timeout:1_200_000},async t=>{
 const c=await l14Cluster(m=>t.diagnostic(m),{horizon:'M17S7B'});t.after(()=>c.stop());save();
 const check=async(title:string,body:()=>Promise<void>)=>{
  let failure:unknown;
  await t.test(title,async()=>{try{await body();}catch(error){
   failure=error;if(!String(result.status).startsWith('STOP_'))result.status='FOCUSED_FAIL';result.failed_check=title;save();throw error;
  }});
  if(failure)throw failure;
 };
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<migration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 const sessions:ReturnType<typeof c.session>[]=[];
 const session=(role:string)=>{const s=c.session(role as Parameters<typeof c.session>[0]);sessions.push(s);return s;};
 t.after(async()=>{for(const s of sessions)await s.close();});
 const readerSql=()=>c.owner(`select pg_get_functiondef('gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)'::regprocedure)`);
 const prior=await readerSql();
 const corpus=process.env.RM1A_MEASURE==='1'?await producerCorpus():null;
 const measure=async(phase:'baseline'|'projection')=>{
  assert.ok(corpus);
  const sizes=[4,52];
  for(const size of sizes)for(let repeat=0;repeat<3;repeat++){
   const pg={...c,login:(sql:string,role:string)=>c.sql(sql,role as Parameters<typeof c.sql>[1])};
   const m=await provisionS3(pg as never);
   const s=session(m.role);
   const sorted=[...corpus.result.candidates].filter(x=>x.finding.candidateKind!=='RELATIONSHIP')
    .sort((a,b)=>Number(a.finding.candidateKind==='DATA_ELEMENT')-Number(b.finding.candidateKind==='DATA_ELEMENT')).slice(0,size);
   assert.equal(sorted.length,size);
   const statements=[`select extract(epoch from clock_timestamp()) AS rm1a_start \\gset`,
    `select gov_repo.discovery_machine_open_run_v1('${m.binding}','Acme/Producer-Fixtures','main','github','1.0','123','commit:${'a'.repeat(40)}','2026-10-02T12:00:00Z') AS opened \\gset`,
    `select (:'opened'::jsonb#>>'{provenance,run_id}') AS run \\gset`];
   for(const item of sorted){
    const normalized=scanner.normalizeObjectCandidate(item,{candidates:corpus.result.candidates});
    const candidate=normalized.status==='NORMALIZED'?normalized.candidate:null;
    const marker='__RM1A_RUN__';
    const assertion=JSON.stringify({...item.assertion,runId:marker});
    statements.push(`select gov_repo.discovery_machine_admit_observation_v1(:'run',${lit(JSON.stringify([item.evidence]))}::jsonb,replace(${lit(assertion)},${lit(marker)},:'run')::jsonb);`);
    statements.push(`select gov_repo.discovery_machine_admit_finding_v1(:'run',${lit(JSON.stringify(item.finding))}::jsonb,${candidate?lit(JSON.stringify(candidate))+'::jsonb':'null'});`);
    statements.push(`select gov_repo.discovery_machine_create_subject_v1(:'run',${lit(item.finding.findingId)});`);
   }
   const counts={artifactsScanned:corpus.files.size,findingsDetected:size,objectCandidates:size,relationshipCandidates:0,reviewSubjectsCreated:size,proposalsCreated:0,alreadyGoverned:0,itemFailures:0};
   statements.push(`select gov_repo.discovery_machine_complete_run_v1(:'run','SUCCEEDED',${lit(JSON.stringify(counts))}::jsonb,clock_timestamp(),null);`,
    `select 'RM1A_MS:'||((extract(epoch from clock_timestamp())-:rm1a_start)*1000)::text;`);
   const out=await s.run(statements.join('\n'),180_000);assert.equal(out.err,'',out.err);
   const outcomes=out.out.split('\n').filter(l=>l.startsWith('{')).map(l=>JSON.parse(l));
   assert.equal(outcomes.length,size*3+1);assert.ok(outcomes.every(x=>x.outcome==='APPLIED'),JSON.stringify(outcomes.filter(x=>x.outcome!=='APPLIED')));
   const ms=Number(out.out.match(/RM1A_MS:([0-9.]+)/)![1]);
   result.measurements.push({phase,keys:size,repeat,ms,organisation:m.org,login_role:m.role,commands:size*3+2});save();
   await s.close();sessions.splice(sessions.indexOf(s),1);
  }
 };
 // Baseline is measured with the complete governed production write path before
 // the migration. Both phases use real LOGIN roles, fresh orgs and fresh rows.
 if(corpus)await measure('baseline');
 const org=await c.newOrg(),object=completeObjectFixture(org,'rm1a-backfill','AGENT');await c.owner(object.sql);
 await c.owner(readFileSync(new URL(migration,dir),'utf8'));
 assert.equal(await readerSql(),prior,'installed S3C reader byte-identical');
 await check('private catalogue, comments, source-owned coordinates and BACKFILL are intact',async()=>{
  const stats=JSON.parse(await c.owner(`select jsonb_build_object('tables',(select count(*) from pg_class where relnamespace='gov_repo'::regnamespace and relname in ('hub_rm_ledger_head','hub_rm_node','hub_rm_edge','hub_rm_subject_member') and relrowsecurity and relowner='postgres'::regrole),'policies',(select count(*) from pg_policies where schemaname='gov_repo' and tablename like 'hub_rm_%'),'admission',to_regclass('gov_repo.hub_rm_node_admission'),'triggers',(select count(*) from pg_trigger where tgname='hub_rm_project' and tgdeferrable and tginitdeferred))`));
  assert.deepEqual(stats,{tables:4,policies:0,admission:null,triggers:24});
  for(const role of ['anon','authenticated','service_role'])for(const table of ['hub_rm_ledger_head','hub_rm_node','hub_rm_edge','hub_rm_subject_member'])assert.equal(await c.owner(`select has_table_privilege('${role}','gov_repo.${table}','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')`),'f');
  assert.equal(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and receipt_basis<>'BACKFILL'`),'0');
  assert.equal(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and record_type='JUNCTION' and (valid_from is not null or valid_to is not null or decided_at is not null or source_recorded_at is not null or source_created_at is not null)`),'0');
  const noComments=await c.owner(`select count(*) from pg_class t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped where t.relnamespace='gov_repo'::regnamespace and t.relname in ('hub_rm_ledger_head','hub_rm_node','hub_rm_edge','hub_rm_subject_member') and col_description(t.oid,a.attnum) is null`);assert.equal(noComments,'0');
  result.checks.push('catalogue_comments_backfill');save();
 });
 await check('head guards, history guards and role permissions reject prohibited mutations',async()=>{
  const other=await c.newOrg();
  for(const sql of [`update gov_repo.hub_rm_ledger_head set organisation_id='${other}' where organisation_id='${org}'`,`update gov_repo.hub_rm_ledger_head set last_seq=last_seq-1 where organisation_id='${org}'`,`delete from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`,`update gov_repo.hub_rm_node set state_digest=repeat('f',64) where organisation_id='${org}'`])await assert.rejects(c.owner(sql),/23514|55000/);
  for(const role of ['anon','authenticated','service_role'])await assert.rejects(c.sql(`update gov_repo.hub_rm_ledger_head set last_seq=last_seq+1 where organisation_id='${org}'`,role as 'anon'),/42501/);
  await assert.rejects(c.owner(`update gov_repo.hub_rm_ledger_head set last_seq=last_seq+1 where organisation_id='${org}'`),/42501/);
  result.checks.push('head_history_acl_guards');save();
 });
 const evidence=(o:string,id:string)=>`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash) values('${o}',${lit(id)},'HASH_ONLY',clock_timestamp(),repeat('a',64),'1.0','{}',repeat('a',64));`;
 await check('source rollback leaves no node, edge, membership or counter allocation',async()=>{
  const before=await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`);
  await assert.rejects(c.owner(`begin;${evidence(org,'rm1a-rollback')} select 1/0; commit;`),/22012/);
  assert.equal(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and source_pk->>'evidence_id'='rm1a-rollback'`),'0');
  assert.equal(await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`),before);
  result.checks.push('rollback');save();
 });
 await check('same-organisation bodies finish before ledger locks; reverse commit order controls sequence',async()=>{
  const a=session('postgres'),b=session('postgres');
  const before=await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`);
  const bodies=await Promise.all([a.run(`begin;${evidence(org,'rm1a-concurrent-a')}`),b.run(`begin;${evidence(org,'rm1a-concurrent-b')}`)]);
  assert.ok(bodies.every(x=>x.err===''),JSON.stringify(bodies));
  assert.equal(await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`),before);
  assert.equal((await b.run('commit;')).err,'');assert.equal((await a.run('commit;')).err,'');
  const ordered=JSON.parse(await c.owner(`select jsonb_agg(source_pk->>'evidence_id' order by ledger_seq) from gov_repo.hub_rm_node where organisation_id='${org}' and source_pk->>'evidence_id' in ('rm1a-concurrent-a','rm1a-concurrent-b')`));
  assert.deepEqual(ordered,['rm1a-concurrent-b','rm1a-concurrent-a']);result.checks.push('deferred_same_org_commit_order');save();
 });
 await check('UPDATE appends an exact NEW version and retains the prior source image',async()=>{
  const before=Number(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and source_table='gov_repo.acquisition_runs'::regclass`));
  await c.owner(`update gov_repo.acquisition_runs set artifacts_scanned=artifacts_scanned+1 where organisation_id='${org}'`);
  assert.equal(Number(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and source_table='gov_repo.acquisition_runs'::regclass`)),before+1);
  assert.equal(await c.owner(`select count(distinct state_digest) from gov_repo.hub_rm_node where organisation_id='${org}' and source_table='gov_repo.acquisition_runs'::regclass`),'2');
  result.checks.push('update_append');save();
 });
 await check('head held during commit does not block another organisation or the body of the same organisation',async()=>{
  const other=await c.newOrg(),monitor=session('postgres'),a=session('postgres'),b=session('postgres'),independent=session('postgres');
  await c.owner(`create function gov_repo.rm1a_test_pause() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $p$ begin
   if new.evidence_id='rm1a-pause-commit' then perform pg_advisory_lock(831104); perform pg_advisory_unlock(831104);
   elsif new.evidence_id='rm1a-deferred-failure' then raise exception 'RM1A_DEFERRED_SOURCE_FAILURE' using errcode='23514'; end if; return null; end $p$;
   revoke all on function gov_repo.rm1a_test_pause() from public,anon,authenticated,service_role;
   comment on function gov_repo.rm1a_test_pause() is 'Test-only deferred commit barrier and failure injection; never a production projection path.';
   create constraint trigger zz_rm1a_test_pause after insert on gov_repo.discovery_evidence deferrable initially deferred for each row execute function gov_repo.rm1a_test_pause();
   comment on trigger zz_rm1a_test_pause on gov_repo.discovery_evidence is 'Test-only barrier after the real deferred projection; injects no source metadata.';`);
  let committingA:Promise<{out:string;err:string}>|undefined,committingB:Promise<{out:string;err:string}>|undefined;
  try{
   const pa=(await a.run('select pg_backend_pid();')).out.trim(),pb=(await b.run('select pg_backend_pid();')).out.trim();
   assert.match(pa,/^\d+$/);assert.match(pb,/^\d+$/);
   assert.equal((await monitor.run('select pg_advisory_lock(831104);')).err,'');
   assert.equal((await a.run(`begin;${evidence(org,'rm1a-pause-commit')}`)).err,'');
   committingA=a.run('commit;');
   let paused=false;
   for(let i=0;i<100;i++){const probe=await monitor.run(`select wait_event='advisory' from pg_stat_activity where pid=${pa};`);assert.equal(probe.err,'');if(probe.out.trim()==='t'){paused=true;break;}}
   assert.ok(paused,'first transaction is really paused inside commit after projecting its node');
   assert.equal((await b.run(`begin;${evidence(org,'rm1a-body-while-head-locked')}`,3000)).err,'','source body must not acquire the locked model head');
   committingB=b.run('commit;');
   let waiting=false;
   for(let i=0;i<100;i++){const probe=await monitor.run(`select pg_blocking_pids(${pb}) @> array[${pa}];`);assert.equal(probe.err,'');if(probe.out.trim()==='t'){waiting=true;break;}}
   assert.ok(waiting,'second commit waits for the same-organisation head');
   assert.equal((await independent.run(`begin;${evidence(other,'rm1a-other-org')} commit;`,3000)).err,'','different organisation commits while the first remains blocked');
   assert.equal(await c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${other}'`),'1');
   assert.equal((await monitor.run('select pg_advisory_unlock(831104);')).err,'');
   assert.equal((await committingA).err,'');assert.equal((await committingB).err,'');
   const keys=JSON.parse(await c.owner(`select jsonb_agg(source_pk->>'evidence_id' order by ledger_seq) from gov_repo.hub_rm_node where organisation_id='${org}' and source_pk->>'evidence_id' in ('rm1a-pause-commit','rm1a-body-while-head-locked')`));
   assert.deepEqual(keys,['rm1a-pause-commit','rm1a-body-while-head-locked']);
   const state=()=>c.owner(`select jsonb_build_object('head',(select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'),'nodes',(select count(*) from gov_repo.hub_rm_node where organisation_id='${org}'),'edges',(select count(*) from gov_repo.hub_rm_edge where organisation_id='${org}'),'members',(select count(*) from gov_repo.hub_rm_subject_member where organisation_id='${org}'))`);
   const before=await state(),rolledBack=completeObjectFixture(org,'rm1a-rollback-at-commit','MODEL');
   await assert.rejects(c.owner(`begin;${rolledBack.sql}${evidence(org,'rm1a-deferred-failure')}commit;`),/RM1A_DEFERRED_SOURCE_FAILURE/);
   assert.equal(await state(),before,'source commit failure rolls back partially projected nodes, edges, memberships and head');
   assert.equal(await c.owner(`select count(*) from gov_repo.canonical_objects where canonical_object_id=${lit(rolledBack.objectId)}`),'0');
   result.checks.push('same_org_commit_lock_only','different_org_independent_commit','deferred_failure_atomic_rollback');save();
  }finally{
   await monitor.run('select pg_advisory_unlock_all();');
   if(committingA)await committingA;if(committingB)await committingB;
   await c.owner('drop trigger zz_rm1a_test_pause on gov_repo.discovery_evidence;drop function gov_repo.rm1a_test_pause();');
  }
 });
 const graphs:any[]=[];
 const graph=async(o:string,e:string,r:string,label:string)=>{
  const v=JSON.parse(await c.owner("SET timezone='UTC';"+rm1aGraphSql(o,e,r)));
  graphs.push({label,org:o,effective_at:e,recorded_cutoff:r,nodes:v.oracle_nodes.length,edges:v.oracle_edges.length});
  if(JSON.stringify(v.oracle_nodes)!==JSON.stringify(v.model_nodes)||JSON.stringify(v.oracle_edges)!==JSON.stringify(v.model_edges)){
   result.status='STOP_GRAPH_DIFFERENTIAL';result.graph_difference={label,...v};save();
  }
  assert.deepEqual(v.model_nodes,v.oracle_nodes,label+' node identities');assert.deepEqual(v.model_edges,v.oracle_edges,label+' admission edge identities');return v;
 };
 const profile=(o:string,label:string)=>{
  const parent=completeObjectFixture(o,label+'-parent','AGENT'),version=completeObjectFixture(o,label+'-version','AGENT_VERSION',parent.objectId);
  const source=`${parent.sql}${version.sql}
   insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
   values('${o}','proposal-${label}',${lit(version.candidate)},'sha256','1',repeat('b',64),'1.0');
   insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
   values('${o}',${lit(version.objectId)},'proposal-${label}','sha256','1',repeat('b',64));
   insert into gov_repo.agent_version_technical_profile_materializations values('application-${label}','${o}',${lit(version.objectId)},'proposal-${label}','APPLIED',now(),now());`;
  const additions=[
   `insert into gov_repo.agent_version_technical_profile_field_assertions values('${o}',${lit(version.objectId)},'behaviorFingerprint',${lit(parent.assertion)});`,
   `insert into gov_repo.agent_version_technical_profile_field_evidence values('${o}',${lit(version.objectId)},'behaviorFingerprint',${lit(parent.evidence)});`,
   `insert into gov_repo.agent_version_technical_profile_proposal_field_assertions values('${o}','proposal-${label}','behaviorFingerprint',${lit(parent.assertion)});`,
   `insert into gov_repo.agent_version_technical_profile_proposal_field_evidence values('${o}','proposal-${label}','behaviorFingerprint',${lit(parent.evidence)});`,
  ];return {parent,version,source,additions};
 };
 await check('all 24 arrival permutations of profile/proposal support yield the same filtered graph',async()=>{
  const permute=(a:number[]):number[][]=>a.length?a.flatMap((v,i)=>permute(a.filter((_,j)=>j!==i)).map(p=>[v,...p])):[[]];
  let expected:string|undefined;
  for(const [i,order]of permute([0,1,2,3]).entries()){
   const o=await c.newOrg(),label='rm1a-permutation-'+String(i).padStart(2,'0'),f=profile(o,label);
   await c.owner(`begin;${f.source}commit;`);
   for(const n of order)await c.owner(f.additions[n]!);
   const now=await c.owner('select clock_timestamp()::text'),v=await graph(o,now,now,'arrival_'+order.join(''));
   const normalized=JSON.stringify({nodes:v.model_nodes,edges:v.model_edges}).replaceAll(label,'rm1a-permutation-XX');
   if(expected===undefined)expected=normalized;else assert.equal(normalized,expected,'only the isolated fixture namespace is normalized');
  }
  result.checks.push('24_arrival_permutations');result.graphs=graphs;save();
 });
 await check('conflict 002 fixture: fixed recording cutoff and two effective cuts produce the oracle graphs',async()=>{
  const o=await c.newOrg(),f=profile(o,'rm1a-two-effective'),future=await c.owner(`select (clock_timestamp()+interval '4 seconds')::text`);
  // Only the AGENT_VERSION decision/mapping become effective later. Every source
  // tuple and projection exists before the fixed recording cutoff.
  let v=f.version.sql;
  const d0=v.indexOf('insert into gov_repo.reconciliation_decisions'),d1=v.indexOf(';',d0),m0=v.indexOf('insert into gov_repo.canonical_normalized_object_mappings'),m1=v.indexOf(';',m0);
  assert.ok(d0>=0&&m0>=0);
  v=v.slice(0,m0)+v.slice(m0,m1).replaceAll('now()',lit(future)+'::timestamptz')+v.slice(m1);
  v=v.slice(0,d0)+v.slice(d0,d1).replaceAll('now()',lit(future)+'::timestamptz')+v.slice(d1);
  const tail=f.source.slice(f.parent.sql.length+f.version.sql.length);
  await c.owner(`begin;${f.parent.sql}${v}${tail}${f.additions.join('\n')}commit;`);
  const cut=await c.owner('select clock_timestamp()::text'),early=await c.owner('select clock_timestamp()::text');
  await c.owner(`select pg_sleep(greatest(0,extract(epoch from (${lit(future)}::timestamptz-clock_timestamp())))+0.2)`);
  const late=await c.owner('select clock_timestamp()::text');
  const a=await graph(o,early,cut,'conflict_002_early'),b=await graph(o,late,cut,'conflict_002_late');
  assert.ok(a.model_nodes.length<b.model_nodes.length);assert.ok(a.model_edges.length<b.model_edges.length);
  result.checks.push('conflict_002_bitemporal_graph');result.graphs=graphs;save();
 });
 await check('recording cutoffs and validity start/end are inclusive/exclusive exactly like S3C',async()=>{
  const o=await c.newOrg(),s=completeObjectFixture(o,'rm1a-window-source','MCP_SERVER'),z=completeObjectFixture(o,'rm1a-window-target','TOOL');
  await c.owner(s.sql.replaceAll('now()',"'2026-12-01T00:00:00Z'::timestamptz")+z.sql.replaceAll('now()',"'2026-12-01T00:00:00Z'::timestamptz"));
  await c.owner(`begin;
   insert into gov_repo.discovery_findings(organisation_id,finding_id,finding_nature,candidate_kind,source_connection_id,source_external_type,source_external_id,confidence,review_status,requires_review,creates_canonical_object,detected_at,acquisition_run_id,contract_version,envelope,envelope_hash)
   values('${o}','rm1a-window-finding','CANDIDATE','RELATIONSHIP',${lit(s.connection)},'source','relation',1,'ACCEPTED',true,false,now(),'run-${s.label}','1.0','{}',repeat('a',64));
   insert into gov_repo.discovery_candidates(organisation_id,candidate_id,candidate_kind,candidate_family,finding_id,source_connection_id,source_external_type,source_external_id,confidence,requires_reconciliation,relationship_type_code,source_endpoint,target_endpoint,acquisition_run_id,contract_version,envelope,envelope_hash)
   values('${o}','rm1a-window-candidate','RELATIONSHIP','RELATIONSHIP','rm1a-window-finding',${lit(s.connection)},'source','relation',1,true,'EXPOSES',jsonb_build_object('referenceKind','CANDIDATE','candidateKind','MCP_SERVER','candidateId',${lit(s.candidate)}),jsonb_build_object('referenceKind','CANDIDATE','candidateKind','TOOL','candidateId',${lit(z.candidate)}),'run-${s.label}','1.0','{}',repeat('a',64));
   insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,authority_kind,authority_reference,reason_code,decided_at,relationship_candidate_id,relationship_type_code,contract_version,envelope,envelope_hash)
   values('rm1a-window-decision','${o}','RELATIONSHIP','CREATE_NEW','RELATIONSHIP','HUMAN','fixture-admin','MANUAL_APPROVAL','2026-12-10T00:00:00Z','rm1a-window-candidate','EXPOSES','1.1','{"assertionIds":[],"evidenceIds":[]}',repeat('a',64));
   insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,valid_to,recorded_at,created_by_decision_id)
   values('rm1a-window-rel','${o}','rm1a-window-state','EXPOSES',${lit(s.objectId)},'MCP_SERVER',${lit(z.objectId)},'TOOL','2026-12-10T00:00:00Z','2026-12-11T00:00:00Z',now(),'rm1a-window-decision');commit;`);
  assert.equal(await c.owner(`select node_key from gov_repo.hub_rm_node where organisation_id='${o}' and record_type='RELATIONSHIP'`),'RELATIONSHIP:rm1a-window-rel:v1','relationship projection identity is its source PK, independently of the wire state identity');
  const cut=await c.owner('select clock_timestamp()::text');
  const cuts=['2026-12-09T23:59:59.999Z','2026-12-10T00:00:00Z','2026-12-10T12:00:00Z','2026-12-10T23:59:59.999Z','2026-12-11T00:00:00Z','2026-12-12T00:00:00Z'];
  for(const [i,e]of cuts.entries()){
   const v=await graph(o,e,cut,'validity_'+i);
   assert.equal(v.model_nodes.some((n:string[])=>n[0]==='RELATIONSHIP:rm1a-window-state'),i>=1&&i<=3);
   const old=await graph(o,e,'2026-11-01T00:00:00Z','recording_before_'+i);assert.equal(old.model_nodes.length,0);
  }
  result.checks.push('valid_from_valid_to_recorded_matrix');result.graphs=graphs;save();
 });
 if(corpus){
  await measure('projection');
  result.cost=[4,52].map(keys=>{
   const median=(phase:string)=>result.measurements.filter((x:any)=>x.keys===keys&&x.phase===phase).map((x:any)=>x.ms).sort((a:number,b:number)=>a-b)[1];
   const baseline=median('baseline'),projection=median('projection');return {keys,baseline_ms:baseline,projection_ms:projection,increase_percent:(projection/baseline-1)*100};
  });
  result.status=result.cost.some((x:any)=>x.increase_percent>50)?'STOP_WRITE_COST_OVER_50_PERCENT':'FOCUSED_PASS';save();
  t.diagnostic(JSON.stringify(result.cost));
  assert.ok(result.cost.every((x:any)=>x.increase_percent<=50),'STOP: measured governed write overhead exceeds +50%; report without tuning or repeating matrix');
 }else{result.status='FOCUSED_PASS';save();}
});
