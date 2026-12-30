/** Completeness, not timing: independent isolated oracle inputs at real volume. */
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {setupRm0} from '../helpers/ta003-rm0-setup';
import {seedAdmittedRm0Volume} from '../helpers/ta003-rm0-volume';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {lit} from '../helpers/m16-governed-write-fixtures';
import {rm1aMigration} from '../helpers/ta003-rm1a-differential';
import {installRm1bDependency,dependencyClosureSql} from '../helpers/ta003-rm1b-dependency-fixtures';
const dir=new URL('../../../../supabase/migrations/',import.meta.url),out=new URL('../../../../.artifacts/agent/',import.meta.url);

test('RM-1b-dep volume: exact typical/largest/relationship/mapping closure sets in admitted 4k tenant',{timeout:900_000},async t=>{
 const c=await l14Cluster(s=>{if(/Real PG17|stopped/.test(s))t.diagnostic(s);},{horizon:'M17S7B'});t.after(()=>c.stop());
 for(const n of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<rm1aMigration).sort())await c.owner(readFileSync(new URL(n,dir),'utf8'));
 const {ctx,label,assignment}=await setupRm0(c);await seedAdmittedRm0Volume(c,ctx.org,label,assignment.stateId,4000);
 const source=JSON.parse(await c.owner(`select to_jsonb(x) from gov_repo.discovery_candidates x where organisation_id='${ctx.org}' and candidate_id='candidate:rm0-admitted-2000-version'`));assert.ok(source);
 const target=completeObjectFixture(ctx.org,'dep-volume-tool','TOOL');await c.owner(target.sql);
 await c.owner(`begin;
 insert into gov_repo.discovery_findings(organisation_id,finding_id,finding_nature,candidate_kind,source_connection_id,source_external_type,source_external_id,confidence,review_status,requires_review,creates_canonical_object,detected_at,acquisition_run_id,contract_version,envelope,envelope_hash)
 values('${ctx.org}','dep-volume-relation-finding','CANDIDATE','RELATIONSHIP',${lit(source.source_connection_id)},'source','relation',1,'ACCEPTED',true,false,now(),${lit(source.acquisition_run_id)},'1.0','{}',repeat('a',64));
 insert into gov_repo.discovery_candidates(organisation_id,candidate_id,candidate_kind,candidate_family,finding_id,source_connection_id,source_external_type,source_external_id,confidence,requires_reconciliation,relationship_type_code,source_endpoint,target_endpoint,acquisition_run_id,contract_version,envelope,envelope_hash)
 values('${ctx.org}','dep-volume-relation-candidate','RELATIONSHIP','RELATIONSHIP','dep-volume-relation-finding',${lit(source.source_connection_id)},'source','relation',1,true,'USES_TOOL',jsonb_build_object('referenceKind','CANDIDATE','candidateKind','AGENT_VERSION','candidateId',${lit(source.candidate_id)}),jsonb_build_object('referenceKind','CANDIDATE','candidateKind','TOOL','candidateId',${lit(target.candidate)}),${lit(source.acquisition_run_id)},'1.0','{}',repeat('a',64));
 insert into gov_repo.reconciliation_decisions(decision_id,organisation_id,family,outcome,candidate_kind,authority_kind,authority_reference,reason_code,decided_at,relationship_candidate_id,relationship_type_code,contract_version,envelope,envelope_hash)
 values('dep-volume-relation-decision','${ctx.org}','RELATIONSHIP','CREATE_NEW','RELATIONSHIP','HUMAN','fixture-admin','MANUAL_APPROVAL',now(),'dep-volume-relation-candidate','USES_TOOL','1.1','{"assertionIds":[],"evidenceIds":[]}',repeat('a',64));
 insert into gov_repo.canonical_relationships(relationship_id,organisation_id,relationship_state_id,relationship_type,source_canonical_object_id,source_kind,target_canonical_object_id,target_kind,valid_from,valid_to,recorded_at,created_by_decision_id)
 values('dep-volume-relation','${ctx.org}','dep-volume-relation-state','USES_TOOL','canonical-object:rm0-admitted-2000-version','AGENT_VERSION',${lit(target.objectId)},'TOOL',now(),now()+interval '1 hour',now(),'dep-volume-relation-decision');
 insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,actor_reference,subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
 values('dep-volume-relation-auth','${ctx.org}','fixture-admin','CANDIDATE','dep-volume-relation-candidate','CREATE_NEW','ALLOW',now(),'fixture');
 insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
 values('dep-volume-relation-inv','dep-volume-relation-cmd','fp','${ctx.org}','dep-volume-relation-auth','dep-volume-relation-decision','CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL');commit;`);
 await c.owner(readFileSync(new URL(rm1aMigration,dir),'utf8'));await installRm1bDependency(c);
 const at=await c.owner('select clock_timestamp()::text'),after=await c.owner(`select valid_to::text from gov_repo.canonical_relationships where organisation_id='${ctx.org}' and relationship_id='dep-volume-relation'`);
 const tables=[...readFileSync(new URL(rm1aMigration,dir),'utf8').matchAll(/WHEN 'gov_repo\.(\w+)'::regclass THEN RETURN '\{"pk"/g)].map(m=>m[1]!);
 const s=c.session('m16_bootstrap');t.after(()=>s.close());
 const run=async(sql:string)=>{const r=await s.run(sql+';',300_000);assert.equal(r.err,'',r.err);return r.out.trim();};
 await run("set client_min_messages=warning;set timezone='UTC';set work_mem='32MB';set jit=off");
 // Deterministic source-fixture identities, not candidate/model reachability,
 // select the independent oracle dataset. Exact quoted suffixes avoid -20000.
 const labels=['rm0-admitted-2000"','rm0-admitted-2000-version"','rm0-admitted-3000"','rm0-admitted-3000-version"','dep-volume-tool','dep-volume-relation'];
 for(const table of tables)await run(`create temp table r_${table} as select x.* from gov_repo.${table} x where x.organisation_id='${ctx.org}' and (${labels.map(label=>`strpos(to_jsonb(x)::text,${lit(label)})>0`).join(' or ')})`);
 const data:any={status:'RUNNING',keys:4000,reference:'physical source fixture subset selected independently by exact identifiers',comparisons:[]};mkdirSync(out,{recursive:true});
 const save=()=>writeFileSync(new URL('rm1b-dependency-volume.json',out),JSON.stringify(data,null,2)+'\n');save();
 for(const [label,subject,e]of [
  ['typical','OBJECT:canonical-object:rm0-admitted-3000',at],
  ['largest-with-mapping','OBJECT:canonical-object:rm0-admitted-2000-version',at],
  ['relationship','RELATIONSHIP:dep-volume-relation-state',at],
  ['largest-after-valid_to','OBJECT:canonical-object:rm0-admitted-2000-version',after],
  ['relationship-at-valid_to','RELATIONSHIP:dep-volume-relation-state',after],
 ] as const){
  const value=JSON.parse(await run(dependencyClosureSql(ctx.org,e,at,subject,'pg_temp.r_')));
  data.comparisons.push({label,subject,effective_at:e,recorded_cutoff:at,raw_nodes:value.raw_nodes,oracle_members:value.oracle.length,model_members:value.model.length});
  if(JSON.stringify(value.model)!==JSON.stringify(value.oracle)){data.status='STOP_CLOSURE_DIFFERENCE';data.difference=value;save();}
  assert.deepEqual(value.model,value.oracle,label);if(e===at)assert.ok(value.oracle.length>=13,label+' must be admitted nonempty');save();
 }
 data.status='PASS';save();t.diagnostic(JSON.stringify(data.comparisons));
});
