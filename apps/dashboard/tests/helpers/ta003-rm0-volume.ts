// Test fixture adapted from preserved S3-PERF candidate 386c25d; no production SQL imported.
import assert from 'node:assert/strict';
import type {L14Cluster} from './m16-l14-fixtures';
import {lit} from './m16-governed-write-fixtures';

/** Administrator-generated capacity data in the owned disposable PG17 only.
 * Clone complete graph provenance, decision/support sets, M16 and field lineage;
 * never substitute a partial canonical_objects-only seed for an admitted read.
 * This is a read-capacity fixture, not evidence of new human governance decisions.
 */
export async function seedAdmittedRm0Volume(c:L14Cluster,org:string,label:string,stateId:string,size:number,start=1){
 assert.ok(Number.isInteger(size)&&size>0&&size<=20000);
 const state=JSON.parse(await c.owner(`select to_jsonb(g)||jsonb_build_object('proposal_id',d.proposal_id) from gov_repo.l14_fact_states g
 join gov_repo.l14_governance_decisions d using(organisation_id,governance_decision_id) where g.organisation_id=${lit(org)} and fact_state_id=${lit(stateId)}::uuid`));
 assert.ok(state?.proposal_id&&state.authorization_decision_id&&state.governance_decision_id);
 const graph=['discovery_evidence','acquisition_runs','discovery_findings','discovery_candidates','source_assertions','reconciliation_decisions','canonical_objects','canonical_normalized_object_mappings','source_assertion_evidence','reconciliation_decision_assertions','reconciliation_decision_evidence','review_subjects','authorization_decisions','reconciliation_invocations','materialization_operations','outbox_events'];
 const typed=['l14_proposals','l14_responsibility_assignment_proposals','l14_authorization_decisions','l14_authorization_decision_roles','l14_authorization_decision_rules','l14_governance_decisions','l14_fact_states','l14_responsibility_assignment_states'];
 const fields=['agent_version_technical_profile_proposals','agent_version_technical_profiles','agent_version_technical_profile_materializations','execution_source_snapshots','execution_source_heads','execution_source_facts','execution_field_policies','execution_field_policy_heads','execution_field_decisions','execution_field_states'];
 graph.push(...fields);
 const tables=[...graph,...typed],rows:Record<string,any[]>={},cols:Record<string,string[]>={};
 for(const table of tables){
  let predicate=`organisation_id=${lit(org)}`;
  if(graph.includes(table))predicate+=` and strpos(to_jsonb(t)::text,${lit(label)})>0`;
  else if(table==='l14_fact_states'||table==='l14_responsibility_assignment_states')predicate+=` and fact_state_id=${lit(stateId)}::uuid`;
  else if(table==='l14_governance_decisions')predicate+=` and governance_decision_id=${lit(state.governance_decision_id)}::uuid`;
  else if(table.includes('authorization_decision'))predicate+=` and authorization_decision_id=${lit(state.authorization_decision_id)}::uuid`;
  else predicate+=` and proposal_id=${lit(state.proposal_id)}::uuid`;
  rows[table]=JSON.parse(await c.owner(`select coalesce(json_agg(to_jsonb(t)),'[]') from gov_repo.${table} t where ${predicate}`));
  const metadata=JSON.parse(await c.owner(`select json_agg(json_build_object('name',a.attname,'type',a.atttypid::regtype::text,'generated',a.attgenerated,'identity',a.attidentity,'default',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='gov_repo.${table}'::regclass and a.attnum>0 and not a.attisdropped`));
  cols[table]=metadata.filter((m:any)=>!m.generated&&!m.identity&&!String(m.default).startsWith('nextval(')).map((m:any)=>m.name);
 }
 for(const table of [...graph.filter(t=>!t.startsWith('reconciliation_decision_')), 'l14_proposals','l14_responsibility_assignment_proposals','l14_authorization_decisions','l14_governance_decisions','l14_fact_states'])assert.ok(rows[table]!.length,table+' complete template');
 const replacements:[string,string][]=[
  [label,`'rm0-admitted-'||i`],
  [stateId,`md5('rm0-admitted-state-'||i)::uuid::text`],
  [state.proposal_id,`md5('rm0-admitted-proposal-'||i)::uuid::text`],
  [state.authorization_decision_id,`md5('rm0-admitted-auth-'||i)::uuid::text`],
  [state.governance_decision_id,`md5('rm0-admitted-decision-'||i)::uuid::text`],
 ];
 const commands=[...new Set(typed.flatMap(t=>rows[t]!.map(r=>r.command_id)).filter(Boolean))];
 commands.forEach((id,index)=>replacements.push([id,`'rm0-admitted-command-${index}-'||i`]));
 function translated(row:string){let q=row+'::text';for(const [from,to] of replacements)q=`replace(${q},${lit(from)},(${to}))`;return '('+q+')::jsonb';}
 function insert(table:string,extra="'{}'::jsonb",live=false){
  if(!rows[table]!.length)return '';
  let value=translated('s.row');
  if(cols[table]!.includes('envelope_hash')&&cols[table]!.includes('envelope'))extra+=`||jsonb_build_object('envelope_hash',encode(sha256(convert_to((${value}->'envelope')::text,'UTF8')),'hex'))`;
  if(table==='outbox_events'){
   extra+=`||jsonb_build_object('payload_hash',encode(sha256(convert_to((${value}->'payload')::text,'UTF8')),'hex'))`;
   if(cols[table]!.includes('outbox_event_id'))extra+=`||jsonb_build_object('outbox_event_id',md5('rm0-admitted-event-'||i||':'||(s.row->>'outbox_event_id'))::uuid)`;
  }
  if(live)extra+=`||jsonb_build_object('proposal_id',md5('rm0-admitted-live-'||i||'-'||j)::uuid)`;
  return `insert into gov_repo.${table}(${cols[table]!.join(',')}) select ${cols[table]!.map(n=>'v.'+n).join(',')} from jsonb_array_elements(${lit(JSON.stringify(rows[table]))}::jsonb) s(row) cross join generate_series(${start},${size}) i ${live?'cross join generate_series(1,2) j':''} cross join lateral jsonb_populate_record(null::gov_repo.${table},${value}||${extra}) v;`;
 }
 const triggers=JSON.parse(await c.owner(`select json_agg(json_build_object('table',c.relname,'name',t.tgname,'enabled',t.tgenabled)) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='gov_repo'::regnamespace and c.relname in (${tables.map(lit).join(',')})`));
 const disable=tables.map(t=>`alter table gov_repo.${t} disable trigger all;`).join('\n');
 const restore=triggers.map((t:any)=>`alter table gov_repo.${t.table} ${t.enabled==='D'?'disable':t.enabled==='A'?'enable always':t.enabled==='R'?'enable replica':'enable'} trigger "${t.name.replaceAll('"','""')}";`).join('\n');
 const session=c.session('m16_bootstrap');
 try{
  const result=await session.run('begin;'+disable+tables.map(t=>insert(t)).join('\n')+insert('l14_proposals',"'{}'::jsonb",true)+insert('l14_responsibility_assignment_proposals',"'{}'::jsonb",true)+restore+'commit;',300000);
  assert.ok(!/ERROR:|FATAL:/.test(result.err),result.err);
  for(const table of tables){const r=await session.run(`vacuum(analyze) gov_repo.${table};`);assert.equal(r.err,'');}
 }finally{await session.close();}
 return {size,subjectPrefix:'canonical-object:rm0-admitted-',statePrefix:'rm0-admitted-state-',tables,templateStateId:stateId};
}
