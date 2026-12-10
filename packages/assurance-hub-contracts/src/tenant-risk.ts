/** S3F: one authorized database acquisition. In-memory parser reuse does not issue another RPC. */
import {createHash} from 'node:crypto';
import {readTenantM16,type TenantM16Transport} from './tenant-m16.ts';
import {normalizeTenantPrincipal,type TenantInventoryPrincipal,type TenantInventoryRequest} from './tenant-inventory.ts';
import {array,digest,enumeration,integer,literal,nullable,object,requireContract,text,type Schema} from './schema.ts';
import {riskRows} from './tenant-risk-rows.ts';

export const TENANT_RISK_RPC='hub_read_tenant_risk_v1';
export const TENANT_RISK_READ_BINDINGS=Object.freeze(['R-M17-RISK','R-M17-ASSESSMENT-V1','R-M17-ASSESSMENT-V2','R-M17-TREATMENT','R-M17-ACCEPTANCE','R-M17-LIFECYCLE','R-M17-OVERLAY','R-M17-SIGNALS','R-M17-HYPOTHESES'] as const);
export interface TenantRiskTransport {rpc(name:typeof TENANT_RISK_RPC,args:Readonly<Record<string,string|number>>):Promise<{data:unknown;error:unknown}>}
const hash=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const payload:Schema<string>=v=>{requireContract(typeof v==='string');return v;};
const raw:Schema<unknown>=v=>v;
const component=object({component:enumeration(TENANT_RISK_READ_BINDINGS),complete:literal(false),temporal_state:literal('UNKNOWN'),reason_codes:array(text,1)});
const proofSchema=object({base_proof_digest:digest,database_snapshot:text,resolver_version:literal('TA003_S3F_V1'),resolver_digest:digest,private_resolvers_digest:digest,membership_digest:digest,components:array(component,9)});
const wire=object({type:literal('HUB_TENANT_RISK_WIRE_V1'),proof:object({payload,digest}),m16:raw,pages:array(object({page:integer,members:array(object({key:payload,payload,digest}),1)}))});
const rowData=object({read_id:enumeration(TENANT_RISK_READ_BINDINGS.slice(0,7)),logical_key:raw,upstream_row:raw});
const subject={subject_type:enumeration(['CANONICAL_OBJECT','RELATIONSHIP_STATE']),subject_canonical_kind:nullable(text),subject_canonical_object_id:nullable(text),subject_relationship_id:nullable(text),subject_relationship_state_id:nullable(text),scenario_definition_id:text};
const state={governed_risk_state_id:text};
const keys:Readonly<Record<string,Schema<Readonly<Record<string,unknown>>>>>=Object.freeze({
 'R-M17-RISK':object(subject),'R-M17-LIFECYCLE':object(subject),
 'R-M17-ASSESSMENT-V1':object({...subject,...state,assessment_basis:literal('INHERENT')}),
 'R-M17-ASSESSMENT-V2':object({...subject,...state,assessment_basis:enumeration(['INHERENT','RESIDUAL'])}),
 'R-M17-TREATMENT':object({...subject,...state,treatment_option:enumeration(['MITIGATE','AVOID','TRANSFER']),treatment_ordinal_key:text}),
 'R-M17-ACCEPTANCE':object({...subject,...state,residual_assessment_state_id:text}),
 'R-M17-OVERLAY':object({subject_canonical_kind:enumeration(['AGENT','AGENT_VERSION']),subject_canonical_object_id:text}),
});
const diagnostic=Object.freeze({state:'UNKNOWN' as const,complete:false as const,proof_basis:null,effective_from:null,recorded_at:null,reason_codes:Object.freeze(['TEMPORAL_PROOF_UNAVAILABLE']),basis:'DATABASE_SNAPSHOT_ONLY' as const});
const unknown=()=>Object.freeze({type:'HUB_TENANT_RISK_UNKNOWN_V1' as const,snapshot:Object.freeze({state:'UNKNOWN' as const,reason_codes:Object.freeze(['RISK_ACQUISITION_UNPROVEN'])})});
function instant(v:unknown){requireContract(typeof v==='string');const m=/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:\+00(?::00)?|Z)$/.exec(v);requireContract(m);return `${m[1]}T${m[2]}.${(m[3]??'').padEnd(6,'0')}Z`;}
// PostgreSQL jsonb has deterministic byte-length then binary-key order. Reconstruct from parsed keys.
function sqlJson(v:unknown):string {
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(sqlJson).join(', ')+']';
 return '{'+Object.entries(v).sort(([a],[b])=>Buffer.byteLength(a)-Buffer.byteLength(b)||Buffer.compare(Buffer.from(a),Buffer.from(b))).map(([k,x])=>JSON.stringify(k)+': '+sqlJson(x)).join(', ')+'}';
}
export async function readTenantRisk(transport:TenantRiskTransport,principal:TenantInventoryPrincipal,request:TenantInventoryRequest){
 try{
  principal=normalizeTenantPrincipal(principal);let acquired:ReturnType<typeof wire>|undefined;
  const replay:TenantM16Transport={async rpc(_name,args){const r=await transport.rpc(TENANT_RISK_RPC,args);
   if(r.error)return r;if(r.data&&typeof r.data==='object'&&'type'in r.data&&r.data.type==='HUB_ACCESS_DENIED_V1')return r;
   acquired=wire(r.data);return {data:acquired.m16,error:null};}};
  const base=await readTenantM16(replay,principal,request);
  if(base.type==='HUB_ACCESS_DENIED_V1')return base;
  if(base.type!=='HUB_TENANT_M16_V1'||!acquired)return unknown();
  const v=acquired;requireContract(hash(v.proof.payload)===v.proof.digest);const proof=proofSchema(JSON.parse(v.proof.payload));
  requireContract(proof.base_proof_digest===base.snapshot.attestation_ref.digest&&proof.database_snapshot===base.snapshot.database_snapshot);
  requireContract(JSON.stringify(proof.components.map(c=>c.component))===JSON.stringify(TENANT_RISK_READ_BINDINGS));
  proof.components.forEach(c=>requireContract(JSON.stringify(c.reason_codes)===JSON.stringify([c.component==='R-M17-SIGNALS'||c.component==='R-M17-HYPOTHESES'?'AS_OF_CONTRACT_UNAVAILABLE':'TEMPORAL_PROOF_UNAVAILABLE'])));
  const objects=new Map(base.support.members.filter(m=>m.record_type==='OBJECT').map(m=>[m.record_id,m.metadata.kind]));
  const relations=new Map(base.support.members.filter(m=>m.record_type==='RELATIONSHIP').map(m=>[m.record_id,m.metadata.relationship_id]));
  const digests:string[]=[],members:Readonly<Record<string,unknown>>[]=[];let previous:string|null=null;
  for(const [i,page]of v.pages.entries()){
   requireContract(page.page===i&&page.members.length<=request.page_size&&(i===v.pages.length-1||page.members.length===request.page_size));
   for(const item of page.members){
    requireContract(hash(item.payload)===item.digest&&(previous===null||Buffer.compare(Buffer.from(previous),Buffer.from(item.key))<0));previous=item.key;digests.push(item.digest);
    const data=rowData(JSON.parse(item.payload)),key=keys[data.read_id]!(data.logical_key),r=riskRows[data.read_id]!(data.upstream_row);
    requireContract(item.key===data.read_id+':'+sqlJson(key));
    if(key.subject_type==='RELATIONSHIP_STATE')requireContract(key.subject_canonical_kind===null&&key.subject_canonical_object_id===null&&typeof key.subject_relationship_state_id==='string'&&relations.get(key.subject_relationship_state_id)===key.subject_relationship_id);
    else requireContract(typeof key.subject_canonical_object_id==='string'&&objects.get(key.subject_canonical_object_id)===key.subject_canonical_kind&&(data.read_id==='R-M17-OVERLAY'||key.subject_relationship_id===null&&key.subject_relationship_state_id===null));
    requireContract(instant(r.effective_at)===request.effective_at&&instant(r.recorded_cutoff)===request.recorded_cutoff);
    if(data.read_id==='R-M17-ASSESSMENT-V1')requireContract(r.governed_risk_state_id===key.governed_risk_state_id&&r.assessment_basis==='INHERENT');
    const current=r.current_state as Readonly<Record<string,unknown>>|null|undefined;
    if(current){
     requireContract(current.organisation_id===principal.organisationId&&current.governed_risk_state_id===key.governed_risk_state_id&&current.state_kind==='VALIDATED'&&current.authorization_result==='ALLOW'&&current.decision_outcome==='VALIDATE'&&r.resolution==='CURRENT');
     for(const n of ['state_id','proposal_id','governance_decision_id','authorization_decision_id','authority_policy_id','authority_policy_version_id','authority_policy_content_hash'])requireContract(typeof current[n]==='string');
     requireContract(instant(current.recorded_at)<=request.recorded_cutoff&&instant(current.effective_from)<=request.effective_at);
     if(current.valid_until)requireContract(instant(current.valid_until)>request.effective_at);
     if(current.effective_to)requireContract(instant(current.effective_to)>request.effective_at);
     if(key.assessment_basis)requireContract(current.assessment_basis===key.assessment_basis);
     if(key.treatment_option)requireContract(current.treatment_option===key.treatment_option&&current.treatment_ordinal_key===key.treatment_ordinal_key);
     if(key.residual_assessment_state_id)requireContract(current.residual_assessment_state_id===key.residual_assessment_state_id);
    }
    if(data.read_id==='R-M17-RISK'&&r.state_id){requireContract(r.governance_decision_id&&r.authorization_decision_id&&r.proposal_id&&r.scenario_definition_version_id&&r.scenario_validated_state_id);requireContract(instant(r.recorded_at)<=request.recorded_cutoff);}
    members.push(Object.freeze({key:item.key,read_id:data.read_id,logical_key:key,upstream_row:r,temporal:diagnostic,admission:diagnostic,authoritative_for_assurance:false as const}));
   }
  }
  requireContract(hash(digests.join(''))===proof.membership_digest);
  // Independently conserve exact risk/state lineage across all component rows.
  const subjectKey=(key:Readonly<Record<string,unknown>>)=>sqlJson(Object.fromEntries(Object.keys(subject).map(n=>[n,key[n]])));
  const risks=new Map<string,Readonly<Record<string,unknown>>>(),lifecycles=new Map<string,Readonly<Record<string,unknown>>>(),residuals=new Map<string,string>();
  for(const m of members){
   const key=m.logical_key as Readonly<Record<string,unknown>>,r=m.upstream_row as Readonly<Record<string,unknown>>;
   if(m.read_id==='R-M17-RISK')risks.set(subjectKey(key),r);
   if(m.read_id==='R-M17-LIFECYCLE')lifecycles.set(subjectKey(key),r);
   if(m.read_id==='R-M17-ASSESSMENT-V2'&&key.assessment_basis==='RESIDUAL'&&r.current_state)residuals.set(key.governed_risk_state_id as string,(r.current_state as Record<string,string>).state_id!);
  }
  for(const m of members){
   const key=m.logical_key as Readonly<Record<string,unknown>>,r=m.upstream_row as Readonly<Record<string,unknown>>;
   if(m.read_id==='R-M17-OVERLAY'){
    requireContract(r.overlay_status===((r.items as readonly unknown[]).length?'PRESENT':'UNKNOWN'));
    for(const item of r.items as readonly Readonly<Record<string,unknown>>[]){
     requireContract(item.subjectKind===key.subject_canonical_kind&&item.subjectCanonicalObjectId===key.subject_canonical_object_id);
     const sk=subjectKey({...key,subject_type:'CANONICAL_OBJECT',subject_relationship_id:null,subject_relationship_state_id:null,scenario_definition_id:item.scenarioDefinitionId}),risk=risks.get(sk),lifecycle=lifecycles.get(sk);
     requireContract(risk&&lifecycle&&risk.state_id===item.governedRiskStateId&&risk.risk_domain===item.riskDomain&&lifecycle.lifecycle===item.lifecycle&&risk.support_currency===item.supportCurrency);
     for(const n of ['inherentBand','residualBand'])requireContract(['LOW','MODERATE','HIGH','CRITICAL','UNKNOWN'].includes(item[n] as string));
     const lineage=item.lineage as Readonly<Record<string,unknown>>;
     for(const [a,b]of [['proposalId','proposal_id'],['governanceDecisionId','governance_decision_id'],['authorizationDecisionId','authorization_decision_id'],['authorityPolicyId','authority_policy_id'],['authorityPolicyVersionId','authority_policy_version_id']] as const)requireContract(lineage[a]===risk[b]);
    }
   }else{
    const risk=risks.get(subjectKey(key));requireContract(risk);
    if(key.governed_risk_state_id)requireContract(key.governed_risk_state_id===risk.state_id);
    if(m.read_id==='R-M17-LIFECYCLE')requireContract(r.governed_risk_state_id===risk.state_id);
    if(m.read_id==='R-M17-ACCEPTANCE')requireContract(key.residual_assessment_state_id===residuals.get(key.governed_risk_state_id as string));
   }
  }
  return Object.freeze({type:'HUB_TENANT_RISK_V1' as const,organisation_id:principal.organisationId,effective_at:request.effective_at,recorded_cutoff:request.recorded_cutoff,complete:false as const,pages_complete:true as const,
   pages_complete_for_database_snapshot:proof.database_snapshot,snapshot:Object.freeze({...base.snapshot,attestation_ref:Object.freeze({...base.snapshot.attestation_ref,digest:v.proof.digest}),completeness_proof_ref:Object.freeze({...base.snapshot.completeness_proof_ref,digest:proof.membership_digest}),resolver_ref:Object.freeze({id:TENANT_RISK_RPC,version:proof.resolver_version,digest:proof.resolver_digest}),private_resolvers_digest:proof.private_resolvers_digest}),
   components:proof.components,signals:Object.freeze({available:false as const,state:'UNKNOWN' as const,authoritative:false as const}),hypotheses:Object.freeze({available:false as const,state:'UNKNOWN' as const,authoritative:false as const}),
   temporal:diagnostic,acquisition:base.acquisition,evaluation:base.evaluation,exposure:base.exposure,support:base,members:Object.freeze(members)});
 }catch{return unknown();}
}
export type TenantRiskResult=Awaited<ReturnType<typeof readTenantRisk>>;
