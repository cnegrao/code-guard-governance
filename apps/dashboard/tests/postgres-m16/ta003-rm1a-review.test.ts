import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {rm1aMigration} from '../helpers/ta003-rm1a-differential';
import {lit} from '../helpers/m16-governed-write-fixtures';
const dir=new URL('../../../../supabase/migrations/',import.meta.url);
const migration=readFileSync(new URL(rm1aMigration,dir),'utf8');
const result:any={status:'RUNNING',sha256_lf:createHash('sha256').update(migration.replaceAll('\r\n','\n')).digest('hex'),checks:[],allocation_samples:[]};
const save=()=>{const d=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(d,{recursive:true});writeFileSync(new URL('rm1a-review.json',d),JSON.stringify(result,null,2)+'\n');};

test('RM-1a adversarial corrections: legacy sets, one head block, lock order, history and digest guards',{timeout:600_000},async t=>{
 const c=await l14Cluster(m=>t.diagnostic(m),{horizon:'M17S7B'});t.after(()=>c.stop());save();
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<rm1aMigration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 const org=await c.newOrg(),other=await c.newOrg();
 const a=completeObjectFixture(org,'review-source','MCP_SERVER'),b=completeObjectFixture(org,'review-target','TOOL'),foreign=completeObjectFixture(other,'review-foreign','AGENT');
 await c.owner(a.sql+b.sql+foreign.sql);
 const mutate=async(tables:string[],body:string)=>{
  const disable=await c.owner(`select coalesce(string_agg(format('alter table %s disable rule %I;',ev_class::regclass,rulename),' '),'') from pg_rewrite where ev_class in (${tables.map(x=>lit('gov_repo.'+x)+'::regclass').join(',')}) and rulename<>'_RETURN'`);
  return c.sql(`begin;set local session_replication_role=replica;${disable}${body}${disable.replaceAll('disable rule','enable rule')}commit;`,'m16_bootstrap');
 };
 await mutate(['authorization_decisions','review_subjects'],`update gov_repo.authorization_decisions set subject_candidate_id=${lit(foreign.candidate)} where authorization_decision_id='auth-${a.label}';update gov_repo.review_subjects set source_external_id='legacy-wrong' where review_subject_id='review-${a.label}';
 insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,recorded_at,created_by_decision_id)
 values('legacy-bad-relationship','${org}','legacy-bad-state','EXPOSES',${lit(a.objectId)},'MCP_SERVER',${lit(b.objectId)},'TOOL',now(),now(),'decision-${a.label}');`);
 let legacyError='';await assert.rejects(c.owner(migration),error=>{legacyError=String(error);return /HUB_RM_LEGACY_VIOLATIONS/.test(legacyError);});
 for(const rule of ['REFERENCE_BINDING','RELATIONSHIP_DECISION','REVIEW_FINDING'])assert.match(legacyError,new RegExp('"'+rule+'": 1'));
 for(const value of [org,other,'legacy-wrong','legacy-bad-relationship'])assert.ok(!legacyError.includes(value),'legacy diagnostic discloses counts only');
 assert.equal(await c.owner("select to_regclass('gov_repo.hub_rm_node') is null"),'t','failed migration is atomic');
 result.legacy_counts={REFERENCE_BINDING:1,RELATIONSHIP_DECISION:1,REVIEW_FINDING:1};result.checks.push('I2_legacy_counts_atomic_abort');save();
 await mutate(['authorization_decisions','review_subjects','canonical_relationships'],`update gov_repo.authorization_decisions set subject_candidate_id=${lit(a.candidate)} where authorization_decision_id='auth-${a.label}';update gov_repo.review_subjects set source_external_id=${lit(a.externalId)} where review_subject_id='review-${a.label}';delete from gov_repo.canonical_relationships where relationship_id='legacy-bad-relationship';`);
 await c.owner(migration);
 await c.owner(`create table gov_repo.rm1a_head_probe(organisation_id uuid,old_seq bigint,new_seq bigint);
 create function gov_repo.rm1a_head_probe_fn() returns trigger language plpgsql as $$begin insert into gov_repo.rm1a_head_probe values(new.organisation_id,old.last_seq,new.last_seq);return new;end$$;
 create trigger rm1a_head_probe after update on gov_repo.hub_rm_ledger_head for each row execute function gov_repo.rm1a_head_probe_fn();`);
 const evidence=(o:string,label:string,n=1)=>`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash) select '${o}',${lit(label)}||i,'HASH_ONLY',clock_timestamp(),repeat('a',64),'1.0','{}',repeat('a',64) from generate_series(1,${n}) i;`;
 await c.owner(`begin;${evidence(org,'review-block-',1000)}commit;`);
 assert.equal(await c.owner(`select count(*) from gov_repo.rm1a_head_probe where organisation_id='${org}'`),'1');
 assert.equal(await c.owner(`select new_seq-old_seq from gov_repo.rm1a_head_probe where organisation_id='${org}'`),'1000');
 result.checks.push('I1_1000_real_source_events_one_head_update');save();
 const id=await c.owner(`select outbox_event_id from gov_repo.outbox_events where organisation_id='${org}' and payload->>'mappingId'='mapping-${a.label}'`);
 const versions=()=>c.owner(`select count(*) from gov_repo.hub_rm_node where organisation_id='${org}' and source_pk=jsonb_build_object('outbox_event_id',${lit(id)})`);
 const tuple=()=>c.owner(`select to_jsonb(x)::text from gov_repo.outbox_events x where outbox_event_id=${lit(id)}::uuid`);
 const prior=await versions(),beforeTuple=await tuple();
 await c.owner(`update gov_repo.outbox_events set delivery_attempts=delivery_attempts where outbox_event_id=${lit(id)}::uuid`);
 assert.equal(await tuple(),beforeTuple,'fixture really preserves the entire source tuple, including timestamps');
 assert.equal(await versions(),prior,'digest-identical UPDATE does not append');
 await c.owner(`update gov_repo.outbox_events set delivery_attempts=delivery_attempts+1 where outbox_event_id=${lit(id)}::uuid`);
 assert.equal(Number(await versions()),Number(prior)+1,'digest-changing UPDATE still appends');
 result.checks.push('MINOR_noop_digest_update');save();
 for(const table of ['hub_rm_ledger_head','hub_rm_node','hub_rm_edge','hub_rm_subject_member'])await assert.rejects(c.owner(`truncate gov_repo.${table} cascade`),/HUB_RM_APPEND_ONLY/);
 for(const table of ['hub_rm_edge','hub_rm_subject_member']){
  await assert.rejects(c.owner(`update gov_repo.${table} set ledger_seq=ledger_seq+1 where organisation_id='${org}'`),/HUB_RM_APPEND_ONLY/);
  await assert.rejects(c.owner(`delete from gov_repo.${table} where organisation_id='${org}'`),/HUB_RM_APPEND_ONLY/);
 }
 result.checks.push('MINOR_runtime_truncate_update_delete');save();
 const s=c.session('postgres'),z=c.session('postgres');t.after(()=>Promise.all([s.close(),z.close()]));
 const comments=await s.run(`select gov_repo.hub_rm_prepare_batch_v1();select count(*) from pg_class where relnamespace=pg_my_temp_schema() and relname like 'hub_rm_%' and obj_description(oid,'pg_class') is null;`);
 assert.equal(comments.err,'');assert.equal(comments.out.trim(),'0','private buffer relations, views, indexes and sequence have comments');
 const [lo,hi]=[org,other].sort();
 assert.equal((await s.run(`begin;${evidence(hi,'review-lock-a-hi')}${evidence(lo,'review-lock-a-lo')}`)).err,'');
 assert.equal((await z.run(`begin;${evidence(lo,'review-lock-b-lo')}${evidence(hi,'review-lock-b-hi')}`)).err,'');
 const commits=await Promise.all([s.run('commit;',10000),z.run('commit;',10000)]);assert.ok(commits.every(x=>x.err===''),JSON.stringify(commits));
 result.checks.push('I1_opposite_source_order_sorted_head_locks');save();
 const reversed=await s.run(`begin;${evidence(hi,'review-early-high')}set constraints gov_repo.hub_rm_project immediate;${evidence(lo,'review-early-lower')}commit;`);
 assert.match(reversed.err,/HUB_RM_LOCK_ORDER_RETRY/);await s.run('rollback;');
 result.checks.push('I1_early_drain_reverse_order_40001');save();
 for(const isolation of ['repeatable read','serializable']){
  assert.equal((await s.run(`begin isolation level ${isolation};select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}';${evidence(org,'review-isolation-'+isolation.replaceAll(' ','-'))}`)).err,'');
  await c.owner(evidence(org,'review-intervening-'+isolation.replaceAll(' ','-')));
  const commit=await s.run('commit;');assert.match(commit.err,/40001|could not serialize access/);await s.run('rollback;');
 }
 result.checks.push('MINOR_repeatable_read_serializable_40001');save();
 const hostile=c.session('service_role');t.after(()=>hostile.close());
 assert.equal((await hostile.run('create temp table hub_rm_events(x text);')).err,'');
 const planted=await hostile.run(evidence(org,'review-temp-hijack'));
 assert.match(planted.err,/HUB_RM_PRIVATE_BATCH_REQUIRED|already exists|permission denied/,'application-planted buffer fails closed');
 result.checks.push('I1_temp_buffer_spoof_rejected');save();
 if(process.env.RM1A_ALLOCATION_MEASURE==='1'){
  for(const count of [1000,10000])for(let repeat=0;repeat<3;repeat++){
   const o=await c.newOrg();
   const out=await s.run(`begin;
select extract(epoch from clock_timestamp()) AS started \\gset
with reserved as materialized(select gov_repo.hub_rm_next_v1('${o}',${count}) last_seq),slots as(select last_seq-${count}+row_number() over(order by i) seq from reserved cross join generate_series(1,${count}) i) select jsonb_build_object('count',count(*),'min',min(seq),'max',max(seq),'sum',sum(seq)) from slots;
commit;
select 'RM1A_ALLOCATION_MS:'||((extract(epoch from clock_timestamp())-:started)*1000)::text;`,30000);
   assert.equal(out.err,'',out.err);const ms=Number(out.out.match(/RM1A_ALLOCATION_MS:([0-9.]+)/)![1]);
   const stats=JSON.parse(out.out.split('\n').find(x=>x.startsWith('{'))!);assert.equal(stats.count,count);assert.equal(stats.min,1);assert.equal(stats.max,count);
   assert.equal(await c.owner(`select count(*) from gov_repo.rm1a_head_probe where organisation_id='${o}'`),'1');
   result.allocation_samples.push({count,repeat,ms,head_updates:1});save();
  }
  result.allocation_medians=[1000,10000].map(count=>({count,ms:result.allocation_samples.filter((x:any)=>x.count===count).map((x:any)=>x.ms).sort((a:number,b:number)=>a-b)[1]}));
  result.allocation_growth=result.allocation_medians[1].ms/result.allocation_medians[0].ms;
 }
 result.status='PASS';save();
});
