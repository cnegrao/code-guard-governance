/** S3E composes the closed M16 reads with the S3A-D graph in ONE DB instruction.
 * The field parser is reused through an in-memory transport, with the very same
 * nonce and principal. It issues no second database request. A digest is a binding
 * to trusted transport bytes, never a substitute for database authorization.
 */
import { createHash } from 'node:crypto';
import { readTenantFields, type TenantFieldsTransport } from './tenant-fields.ts';
import { normalizeTenantPrincipal, type TenantInventoryPrincipal, type TenantInventoryRequest } from './tenant-inventory.ts';
import { array, digest, enumeration, integer, literal, nullable, object, requireContract, text, type Schema } from './schema.ts';
import { passportRow, conflictRow } from './tenant-m16-rows.ts';

export const TENANT_M16_RPC = 'hub_read_tenant_m16_v1';
export const TENANT_M16_READ_BINDINGS = Object.freeze(['R-M16-PASSPORT','R-M16-CONFLICT','R-M16-POLICY','R-INTERNAL-RESOLVERS'] as const);
export interface TenantM16Transport {
  rpc(name: typeof TENANT_M16_RPC, args: Readonly<Record<string,string|number>>): Promise<{data:unknown;error:unknown}>;
}
const hash=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const payload:Schema<string>=v=>{requireContract(typeof v==='string');return v;};
const fieldWire:Schema<unknown>=v=>v;
const component=object({component:enumeration(['R-M16-PASSPORT','R-M16-CONFLICT','R-M16-POLICY']),complete:literal(false),temporal_state:literal('UNKNOWN'),reason_codes:array(text,1)});
const proofSchema=object({base_proof_digest:digest,database_snapshot:text,resolver_version:literal('TA003_S3E_V1'),resolver_digest:digest,membership_digest:digest,components:array(component,3)});
const wire=object({type:literal('HUB_TENANT_M16_WIRE_V1'),proof:object({payload,digest}),fields:fieldWire,
  pages:array(object({page:integer,members:array(object({key:text,payload,digest}),1)}))});
const n=nullable(text);
const logicalKey=object({subject_kind:enumeration(['RESPONSIBILITY_ASSIGNMENT','BUSINESS_CONTEXT_ASSIGNMENT','POLICY_APPLICABILITY','CONTROL_APPLICABILITY','CONTROL_ASSESSMENT']),
  target_type:n,target_canonical_kind:n,target_canonical_object_id:n,target_relationship_id:n,target_relationship_state_id:n,
  responsibility_role:n,governance_party_id:n,semantic_kind:n,policy_id:n,control_definition_id:n,control_applicability_state_id:n});
const passportKey=object({target_kind:enumeration(['AGENT','AGENT_VERSION']),target_canonical_object_id:text});
export const TENANT_M16_UNKNOWN_REASON_CODES=['M16_ACQUISITION_UNPROVEN','CAPACITY_UNVERIFIED'] as const;
const unknownWire=object({type:literal('HUB_TENANT_M16_UNKNOWN_V1'),snapshot:object({state:literal('UNKNOWN'),reason_codes:array(enumeration(TENANT_M16_UNKNOWN_REASON_CODES),1)})});
const unknown=()=>unknownWire({type:'HUB_TENANT_M16_UNKNOWN_V1',snapshot:{state:'UNKNOWN',reason_codes:['M16_ACQUISITION_UNPROVEN']}});
const frame=(a:readonly string[])=>a.map(s=>`${Buffer.byteLength(s,'utf8')}:${s}`).join('');
const binary=(a:string,b:string)=>Buffer.compare(Buffer.from(a),Buffer.from(b));
const rowData=object({read_id:enumeration(['R-M16-PASSPORT','R-M16-CONFLICT']),logical_key:fieldWire,upstream_row:fieldWire});
const diagnostic=Object.freeze({state:'UNKNOWN' as const,proof_basis:null,reason_codes:Object.freeze(['TEMPORAL_PROOF_UNAVAILABLE']),complete:false as const});

