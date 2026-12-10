import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {l14Cluster,lastLine,type Actor} from '../helpers/m16-l14-fixtures';
import {lit,named} from '../helpers/m16-governed-write-fixtures';
import {readTenantRisk,TENANT_RISK_RPC,type TenantRiskTransport} from '../../../../packages/assurance-hub-contracts/src/tenant-risk';
import type {TenantInventoryRequest} from '../../../../packages/assurance-hub-contracts/src/tenant-inventory';
import {completeM17FixtureCluster,completeObjectFixture} from '../helpers/ta003-s3f-fixtures';
import {acceptanceKit} from '../helpers/m17-s6-acceptance-fixtures';
import {m17s5Kit} from '../helpers/m17-s5-fixtures';
import {s7dSnapshot} from '../helpers/m17-s7d-fixtures';
import {riskRows} from '../../../../packages/assurance-hub-contracts/src/tenant-risk-rows';

const migration='20261209202949_ta003_s3f_m17_risk_v1.sql';
const dir=fileURLToPath(new URL('../../../../supabase/migrations/',import.meta.url));
const sql=readFileSync(join(dir,migration),'utf8');
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const denied={type:'HUB_ACCESS_DENIED_V1',mode:'TENANT_ASSURANCE',state:'ACCESS_DENIED'};
test('TA-003-S3F PG17: tenant risk snapshot, unchanged L15 semantics, temporal UNKNOWN and private closure',{timeout:1_200_000},async t=>{
 const c=await l14Cluster(m=>t.diagnostic(m),{horizon:'M17S7B'});t.after(()=>c.stop());
 for(const n of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<migration).sort())await c.owner(readFileSync(join(dir,n),'utf8'));
 const catalog=()=>c.owner(`select jsonb_agg(to_jsonb(p) order by oid)::text from pg_proc p where pronamespace='gov_repo'::regnamespace and proname not like 'hub_m17_%_snapshot' and proname<>'hub_read_tenant_risk_v1'`);
 const before=await catalog();await c.owner(sql);assert.equal(await catalog(),before);
 const principal=(a:Actor)=>({organisationId:a.org,actorUserId:a.id,credentialEpoch:a.epoch,issuedAtSeconds:Math.floor(Date.now()/1000)-10,expiresAtSeconds:Math.floor(Date.now()/1000)+3600});
 const at=async():Promise<TenantInventoryRequest>=>{await c.owner('select pg_sleep(0.12)');const time=await c.owner(`select to_char((clock_timestamp()-interval '110 milliseconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);return {effective_at:time,recorded_cutoff:time,page_size:10};};
 const transport=(mutate:(v:any)=>any=v=>v):TenantRiskTransport=>({async rpc(name,args){return {data:mutate(JSON.parse(lastLine(await c.svc(`select gov_repo.${name}(${named(Object.fromEntries(Object.entries(args).map(([k,v])=>[k,typeof v==='number'?String(v):lit(v)])))})`)))),error:null};}});
 const org=await c.newOrg(),actor=await c.mkUser(org,[c.memberRole]);
 await t.test('empty remains UNKNOWN with all nine components incomplete in one request',async()=>{
  let calls=0;const base=transport();const result=await readTenantRisk({async rpc(n,a){calls++;return base.rpc(n,a);}},principal(actor),await at());
  assert.equal(result.type,'HUB_TENANT_RISK_V1');assert.equal(calls,1);
  if(result.type!=='HUB_TENANT_RISK_V1')return;
  assert.equal(result.complete,false);assert.equal(result.members.length,0);assert.equal(result.components.length,9);
  assert.ok(result.components.every(c=>!c.complete&&c.temporal_state==='UNKNOWN'));assert.equal(result.signals.authoritative,false);assert.equal(result.hypotheses.authoritative,false);
 });
 await t.test('forged, revoked, expired and cross-organization principals disclose only denial',async()=>{
  const r=await at(),other=await c.newOrg(),revoked=await c.mkUser(org,[c.memberRole]);
  await c.owner(`update gov_repo.governance_users set status='suspended' where user_id='${revoked.id}'`);
  for(const p of [{...principal(actor),actorUserId:randomUUID()},{...principal(actor),organisationId:other},{...principal(actor),expiresAtSeconds:1},principal(revoked)])assert.deepEqual(await readTenantRisk(transport(),p,r),denied);
 });
 await t.test('exact ACL: only outer RPC grants service_role; all seven stable helpers private',async()=>{
  const rows=JSON.parse(await c.owner(`select json_agg(json_build_object('name',proname,'volatility',provolatile,'definer',prosecdef,'acl',proacl::text,'app',has_function_privilege('service_role',oid,'EXECUTE'),'anon',has_function_privilege('anon',oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',oid,'EXECUTE'))) from pg_proc where pronamespace='gov_repo'::regnamespace and (proname like 'hub_m17_%_snapshot' or proname='hub_read_tenant_risk_v1')`));
  assert.equal(rows.length,8);for(const row of rows){assert.equal(row.anon,false);assert.equal(row.authenticated,false);assert.equal(row.app,row.name===TENANT_RISK_RPC);assert.equal(row.volatility,row.app?'v':'s');assert.equal(row.definer,row.app);assert.equal(row.acl,row.app?'{postgres=X/postgres,service_role=X/postgres}':'{postgres=X/postgres}');}
 });
 const fixture=completeM17FixtureCluster(c),a=await acceptanceKit(fixture),x=await a.setup();
 const residual=await a.residual(x,'s3f','AGENT'),accepted=await a.accept(x,'s3f',a.proposal(residual.stateId,residual.until));
 assert.equal(accepted.decided.outcome,'VALIDATED');
 const tk=await m17s5Kit(fixture),tx=await tk.setup(),tr=await tk.risk(tx,'s3f-treatment-risk'),treated=await tk.treat(tx,'s3f-treatment',tk.proposal(tx,tr.stateId));
 assert.equal(treated.decided.outcome,'VALIDATED');
 const acquire=async(actor:Actor,r:TenantInventoryRequest,mutate:(v:any)=>any=v=>v)=>readTenantRisk(transport(mutate),principal(actor),r);
 const raw=async(actor:Actor,r:TenantInventoryRequest)=>{let wire:any;await acquire(actor,r,v=>{wire=v;return v;});return wire;};
 const rehash=(v:any)=>{const p=JSON.parse(v.proof.payload);p.membership_digest=hash(v.pages.flatMap((p:any)=>p.members.map((m:any)=>m.digest)).join(''));v.proof.payload=JSON.stringify(p);v.proof.digest=hash(v.proof.payload);return v;};
 const request=await at();
 await t.test('populated risk, inherent v1/v2, residual, acceptance, lifecycle, overlay and treatment retain upstream results',async()=>{
  const history=await s7dSnapshot(c);
  for(const actor of [x.member,tx.member]){
   const wire=await raw(actor,request);assert.equal(wire.type,'HUB_TENANT_RISK_WIRE_V1');
   for(const item of wire.pages.flatMap((p:any)=>p.members)){const data=JSON.parse(item.payload);riskRows[data.read_id]!(data.upstream_row);}
   const result=await acquire(actor,request);assert.equal(result.type,'HUB_TENANT_RISK_V1');if(result.type!=='HUB_TENANT_RISK_V1')continue;
   assert.ok(result.members.length>0);assert.ok(result.members.every(m=>(m.temporal as any).state==='UNKNOWN'&&!(m.admission as any).complete));
   for(const item of result.members){
    const key=item.logical_key as Record<string,string>,read=item.read_id as string;
    const fn:Record<string,string>={'R-M17-RISK':'governed_risk_v1','R-M17-ASSESSMENT-V1':'risk_assessment_v1','R-M17-ASSESSMENT-V2':'risk_assessment_v2','R-M17-TREATMENT':'risk_treatment_v1','R-M17-ACCEPTANCE':'risk_acceptance_v1','R-M17-LIFECYCLE':'risk_projections_v1','R-M17-OVERLAY':'passport_risk_overlay_v1'};
    const selected=read==='R-M17-ACCEPTANCE'?['residual_assessment_state_id']:read==='R-M17-TREATMENT'?['governed_risk_state_id','treatment_option','treatment_ordinal_key']:read.includes('ASSESSMENT')?['governed_risk_state_id','assessment_basis']:read==='R-M17-OVERLAY'?['subject_canonical_kind','subject_canonical_object_id']:['subject_type','subject_canonical_kind','subject_canonical_object_id','subject_relationship_id','subject_relationship_state_id','scenario_definition_id'];
    const args={...c.principal(actor),...Object.fromEntries(selected.map(k=>['p_'+k,key[k]===null?'null':lit(key[k]!)])),p_effective_at:lit(request.effective_at),p_recorded_cutoff:lit(request.recorded_cutoff)};
    const original=JSON.parse(lastLine(await c.svc(`set timezone='UTC';select to_jsonb(r) from gov_repo.l15_read_${fn[read]}(${named(args)}) r`)));
    assert.deepEqual(item.upstream_row,original,read);
   }
  }
  assert.deepEqual(await s7dSnapshot(c),history,'reads never create assessments or any L15 governance history');
 });
 await t.test('no latest as-of: later assessment revisions and late support stay diagnostic UNKNOWN',async()=>{
  const prior=await acquire(x.member,request);assert.equal(prior.type,'HUB_TENANT_RISK_V1');
  const revoked=await a.k.k4.revokeAssessment(x,'s3f-revoke-inherent',residual.risk.stateId,residual.m,residual.inherent.stateId);
  const newer=await a.k.k4.assess(x,'s3f-new-inherent',a.k.k4.insufficient(residual.risk.stateId,residual.m,residual.until,{expectedCurrentStateId:revoked.stateId}));assert.ok(newer.stateId);
  await c.rejects(c.owner(`insert into gov_repo.l15_support_links(organisation_id,link_id,owner_kind,owner_governed_risk_artifact,owner_governed_risk_state_id,target_tag,target_discovery_evidence_id) values('${x.org}','${randomUUID()}','GOVERNED_RISK','STATE','${residual.risk.stateId}','DISCOVERY_EVIDENCE',${lit(x.evidence)})`),'GV010');
  const historical=await acquire(x.member,request);assert.equal(historical.type,'HUB_TENANT_RISK_V1');if(historical.type!=='HUB_TENANT_RISK_V1')return;
  const v1=historical.members.find(m=>m.read_id==='R-M17-ASSESSMENT-V1'&&(m.logical_key as any).governed_risk_state_id===residual.risk.stateId)!;
  assert.equal((v1.upstream_row as any).state_id,residual.inherent.stateId);assert.equal((v1.admission as any).complete,false);
  assert.ok(!JSON.stringify(historical.members).includes(newer.stateId));
 });
 await t.test('tampered proofs, missing pages, forged keys and non-authoritative component promotion release no members',async()=>{
  const mutations=[(v:any)=>{v.proof.digest='0'.repeat(64);return v;},(v:any)=>{v.pages.pop();return v;},
   (v:any)=>{const p=JSON.parse(v.proof.payload);p.components[0].complete=true;v.proof.payload=JSON.stringify(p);v.proof.digest=hash(v.proof.payload);return v;},
   (v:any)=>{const p=JSON.parse(v.proof.payload);p.components[8].temporal_state='PROVEN';v.proof.payload=JSON.stringify(p);v.proof.digest=hash(v.proof.payload);return v;},
   (v:any)=>{const m=v.pages[0].members[0],d=JSON.parse(m.payload);d.logical_key.subject_canonical_object_id='foreign';m.payload=JSON.stringify(d);m.digest=hash(m.payload);return rehash(v);},
   (v:any)=>{const m=v.pages[0].members[0],d=JSON.parse(m.payload);d.upstream_row.score=100;m.payload=JSON.stringify(d);m.digest=hash(m.payload);return rehash(v);},
   (v:any)=>{const m=v.pages.flatMap((p:any)=>p.members).find((m:any)=>JSON.parse(m.payload).read_id==='R-M17-LIFECYCLE'),d=JSON.parse(m.payload);d.upstream_row.governed_risk_state_id=randomUUID();m.payload=JSON.stringify(d);m.digest=hash(m.payload);return rehash(v);},
   (v:any)=>{const m=v.pages.flatMap((p:any)=>p.members).find((m:any)=>{const d=JSON.parse(m.payload);return d.read_id==='R-M17-OVERLAY'&&d.upstream_row.items.length;}),d=JSON.parse(m.payload);d.upstream_row.items[0].subjectCanonicalObjectId='foreign';m.payload=JSON.stringify(d);m.digest=hash(m.payload);return rehash(v);}];
  for(const mutate of mutations){const r=await acquire(x.member,request,mutate);assert.equal(r.type,'HUB_TENANT_RISK_UNKNOWN_V1');assert.ok(!('members'in r));assert.ok(!('support'in r));}
 });
 await t.test('preflight and acquisition reject volatility drift in direct and transitive resolvers',async()=>{
  const preflight=sql.split('DO $preflight$')[1]!.split('END $preflight$;')[0]!;
  for(const name of ['l15_residual_dependency_cause_v1','l15_risk_scenario_definition_valid_state_v1','frame_identity']){
   const sig=await c.owner(`select oid::regprocedure::text from pg_proc where pronamespace='gov_repo'::regnamespace and proname='${name}'`);
   await c.rejects(c.owner(`begin;alter function ${sig} volatile;DO $preflight$${preflight}END $preflight$;rollback;`),'55000');
   const r=await c.owner(`begin;alter function ${sig} volatile;select gov_repo.${TENANT_RISK_RPC}(${named({...c.principal(x.member),p_effective_at:lit(request.effective_at),p_recorded_cutoff:lit(request.recorded_cutoff),p_page_size:'10',p_acquisition_id:lit(randomUUID())})});rollback;`);
   assert.ok(r.includes('HUB_TENANT_RISK_UNKNOWN_V1'));
  }
 });
 await t.test('volume: exact production key discovery and as-of kernel visits one risk per key across 5000 revisions',async()=>{
  const start=sql.indexOf('risk_subjects AS MATERIALIZED ('),end=sql.indexOf('  ), assessment_results AS MATERIALIZED (',start);
  assert.ok(start>0&&end>start);const kernel=sql.slice(start,end)+')';
  const columns=JSON.parse(await c.owner(`select json_agg(attname order by attnum) from pg_attribute where attrelid='gov_repo.l15_governed_risk_states'::regclass and attnum>0 and not attisdropped and attgenerated=''`)) as string[];
  const unique=await c.owner(`select conname from pg_constraint where conrelid='gov_repo.l15_governed_risk_states'::regclass and pg_get_constraintdef(oid)='UNIQUE (organisation_id, governance_decision_id)'`);assert.ok(unique);
  const query=`WITH roots AS MATERIALIZED (select * from gov_repo.canonical_objects where organisation_id='${x.org}'),relations AS MATERIALIZED (select * from gov_repo.canonical_relationships where organisation_id='${x.org}'),${kernel}
   select (select count(*) from risk_keys) keys,(select count(*) from risk_results) resolutions,(select count(*) from risk_history) admitted`;
  const bound=query.replaceAll('p_verified_organisation_id',`'${x.org}'::uuid`).replaceAll('p_verified_actor_user_id',`'${x.member.id}'::uuid`).replaceAll('p_verified_session_iat','1::bigint').replaceAll('p_verified_session_exp','2147483647::bigint').replaceAll('p_verified_credential_epoch',`${lit(x.member.epoch)}::timestamptz`).replaceAll('p_effective_at',`${lit(request.effective_at)}::timestamptz`).replaceAll('p_recorded_cutoff',`${lit(request.recorded_cutoff)}::timestamptz`);
  const plans:any[]=[];
  for(const size of [1000,5000]){
   // Rollback-only synthetic volume history: original envelope reused to isolate read complexity;
   // no governance acceptance is claimed for these generated rows and no production guard is weakened.
   const result=await c.owner(`begin;alter table gov_repo.l15_governed_risk_states disable trigger user;
    alter table gov_repo.l15_governed_risk_states drop constraint ${unique};
    insert into gov_repo.l15_governed_risk_states(${columns.join(',')})
    select ${columns.map(n=>`v.${n}`).join(',')} from gov_repo.l15_governed_risk_states s cross join generate_series(1,${size}) i
    cross join lateral jsonb_populate_record(null::gov_repo.l15_governed_risk_states,to_jsonb(s)||jsonb_build_object('state_id',md5('s3f-volume-'||i)::uuid,'predecessor_state_id',case when i=1 then s.state_id else md5('s3f-volume-'||(i-1))::uuid end)) v
    where s.organisation_id='${x.org}' and s.state_id='${residual.risk.stateId}' order by i;
    analyze gov_repo.l15_governed_risk_states;
    set local statement_timeout='10s';set local work_mem='4MB';explain(analyze,buffers,format json) ${bound};rollback;`);
   const plan=JSON.parse(result)[0];plans.push(plan);
   const artifacts=fileURLToPath(new URL('../../../../.artifacts/agent/',import.meta.url));mkdirSync(artifacts,{recursive:true});writeFileSync(join(artifacts,`s3f-volume-${size}.json`),JSON.stringify(plan,null,2));
   t.diagnostic(`risk key/as-of kernel ${size} revisions: ${plan['Execution Time']}ms; shared hits ${plan.Plan['Shared Hit Blocks']}; temp blocks ${plan.Plan['Temp Written Blocks']}`);
   assert.ok(plan['Execution Time']<10000);assert.ok(plan.Plan['Temp Written Blocks']<=size*4,'spill bounded linearly with input');
   const nodes:any[]=[];const walk=(p:any)=>{nodes.push(p);for(const child of p.Plans??[])walk(child);};walk(plan.Plan);
   assert.equal(nodes.find(n=>n['Subplan Name']==='CTE risk_results')?.['Actual Rows'],1,'one original resolver call per logical key');
   assert.ok(nodes.filter(n=>n['Function Name']==='hub_m17_governed_risk_v1_snapshot').every(n=>n['Actual Loops']===1));
  }
  assert.ok(plans[1]['Execution Time']<plans[0]['Execution Time']*12+100,'5x input cannot show quadratic/cubic expansion');
 });
 const sessions:ReturnType<typeof c.session>[]=[];
 const session=(role:'postgres'|'service_role'|'m16_bootstrap')=>{const s=c.session(role);sessions.push(s);return s;};
 t.after(async()=>{for(const s of sessions)await s.close();});
 const monitor=session('m16_bootstrap');
 const pid=async(s:ReturnType<typeof c.session>)=>{const r=await s.run('select pg_backend_pid();');assert.equal(r.err,'');return r.out.trim();};
 const call=(actor:Actor,r:TenantInventoryRequest,override:Record<string,string>={})=>`select gov_repo.${TENANT_RISK_RPC}(${named({...c.principal(actor),p_effective_at:lit(r.effective_at),p_recorded_cutoff:lit(r.recorded_cutoff),p_page_size:'10',p_acquisition_id:lit(randomUUID()),...override})});`;
 const blocked=async(reader:string,writer:string)=>{for(let i=0;i<400;i++){const r=await monitor.run(`select coalesce((select wait_event_type from pg_stat_activity where pid=${reader}),'')||':'||(pg_blocking_pids(${reader}) @> array[${writer}])::text;`);assert.equal(r.err,'');if(r.out.trim()==='Lock:true')return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('real database lock wait required');};
 await t.test('READ COMMITTED only and expiry after acquisition wait is denied before release',async()=>{
  assert.deepEqual(JSON.parse(lastLine(await c.svc(`begin isolation level repeatable read;${call(x.member,request)}rollback;`))),denied);
  const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader);
  try{assert.equal((await writer.run('begin;lock table gov_repo.l15_support_links in access exclusive mode;')).err,'');
   const pending=reader.run(call(x.member,request,{p_verified_session_exp:String(Math.floor(Date.now()/1000)+2)}));await blocked(rp,wp);
   await new Promise(resolve=>setTimeout(resolve,2200));await writer.run('commit;');const result=await pending;assert.equal(result.err,'');assert.deepEqual(JSON.parse(lastLine(result.out)),denied);
  }finally{await writer.run('rollback;');}
 });
 await t.test('one instruction snapshot spans S3A-E and private M17 reads across a committed write within cutoff',async()=>{
  const writer=session('postgres'),reader=session('service_role'),wp=await pid(writer),rp=await pid(reader),pending=completeObjectFixture(x.org,'s3f-concurrent','MODEL');
  try{
   assert.equal((await writer.run(`begin;lock table gov_repo.l15_support_links in access exclusive mode;${pending.sql}`)).err,'');
   const r=await at(),reading=reader.run(call(x.member,r));await blocked(rp,wp);await writer.run('commit;');
   const result=await reading;assert.equal(result.err,'');const wire=JSON.parse(lastLine(result.out));assert.equal(wire.type,'HUB_TENANT_RISK_WIRE_V1');
   const proof=JSON.parse(wire.proof.payload),m16=JSON.parse(wire.m16.proof.payload),fields=JSON.parse(wire.m16.fields.proof.payload);
   assert.equal(proof.database_snapshot,m16.database_snapshot);assert.equal(proof.database_snapshot,fields.database_snapshot);
   assert.ok(!JSON.stringify(wire.m16.fields.pages).includes(pending.objectId));
   const later=await raw(x.member,r);assert.ok(JSON.stringify(later.m16.fields.pages).includes(pending.objectId),'same cutoff, new snapshot observes the committed row');
  }finally{await writer.run('rollback;');}
 });
});