export async function readTenantM16(transport:TenantM16Transport,principal:TenantInventoryPrincipal,request:TenantInventoryRequest){
 try {
  principal=normalizeTenantPrincipal(principal);
  let acquired:ReturnType<typeof wire>|undefined;
  let unavailable:ReturnType<typeof unknownWire>|undefined;
  const replay:TenantFieldsTransport={async rpc(_name,args){
    const response=await transport.rpc(TENANT_M16_RPC,args);
    if(response.error)return response;
    if(response.data&&typeof response.data==='object'&&'type'in response.data&&response.data.type==='HUB_ACCESS_DENIED_V1')return response;
    if(response.data&&typeof response.data==='object'&&'type'in response.data&&response.data.type==='HUB_TENANT_M16_UNKNOWN_V1'){
      const value=unknownWire(response.data);requireContract(value.snapshot.reason_codes.length===1);unavailable=value;
      return {data:{type:'HUB_TENANT_FIELDS_UNKNOWN_V1',snapshot:{state:'UNKNOWN',reason_codes:['FIELDS_ACQUISITION_UNPROVEN']}},error:null};
    }
    acquired=wire(response.data);return {data:acquired.fields,error:null};
  }};
  const base=await readTenantFields(replay,principal,request);
  if(unavailable)return unavailable;
  if(base.type==='HUB_ACCESS_DENIED_V1')return base;
  if(base.type!=='HUB_TENANT_FIELDS_V1'||!acquired)return unknown();
  const v=acquired;requireContract(hash(v.proof.payload)===v.proof.digest);
  const proof=proofSchema(JSON.parse(v.proof.payload));
  requireContract(proof.base_proof_digest===base.snapshot.attestation_ref.digest&&proof.database_snapshot===base.snapshot.database_snapshot);
  requireContract(JSON.stringify(proof.components.map(c=>c.component))===JSON.stringify(TENANT_M16_READ_BINDINGS.slice(0,3)));
  proof.components.forEach(c=>requireContract(JSON.stringify(c.reason_codes)===JSON.stringify([c.component==='R-M16-POLICY'?'AS_OF_CONTRACT_UNAVAILABLE':'TEMPORAL_PROOF_UNAVAILABLE'])));
  const objects=new Map(base.members.filter(m=>m.record_type==='OBJECT').map(m=>[m.record_id,m.metadata.kind]));
  const relations=new Map(base.members.filter(m=>m.record_type==='RELATIONSHIP').map(m=>[m.record_id,m.metadata]));
  const digests:string[]=[],members:Readonly<Record<string,unknown>>[]=[];
  const groups=new Map<string,ReturnType<typeof conflictRow>[]>();
  let previous:string|null=null;
  for(const [i,page]of v.pages.entries()){
    requireContract(page.page===i&&page.members.length<=request.page_size);
    if(i<v.pages.length-1)requireContract(page.members.length===request.page_size);
    for(const item of page.members){
      requireContract(hash(item.payload)===item.digest&&(previous===null||binary(previous,item.key)<0));previous=item.key;digests.push(item.digest);
      const data=rowData(JSON.parse(item.payload));
      if(data.read_id==='R-M16-PASSPORT'){
        const key=passportKey(data.logical_key),r=passportRow(data.upstream_row);
        requireContract(r.target_kind===key.target_kind&&r.target_canonical_object_id===key.target_canonical_object_id&&objects.get(key.target_canonical_object_id)===key.target_kind);
        requireContract(item.key===`PASSPORT:${r.fact_state_id}`&&r.fact_family!==null&&r.trust_state==='VALIDATED'&&r.decision_outcome==='VALIDATE'&&r.authorization_result==='ALLOW');
        requireContract(r.fact_state_id&&r.governance_decision_id&&r.authorization_decision_id&&r.authority_policy_id&&r.authority_policy_version_id&&r.proposal_id);
        requireContract(key.target_kind==='AGENT'||['POLICY_APPLICABILITY','CONTROL_APPLICABILITY','CONTROL_ASSESSMENT'].includes(r.fact_family!));
        if(key.target_kind==='AGENT_VERSION')requireContract(base.members.some(m=>m.record_type==='MAPPING'&&m.metadata.canonical_object_id===key.target_canonical_object_id&&objects.get(m.metadata.parent_canonical_object_id!)==='AGENT'));
        validateTimes(r,request);
        members.push(Object.freeze({key:item.key,read_id:data.read_id,logical_key:key,upstream_row:r,temporal:diagnostic,admission:diagnostic}));
      }else{
        const key=logicalKey(data.logical_key),r=conflictRow(data.upstream_row);
        requireContract(r.subject_kind===key.subject_kind&&r.row_kind!==null&&r.conflict_outcome!==null&&r.live_proposal_count!==null&&r.distinct_content_count!==null);
        const object=key.target_type==='CANONICAL_OBJECT',rel=key.target_type==='RELATIONSHIP_STATE',assessment=key.subject_kind==='CONTROL_ASSESSMENT';
        if(assessment)requireContract(key.target_type===null&&key.target_canonical_kind===null&&key.target_canonical_object_id===null&&key.target_relationship_id===null&&key.target_relationship_state_id===null&&key.control_applicability_state_id!==null);
        else if(object)requireContract(key.target_canonical_object_id!==null&&objects.get(key.target_canonical_object_id)===key.target_canonical_kind&&key.target_relationship_id===null&&key.target_relationship_state_id===null);
        else requireContract(rel&&key.target_canonical_kind===null&&key.target_canonical_object_id===null&&relations.get(key.target_relationship_state_id!)?.relationship_id===key.target_relationship_id);
        const active=[key.responsibility_role,key.governance_party_id,key.semantic_kind,key.policy_id,key.control_definition_id,key.control_applicability_state_id];
        const expected=key.subject_kind==='RESPONSIBILITY_ASSIGNMENT'?[0,1]:key.subject_kind==='BUSINESS_CONTEXT_ASSIGNMENT'?[2]:key.subject_kind==='POLICY_APPLICABILITY'?[3]:key.subject_kind==='CONTROL_APPLICABILITY'?[4]:[5];
        active.forEach((a,j)=>requireContract((a!==null)===expected.includes(j)));
        if(key.subject_kind==='RESPONSIBILITY_ASSIGNMENT')requireContract(['BUSINESS_OWNER','TECHNICAL_OWNER','DATA_OWNER','DATA_STEWARD'].includes(key.responsibility_role!));
        if(key.subject_kind==='BUSINESS_CONTEXT_ASSIGNMENT')requireContract(['BUSINESS_DOMAIN','INFORMATION_DOMAIN'].includes(key.semantic_kind!));
        if(r.row_kind==='LIVE_PROPOSAL'){
          requireContract(r.proposal_id&&r.proposal_submitted_at&&r.asserted_content_digest&&r.fact_state_id===null);
          const content=[r.party_validated_state_id,r.domain_id,r.domain_validated_state_id,r.policy_version_id,r.policy_content_hash,r.policy_version_validated_state_id,
            r.control_definition_version_id,r.control_content_hash,r.control_definition_validated_state_id,r.applicability,r.assessment_outcome,
            r.requested_effective_from===null?null:instant(r.requested_effective_from),r.requested_effective_to===null?null:instant(r.requested_effective_to)];
          requireContract(hash(frame([key.subject_kind,...content.map(s=>s===null?'N':'V'+s)]))===r.asserted_content_digest);
        }
        if(r.row_kind==='GOVERNED_FACT')requireContract(r.fact_state_id&&r.governance_decision_id&&r.fact_effective_from&&r.fact_recorded_at&&r.proposal_id===null);
        const serial=JSON.stringify(data.logical_key); // PostgreSQL jsonb field order is retained in the wire payload.
        const sqlJson='{'+Object.entries(data.logical_key as Record<string,unknown>).map(([k,v])=>JSON.stringify(k)+': '+JSON.stringify(v)).join(', ')+'}';
        requireContract(item.key===`CONFLICT:${frame([sqlJson,r.row_kind!,r.proposal_id??r.fact_state_id??'OUTCOME'])}`);
        validateTimes(r,request);
        const g=groups.get(serial)??[];g.push(r);groups.set(serial,g);
        members.push(Object.freeze({key:item.key,read_id:data.read_id,logical_key:key,upstream_row:r,temporal:diagnostic,admission:diagnostic}));
      }
    }
  }
  requireContract(hash(digests.join(''))===proof.membership_digest);
  for(const rows of groups.values()){
    const heads=rows.filter(r=>r.row_kind==='OUTCOME');requireContract(heads.length===1);const h=heads[0]!;
    requireContract(rows.every(r=>r.conflict_outcome===h.conflict_outcome&&r.live_proposal_count===h.live_proposal_count&&r.distinct_content_count===h.distinct_content_count));
    if(h.conflict_outcome==='RESOLVED')requireContract(rows.length===2&&rows.some(r=>r.row_kind==='GOVERNED_FACT'));
    else {requireContract(rows.filter(r=>r.row_kind==='LIVE_PROPOSAL').length===h.live_proposal_count&&rows.every(r=>r.row_kind!=='GOVERNED_FACT'));
      const distinct=new Set(rows.filter(r=>r.row_kind==='LIVE_PROPOSAL').map(r=>r.asserted_content_digest));requireContract(distinct.size===h.distinct_content_count&&(h.conflict_outcome==='CONFLICT')===(distinct.size>=2));}
  }
  return Object.freeze({type:'HUB_TENANT_M16_V1' as const,organisation_id:principal.organisationId,effective_at:request.effective_at,recorded_cutoff:request.recorded_cutoff,
    complete:false as const,pages_complete:true as const,pages_complete_for_database_snapshot:proof.database_snapshot,
    snapshot:Object.freeze({...base.snapshot,attestation_ref:Object.freeze({...base.snapshot.attestation_ref,digest:v.proof.digest}),
      completeness_proof_ref:Object.freeze({...base.snapshot.completeness_proof_ref,digest:proof.membership_digest}),
      resolver_ref:Object.freeze({id:TENANT_M16_RPC,version:proof.resolver_version,digest:proof.resolver_digest})}),
    components:proof.components,policy:Object.freeze({read_id:'R-M16-POLICY' as const,state:'UNKNOWN' as const,available:false as const,reason_codes:Object.freeze(['AS_OF_CONTRACT_UNAVAILABLE'])}),
    temporal:diagnostic,acquisition:base.acquisition,evaluation:base.evaluation,exposure:base.exposure,
    support:base,members:Object.freeze(members)});
 }catch{return unknown();}
}
function instant(v:unknown){requireContract(typeof v==='string');const d=/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:\+00(?::00)?|Z)$/.exec(v);requireContract(d);return `${d[1]}T${d[2]}.${(d[3]??'').padEnd(6,'0')}Z`;}
function validateTimes(r:Readonly<Record<string,unknown>>,request:TenantInventoryRequest){
 const time=instant;
 requireContract(time(r.read_effective_at)===request.effective_at&&time(r.read_recorded_cutoff)===request.recorded_cutoff);
 for(const n of ['recorded_at','fact_recorded_at','proposal_submitted_at','decided_at','authorization_evaluated_at'])if(r[n]!==null&&r[n]!==undefined)requireContract(time(r[n])<=request.recorded_cutoff);
 for(const n of ['effective_from','fact_effective_from'])if(r[n]!==null&&r[n]!==undefined)requireContract(time(r[n])<=request.effective_at);
 for(const n of ['effective_to','fact_effective_to'])if(r[n]!==null&&r[n]!==undefined)requireContract(time(r[n])>request.effective_at);
}
export type TenantM16Result=Awaited<ReturnType<typeof readTenantM16>>;
