/** S3D component: exact metadata and lineage, never an assurance result or evidence body. */
import { createHash, randomUUID } from 'node:crypto';
import { CANONICAL_OBJECT_KIND, GOVERNED_RELATIONSHIP_TYPE } from '../../canonical-contracts/src/contracts.ts';
import { validateHubAccessDenied } from './index.ts';
import { validateFieldLineage } from './tenant-field-lineage.ts';
import { array, digest, enumeration, integer, literal, nullable, object, requireContract, text, timestamp, union, version, type Schema } from './schema.ts';
import { normalizeTenantPrincipal, tenantSessionBinding, type TenantInventoryPrincipal, type TenantInventoryRequest } from './tenant-inventory.ts';

export const TENANT_FIELDS_RPC = 'hub_read_tenant_fields_v1';
export const TENANT_FIELDS_READ_BINDINGS = Object.freeze(['R-SESSION', 'R-EVIDENCE', 'R-PROFILE', 'R-RECONCILIATION', 'R-TECHNICAL', 'R-EXECUTION', 'R-ATOMIC'] as const);
export interface TenantFieldsTransport {
  rpc(name: typeof TENANT_FIELDS_RPC, args: Readonly<Record<string, string | number>>): Promise<{ data: unknown; error: unknown }>;
}
const kind = enumeration(Object.values(CANONICAL_OBJECT_KIND));
const relationship = enumeration(Object.values(GOVERNED_RELATIONSHIP_TYPE));
const field = enumeration(['behaviorFingerprint','buildReference','runtimeFrameworkReference','entrypointReference','configurationReference']);
const ntext = nullable(text);
const technicalKind = enumeration(['DATA_ASSET','DATA_ELEMENT']);
const technicalField = enumeration(['structuralKind','technicalName','qualifiedTechnicalLocator','technicalDescription','dataType.nativeType']);
const executionField = enumeration(['CAPABILITY','PRINCIPAL','DECLARED_CONNECTIVITY','REQUESTED_SCOPE']);
const outcome = enumeration(['ACCEPT_PROPOSED','KEEP_CURRENT','DEFER','REJECT_PROPOSED']);
const disposition = enumeration(['AUTHORITATIVE','CONTRIBUTING','NON_AUTHORITATIVE']);
const profile = { behavior_fingerprint_algorithm: text, behavior_fingerprint_schema_version: version, behavior_fingerprint_value: text,
  build_reference: ntext, runtime_framework_reference: ntext, entrypoint_reference: ntext, configuration_reference: ntext };
const metadata = {
  TECH_STATE: object({ canonical_object_id: text, object_kind: technicalKind, field_key: technicalField,
    proposal_id: text, decision_id: text, previous_state_id: ntext, recorded_at: text }),
  TECH_DECISION: object({ canonical_object_id: text, object_kind: technicalKind, field_key: technicalField, proposal_id: text,
    expected_current_state_id: ntext, expected_source_observation_id: text, expected_source_snapshot_id: text,
    policy_id: ntext, policy_version: nullable(version), outcome, actor_kind: enumeration(['HUMAN','DETERMINISTIC_RULE']),
    actor_reference: text, rule_version: nullable(version), decided_at: text }),
  TECH_PROPOSAL: object({ candidate_id: text, object_kind: technicalKind, field_key: technicalField,
    structural_kind: ntext, technical_name: ntext, qualified_technical_locator: ntext, technical_description: ntext, native_type: ntext,
    connection_id: text, source_system_id: text, external_type: text, external_id: text, normalized_object_identity: text,
    trust_state: enumeration(['DECLARED','IMPORTED']), attribute_code: text, attribute_path: text }),
  TECH_OBSERVATION: object({ proposal_id: text, candidate_id: text, observed_at: text, snapshot_id: text }),
  TECH_POLICY: object({ policy_id: text, version, object_kind: technicalKind, field_key: technicalField,
    source_system_id: text, provider_code: text, connection_id: ntext, disposition, rule_code: ntext, rule_version: nullable(version) }),
  TECH_POLICY_HEAD: object({ policy_id: text, version }),
  EXEC_STATE: object({ canonical_object_id: text, field_key: executionField, snapshot_id: text, decision_id: text, previous_state_id: ntext, recorded_at: text }),
  EXEC_DECISION: object({ canonical_object_id: text, object_kind: literal('AGENT_VERSION'), snapshot_id: text, field_key: executionField,
    expected_current_state_id: ntext, policy_id: ntext, policy_version: nullable(version), outcome, actor_reference: text, decided_at: text, content_digest: digest }),
  EXEC_SNAPSHOT: object({ source_scope: text, candidate_id: text, connection_id: text, source_system_id: text, provider_code: text,
    external_type: text, external_id: text, declaration_key: text, source_snapshot_id: text, fingerprint_value: text,
    fingerprint_schema: enumeration(['1.0','1.1']), authorization_state: literal('UNKNOWN'), recorded_at: text, content_digest: digest }),
  EXEC_FACT: object({ snapshot_id: text, ordinal: text, field_key: executionField, capability_reference: ntext, tool_candidate_id: ntext,
    principal_kind: ntext, principal_provider: ntext, principal_authority: ntext, principal_reference: ntext, endpoint: ntext,
    protocol_kind: ntext, protocol_value: ntext, scope_reference: ntext, resource_reference: ntext, assertion_id: text, evidence_id: text }),
  EXEC_POLICY: object({ policy_id: text, version, field_key: executionField, source_system_id: text, provider_code: text, connection_id: ntext, disposition }),
  EXEC_POLICY_HEAD: object({ policy_id: text, version }),
  TECH_REVIEW_OBSERVATION: object({decision_id: text,observation_id: text}),
  TECH_OBSERVATION_ASSERTION: object({observation_id: text,assertion_id: text}),
  TECH_OBSERVATION_EVIDENCE: object({observation_id: text,evidence_id: text}),
  OBJECT: object({ kind, created_by_decision_id: text }),
  RELATIONSHIP: object({ relationship_id: text, relationship_type: relationship, source_canonical_object_id: text, source_kind: kind,
    target_canonical_object_id: text, target_kind: kind, created_by_decision_id: text }),
  MAPPING: object({ canonical_object_id: text, canonical_object_kind: kind, candidate_id: text, created_by_decision_id: text,
    source_connection_id: text, source_external_type: text, source_external_id: text, normalized_object_identity: text,
    parent_canonical_object_id: ntext, materialization_operation_id: text, outbox_event_id: text }),
  DECISION: object({ family: enumeration(['OBJECT','RELATIONSHIP','CANDIDATE_MERGE']), outcome: enumeration(['CREATE_NEW','MATCH_EXISTING','MERGE_CANDIDATES','REJECT','DEFER']),
    candidate_kind: text, authority_kind: literal('HUMAN'), authority_reference: text, reason_code: text, subject_candidate_id: ntext,
    subject_candidate_merge_id: ntext, canonical_object_id: ntext, canonical_object_kind: nullable(kind), relationship_candidate_id: ntext,
    relationship_type_code: nullable(relationship), candidate_merge_id: ntext, envelope_hash: digest, contributing_candidate_ids_json: ntext }),
  CANDIDATE: object({ candidate_kind: text, candidate_family: enumeration(['OBJECT','RELATIONSHIP']), finding_id: text,
    source_connection_id: text, source_external_type: text, source_external_id: text, acquisition_run_id: text, envelope_hash: digest }),
  ASSERTION: object({ run_id: text, source_connection_id: text, source_external_type: text, source_external_id: text,
    snapshot_id: ntext, snapshot_content_hash: ntext, snapshot_source_version: ntext, method_code: text, method_version: ntext,
    trust_state: enumeration(['INFERRED','DECLARED','IMPORTED','OBSERVED','VALIDATED']), envelope_hash: digest,
    effective_valid_from: nullable(timestamp), effective_valid_to: nullable(timestamp) }),
  EVIDENCE: object({ handling: enumeration(['HASH_ONLY','REDACTED','NON_SENSITIVE']), content_hash: text, envelope_hash: digest }),
  RUN: object({ source_connection_id: text, source_system_id: text, adapter_name: text, adapter_version: version,
    mode: enumeration(['FULL','INCREMENTAL']), status: literal('SUCCEEDED'), source_version: ntext,
    declared_started_at: timestamp, declared_completed_at: timestamp }),
  INVOCATION: object({ reconciliation_decision_id: text, review_subject_id: ntext, authorization_decision_id: text,
    actor_kind: literal('HUMAN'), actor_reference: text, requested_action: text, reason_code: text }),
  AUTHORIZATION: object({ actor_reference: text, subject_kind: enumeration(['CANDIDATE','CANDIDATE_MERGE']), subject_candidate_id: ntext,
    subject_candidate_merge_id: ntext, requested_action: text, result: literal('ALLOW'), policy_reference: ntext }),
  REVIEW: object({ finding_id: text, candidate_kind: text, source_connection_id: text, source_external_type: text, source_external_id: text,
    state: enumeration(['DETECTED','PROPOSED','CONFIRMED','CERTIFIED','REJECTED']) }),
  PROFILE: object({ source_proposal_id: text, ...profile }),
  PROPOSAL: object({ agent_version_candidate_id: text, ...profile }),
  APPLICATION: object({ canonical_object_id: text, proposal_id: text, status: literal('APPLIED') }),
  JUNCTION: object({ kind: enumeration(['DECISION_ASSERTION','DECISION_EVIDENCE','ASSERTION_EVIDENCE','MERGE_CANDIDATE',
    'PROFILE_ASSERTION','PROFILE_EVIDENCE','PROPOSAL_ASSERTION','PROPOSAL_EVIDENCE']), owner_id: text,
    field_name: (v: unknown) => v === '' ? '' : field(v), target_id: text }),
} as const;
type RecordType = keyof typeof metadata;
const recordType = enumeration(Object.keys(metadata) as RecordType[]);
const COMPONENTS = ['EVIDENCE','EXECUTION','IDENTITY','PROFILE','RECONCILIATION','RUNS','TECHNICAL'] as const;
const component = enumeration(COMPONENTS);
const temporal = union(
  object({ state: literal('PROVEN'), proof_basis: enumeration(['IMMUTABLE_ROW_TIMES','EXACT_MATERIALIZATION_OPERATION_AND_EVENT',
    'IMMUTABLE_DECISION_DECLARED_SUPPORT_SET','IMMUTABLE_ASSERTION_DECLARED_SUPPORT_SET','IMMUTABLE_MERGE_DECLARED_SET']), reason_codes: array(text) }),
  object({ state: literal('UNKNOWN'), proof_basis: literal(null), reason_codes: array(literal('TEMPORAL_PROOF_UNAVAILABLE'),1) }),
);
const componentStatus = object({ component, complete: union(literal(true),literal(false)), temporal_state: enumeration(['PROVEN','UNKNOWN']), reason_codes: array(text) });
/** complete is scoped exclusively to the enclosing database_snapshot and both request coordinates. */
export type TenantFieldsComponentStatus = ReturnType<typeof componentStatus>;
const parseMetadata: Schema<unknown> = v => v;
const base = object({ key: text, record_type: recordType, record_id: text, record_version: version, organisation_id: text,
  effective_from: nullable(timestamp), recorded_at: nullable(timestamp), state_digest: digest, dependencies: array(text), metadata: parseMetadata, component, temporal,
  admitted_by: array(text), admission: object({ state: enumeration(['PROVEN','UNKNOWN']), reason_codes: array(text) }) });
export type TenantFieldsMember = Omit<ReturnType<typeof base>, 'metadata'> & { readonly metadata: Readonly<Record<string, string | null>> };
const payload = (v: unknown): string => { requireContract(typeof v === 'string' && v.length < 65536); return v; };
const wire = object({ type: literal('HUB_TENANT_FIELDS_WIRE_V1'), proof: object({ payload, digest }),
  pages: array(object({ page: integer, members: array(object({ payload, digest }), 1) })), pages_complete: literal(true), complete: literal(false), snapshot_state: literal('ATOMIC') });
const proofSchema = object({ organisation_id: text, acquisition_id: text, effective_at: timestamp, recorded_cutoff: timestamp,
  database_snapshot: text, resolver_version: literal('TA003_S3D_V1'), resolver_digest: digest, page_size: integer, membership_digest: digest, session_binding: digest,
  components: array(componentStatus,7) });
export const TENANT_FIELDS_UNKNOWN_REASON_CODES = ['FIELDS_ACQUISITION_UNPROVEN','CAPACITY_UNVERIFIED'] as const;
const unknownWire = object({ type: literal('HUB_TENANT_FIELDS_UNKNOWN_V1'),
  snapshot: object({ state: literal('UNKNOWN'), reason_codes: array(enumeration(TENANT_FIELDS_UNKNOWN_REASON_CODES),1) }) });
const unknown = () => unknownWire({ type: 'HUB_TENANT_FIELDS_UNKNOWN_V1',
  snapshot: { state: 'UNKNOWN', reason_codes: ['FIELDS_ACQUISITION_UNPROVEN'] } });
const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const utc = (s: string) => { timestamp(s); requireContract(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(s)); return s; };

/** All internal pages must validate before any record escapes.
 * pages_complete attests wire acquisition only for database_snapshot. complete
 * additionally requires all temporal component proofs; it is false in S3D.
 * UNKNOWN component rows are diagnostics of that snapshot, never as-of facts.
 * Independent RPCs
 * cannot be joined into an atomic assurance projection; S3G owns that proof.
 * Verified server ingress supplies the principal and trusted DB transport.
 */
export async function readTenantFields(transport: TenantFieldsTransport, principal: TenantInventoryPrincipal, request: TenantInventoryRequest) {
  try {
    principal = normalizeTenantPrincipal(principal);
    utc(request.effective_at); utc(request.recorded_cutoff);
    requireContract(Number.isSafeInteger(request.page_size) && request.page_size >= 1 && request.page_size <= 1000);
    const acquisitionId = randomUUID();
    const result = await transport.rpc(TENANT_FIELDS_RPC, {
      p_verified_organisation_id: principal.organisationId, p_verified_actor_user_id: principal.actorUserId,
      p_verified_session_iat: principal.issuedAtSeconds, p_verified_session_exp: principal.expiresAtSeconds,
      p_verified_credential_epoch: principal.credentialEpoch, p_effective_at: request.effective_at,
      p_recorded_cutoff: request.recorded_cutoff, p_page_size: request.page_size, p_acquisition_id: acquisitionId,
    });
    if (result.error) return unknown();
    if (result.data && typeof result.data === 'object' && 'type' in result.data && result.data.type === 'HUB_ACCESS_DENIED_V1') return validateHubAccessDenied(result.data);
    if (result.data && typeof result.data === 'object' && 'type' in result.data && result.data.type === 'HUB_TENANT_FIELDS_UNKNOWN_V1') {
      const value = unknownWire(result.data);
      requireContract(value.snapshot.reason_codes.length === 1);
      return value;
    }
    const value = wire(result.data);
    requireContract(hash(value.proof.payload) === value.proof.digest);
    const proof = proofSchema(JSON.parse(value.proof.payload));
    requireContract(proof.organisation_id === principal.organisationId && proof.acquisition_id === acquisitionId
      && proof.effective_at === request.effective_at && proof.recorded_cutoff === request.recorded_cutoff
      && proof.page_size === request.page_size && proof.session_binding === tenantSessionBinding(principal)
      && /^\d+:\d+:(?:\d+(?:,\d+)*)?$/.test(proof.database_snapshot));
    const members: TenantFieldsMember[] = [], digests: string[] = [];
    let previous: string | null = null;
    for (const [i, page] of value.pages.entries()) {
      requireContract(page.page === i && page.members.length <= request.page_size);
      if (i < value.pages.length - 1) requireContract(page.members.length === request.page_size);
      for (const row of page.members) {
        requireContract(hash(row.payload) === row.digest);
        const b = base(JSON.parse(row.payload));
        const m: TenantFieldsMember = Object.freeze({ ...b, metadata: metadata[b.record_type](b.metadata) });
        requireContract(m.key === `${m.record_type}:${m.record_id}` && m.organisation_id === principal.organisationId
          && (previous === null || Buffer.compare(Buffer.from(previous), Buffer.from(m.key)) < 0)
          && new Set(m.dependencies).size === m.dependencies.length);
        if (m.temporal.state === 'PROVEN') {
          requireContract(m.effective_from !== null && m.recorded_at !== null && m.temporal.reason_codes.length === 0
            && utc(m.effective_from) <= request.effective_at && utc(m.recorded_at) <= request.recorded_cutoff);
        } else requireContract(m.effective_from === null && m.recorded_at === null
          && m.temporal.reason_codes.length === 1);
        const junction = m.record_type === 'JUNCTION' ? (m.metadata.kind ?? null) : null;
        const expectedComponent = m.record_type.startsWith('TECH_') ? 'TECHNICAL' : m.record_type.startsWith('EXEC_') ? 'EXECUTION' : ['PROFILE','PROPOSAL','APPLICATION'].includes(m.record_type) || (junction !== null && /^(PROFILE|PROPOSAL)_/.test(junction)) ? 'PROFILE'
          : m.record_type === 'RUN' ? 'RUNS' : ['ASSERTION','EVIDENCE'].includes(m.record_type) || junction === 'ASSERTION_EVIDENCE' ? 'EVIDENCE'
            : ['OBJECT','RELATIONSHIP','MAPPING','CANDIDATE'].includes(m.record_type) ? 'IDENTITY' : 'RECONCILIATION';
        requireContract(m.component === expectedComponent);
        if (m.record_type.startsWith('TECH_') || m.record_type.startsWith('EXEC_') || ['PROFILE','RUN','REVIEW'].includes(m.record_type) || (junction !== null && /^(PROFILE|PROPOSAL)_/.test(junction)))
          requireContract(m.temporal.state === 'UNKNOWN');
        previous = m.key; members.push(m); digests.push(row.digest);
      }
    }
    requireContract(hash(digests.join('')) === proof.membership_digest);
    const frame = (parts: readonly string[]) => parts.map(p=>`${Buffer.byteLength(p,'utf8')}:${p}`).join('');
    const byKey = new Map(members.map(m => [m.key,m]));
    const mergeDeclarations = new Map<string, readonly string[]>();
    const mergeProven = new Map<string, boolean>();
    const binarySort = (a: string,b: string) => Buffer.compare(Buffer.from(a),Buffer.from(b));
    for (const d of members.filter(m=>m.record_type === 'DECISION' && m.metadata.family === 'CANDIDATE_MERGE')) {
      const declared = d.metadata.contributing_candidate_ids_json === null ? [] : array(text)(JSON.parse(d.metadata.contributing_candidate_ids_json!));
      const ordered = [...declared].sort(binarySort);
      mergeDeclarations.set(d.record_id,ordered);
      const actual = members.filter(m=>m.record_type === 'JUNCTION' && m.metadata.kind === 'MERGE_CANDIDATE' && m.metadata.owner_id === d.record_id)
        .map(m=>m.metadata.target_id!).sort(binarySort);
      mergeProven.set(d.record_id,declared.length >= 2 && new Set(declared).size === declared.length && JSON.stringify(ordered) === JSON.stringify(actual));
    }
    for (const m of members) {
      for (const dep of m.dependencies) requireContract(byKey.has(dep));
      const d = m.metadata;
      const optional = (tag: string, id: string | null | undefined) => id ? [`${tag}:${id}`] : [];
      let expected: string[];
      switch (m.record_type) {
        case 'OBJECT': expected = [`DECISION:${d.created_by_decision_id}`]; break;
        case 'RELATIONSHIP': expected = [`OBJECT:${d.source_canonical_object_id}`,`OBJECT:${d.target_canonical_object_id}`,`DECISION:${d.created_by_decision_id}`]; break;
        case 'MAPPING': expected = [`OBJECT:${d.canonical_object_id}`,`CANDIDATE:${d.candidate_id}`,`DECISION:${d.created_by_decision_id}`,...optional('OBJECT',d.parent_canonical_object_id)]; break;
        case 'DECISION': expected = [...optional('CANDIDATE',d.subject_candidate_id),...optional('CANDIDATE',d.relationship_candidate_id),...optional('OBJECT',d.canonical_object_id),
          ...(mergeDeclarations.get(m.record_id) ?? []).map(id=>`CANDIDATE:${id}`)]; break;
        case 'ASSERTION': expected = [`RUN:${d.run_id}`]; break;
        case 'CANDIDATE': expected = [`RUN:${d.acquisition_run_id}`]; break;
        case 'INVOCATION': expected = [`DECISION:${d.reconciliation_decision_id}`,`AUTHORIZATION:${d.authorization_decision_id}`,...optional('REVIEW',d.review_subject_id)]; break;
        case 'PROFILE': expected = [`OBJECT:${m.record_id}`,`PROPOSAL:${d.source_proposal_id}`]; break;
        case 'PROPOSAL': expected = [`CANDIDATE:${d.agent_version_candidate_id}`]; break;
        case 'APPLICATION': expected = [`PROFILE:${d.canonical_object_id}`,`PROPOSAL:${d.proposal_id}`]; break;
        case 'JUNCTION': {
          const tag = d.kind?.startsWith('PROFILE_') ? 'PROFILE' : d.kind?.startsWith('PROPOSAL_') ? 'PROPOSAL' : d.kind === 'ASSERTION_EVIDENCE' ? 'ASSERTION' : 'DECISION';
          const target = d.kind?.endsWith('_ASSERTION') ? 'ASSERTION' : d.kind?.endsWith('_EVIDENCE') ? 'EVIDENCE' : 'CANDIDATE';
          expected = [`${tag}:${d.owner_id}`,`${target}:${d.target_id}`];
          const parts = [d.kind,d.owner_id,d.field_name,d.target_id];
          requireContract(parts.every(p=>typeof p === 'string') && m.record_id === parts.map(p=>`${Buffer.byteLength(p!, 'utf8')}:${p}`).join(''));
          break;
        }
        case 'TECH_STATE': expected = [`OBJECT:${d.canonical_object_id}`,`TECH_PROPOSAL:${d.proposal_id}`,`TECH_DECISION:${d.decision_id}`,...optional('TECH_STATE',d.previous_state_id)]; break;
        case 'TECH_DECISION': expected = [`OBJECT:${d.canonical_object_id}`,`TECH_PROPOSAL:${d.proposal_id}`,`TECH_OBSERVATION:${d.expected_source_observation_id}`,...optional('TECH_STATE',d.expected_current_state_id),...(d.policy_id ? [`TECH_POLICY:${frame([d.policy_id,d.policy_version!])}`] : [])]; break;
        case 'TECH_PROPOSAL': expected = [`CANDIDATE:${d.candidate_id}`]; break;
        case 'TECH_OBSERVATION': expected = [`TECH_PROPOSAL:${d.proposal_id}`,`CANDIDATE:${d.candidate_id}`]; break;
        case 'TECH_POLICY': expected = []; break;
        case 'TECH_POLICY_HEAD': expected = [`TECH_POLICY:${frame([d.policy_id!,d.version!])}`]; break;
        case 'EXEC_STATE': expected = [`OBJECT:${d.canonical_object_id}`,`EXEC_SNAPSHOT:${d.snapshot_id}`,`EXEC_DECISION:${d.decision_id}`,...optional('EXEC_STATE',d.previous_state_id)]; break;
        case 'EXEC_DECISION': expected = [`OBJECT:${d.canonical_object_id}`,`EXEC_SNAPSHOT:${d.snapshot_id}`,...optional('EXEC_STATE',d.expected_current_state_id),...(d.policy_id ? [`EXEC_POLICY:${frame([d.policy_id,d.policy_version!])}`] : [])]; break;
        case 'EXEC_SNAPSHOT': expected = [`CANDIDATE:${d.candidate_id}`]; break;
        case 'EXEC_FACT': expected = [`EXEC_SNAPSHOT:${d.snapshot_id}`,`ASSERTION:${d.assertion_id}`,`EVIDENCE:${d.evidence_id}`,...optional('CANDIDATE',d.tool_candidate_id)]; break;
        case 'EXEC_POLICY': expected = []; break;
        case 'EXEC_POLICY_HEAD': expected = [`EXEC_POLICY:${frame([d.policy_id!,d.version!])}`]; break;
        case 'TECH_REVIEW_OBSERVATION': expected = [`TECH_DECISION:${d.decision_id}`,`TECH_OBSERVATION:${d.observation_id}`]; break;
        case 'TECH_OBSERVATION_ASSERTION': expected = [`TECH_OBSERVATION:${d.observation_id}`,`ASSERTION:${d.assertion_id}`]; break;
        case 'TECH_OBSERVATION_EVIDENCE': expected = [`TECH_OBSERVATION:${d.observation_id}`,`EVIDENCE:${d.evidence_id}`]; break;
        default: expected = [];
      }
      requireContract(JSON.stringify(expected) === JSON.stringify(m.dependencies));
      if (m.record_type === 'RELATIONSHIP') requireContract(byKey.get(`OBJECT:${d.source_canonical_object_id}`)?.metadata.kind === d.source_kind
        && byKey.get(`OBJECT:${d.target_canonical_object_id}`)?.metadata.kind === d.target_kind);
      if (m.record_type === 'MAPPING') requireContract(byKey.get(`OBJECT:${d.canonical_object_id}`)?.metadata.kind === d.canonical_object_kind);
      if (m.record_type === 'JUNCTION' && d.kind === 'MERGE_CANDIDATE') {
        const proved = mergeProven.get(d.owner_id!) === true;
        requireContract(m.temporal.state === (proved ? 'PROVEN' : 'UNKNOWN'));
        if (proved) {
          const owner = byKey.get(`DECISION:${d.owner_id}`)!;
          requireContract(m.temporal.proof_basis === 'IMMUTABLE_MERGE_DECLARED_SET' && m.effective_from === owner.effective_from && m.recorded_at === owner.recorded_at);
        }
      }
    }
    validateFieldLineage(members);
    // Rebuild admission edges from closed record metadata, never from the
    // server's admitted_by or component flags. All observed paths participate.
    const parents = new Map(members.map(m=>[m.key,new Set<string>()]));
    const edge = (parent: string, child: string) => { requireContract(byKey.has(parent) && byKey.has(child)); parents.get(child)!.add(parent); };
    for (const m of members) {
      const d = m.metadata;

      if (m.record_type.startsWith('TECH_') || m.record_type.startsWith('EXEC_')) {
        if (['TECH_STATE','TECH_DECISION','EXEC_STATE','EXEC_DECISION'].includes(m.record_type)) edge(`OBJECT:${d.canonical_object_id}`,m.key);
        if (m.record_type === 'TECH_OBSERVATION') edge(`TECH_PROPOSAL:${d.proposal_id}`,m.key);
        if (m.record_type === 'EXEC_FACT') edge(`EXEC_SNAPSHOT:${d.snapshot_id}`,m.key);
        if (m.record_type.startsWith('TECH_OBSERVATION_') || m.record_type === 'TECH_REVIEW_OBSERVATION') edge(m.dependencies[0]!,m.key);
        for (const dep of m.dependencies) if (!dep.startsWith('OBJECT:') && !dep.startsWith('TECH_STATE:') && !dep.startsWith('EXEC_STATE:')) edge(m.key,dep);
        if (m.record_type === 'TECH_DECISION' || m.record_type === 'EXEC_DECISION') {
          const tag = m.record_type === 'TECH_DECISION' ? 'TECH_POLICY_HEAD' : 'EXEC_POLICY_HEAD';
          if (d.policy_id && byKey.has(`${tag}:${d.policy_id}`)) edge(m.key,`${tag}:${d.policy_id}`);
        }
        if (m.record_type === 'EXEC_SNAPSHOT') for (const map of members) if (map.record_type === 'MAPPING'
          && map.metadata.canonical_object_kind === 'AGENT_VERSION' && map.metadata.candidate_id === d.candidate_id
          && map.metadata.normalized_object_identity === d.candidate_id && map.metadata.source_connection_id === d.connection_id
          && map.metadata.source_external_type === d.external_type && map.metadata.source_external_id === d.external_id) edge(map.key,m.key);
      }
      if (m.record_type === 'MAPPING') edge(`OBJECT:${d.canonical_object_id}`,m.key);
      if (['OBJECT','RELATIONSHIP','MAPPING'].includes(m.record_type)) edge(m.key,`DECISION:${d.created_by_decision_id}`);
      if (m.record_type === 'DECISION') {
        for (const target of [d.subject_candidate_id,d.relationship_candidate_id]) if (target) edge(m.key,`CANDIDATE:${target}`);
        if (d.subject_candidate_merge_id) for (const other of members) if (other.record_type === 'DECISION' && other.metadata.candidate_merge_id === d.subject_candidate_merge_id) edge(m.key,other.key);
      }
      if (m.record_type === 'PROPOSAL') edge(m.key,`CANDIDATE:${d.agent_version_candidate_id}`);
      if (m.record_type === 'INVOCATION') {
        edge(`DECISION:${d.reconciliation_decision_id}`,m.key);edge(m.key,`AUTHORIZATION:${d.authorization_decision_id}`);
        if (d.review_subject_id) edge(m.key,`REVIEW:${d.review_subject_id}`);
      }
      if (m.record_type === 'PROFILE') { edge(`OBJECT:${m.record_id}`,m.key);edge(m.key,`PROPOSAL:${d.source_proposal_id}`); }
      if (m.record_type === 'APPLICATION') { edge(`PROFILE:${d.canonical_object_id}`,m.key);edge(m.key,`PROPOSAL:${d.proposal_id}`); }
      if (m.record_type === 'JUNCTION') { edge(m.dependencies[0]!,m.key);edge(m.key,m.dependencies[1]!); }
      if (m.record_type === 'CANDIDATE') edge(m.key,`RUN:${d.acquisition_run_id}`);
      if (m.record_type === 'ASSERTION') edge(m.key,`RUN:${d.run_id}`);
    }
    const children = new Map(members.map(m=>[m.key,[] as string[]]));
    for (const [child,ps] of parents) for (const parent of ps) children.get(parent)!.push(child);
    const closure = (seeds: Iterable<string>) => { const found = new Set(seeds),queue=[...found];
      for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i]!)!)if(!found.has(child)){found.add(child);queue.push(child);}return found; };
    const reachable = closure(members.filter(m=>m.record_type === 'OBJECT' || m.record_type === 'RELATIONSHIP').map(m=>m.key));
    const unproven = closure(members.filter(m=>m.temporal.state === 'UNKNOWN' || !reachable.has(m.key)).map(m=>m.key));
    for (const m of members) {
      requireContract(JSON.stringify(m.admitted_by) === JSON.stringify([...parents.get(m.key)!].sort(binarySort)));
      const isUnknown = unproven.has(m.key);
      requireContract(m.admission.state === (isUnknown ? 'UNKNOWN' : 'PROVEN')
        && JSON.stringify(m.admission.reason_codes) === (isUnknown ? '["TEMPORAL_PROOF_UNAVAILABLE"]' : '[]'));
    }
    requireContract(JSON.stringify(proof.components.map(c=>c.component)) === JSON.stringify(COMPONENTS));
    for (const c of proof.components) {
      if (c.complete) requireContract(c.temporal_state === 'PROVEN' && c.reason_codes.length === 0
        && !members.some(m=>m.component === c.component && (m.temporal.state === 'UNKNOWN' || unproven.has(m.key))));
      else requireContract(c.temporal_state === 'UNKNOWN' && JSON.stringify(c.reason_codes) === '["TEMPORAL_PROOF_UNAVAILABLE"]');
      if (c.component === 'TECHNICAL' || c.component === 'EXECUTION' || c.component === 'PROFILE' || c.component === 'RUNS' || (c.component === 'EVIDENCE' && members.some(m=>m.record_type === 'ASSERTION')))
        requireContract(!c.complete);
      if ((c.component === 'IDENTITY' || c.component === 'RECONCILIATION') && [...mergeProven.values()].some(p=>!p)) requireContract(!c.complete);
    }
    return Object.freeze({ type: 'HUB_TENANT_FIELDS_V1' as const, organisation_id: proof.organisation_id,
      effective_at: proof.effective_at, recorded_cutoff: proof.recorded_cutoff,
      /** Component temporal proof is unavailable even when every page was acquired. */
      complete: false as const, pages_complete: true as const, pages_complete_for_database_snapshot: proof.database_snapshot,
      temporal: Object.freeze({ state: 'UNKNOWN' as const, reason_codes: Object.freeze(['TEMPORAL_PROOF_UNAVAILABLE']) }),
      components: proof.components,
      snapshot: Object.freeze({ state: 'ATOMIC' as const, database_snapshot: proof.database_snapshot,
        attestation_ref: Object.freeze({ id: acquisitionId, version: '1', digest: value.proof.digest }),
        completeness_proof_ref: Object.freeze({ id: acquisitionId, version: '1', digest: proof.membership_digest }),
        resolver_ref: Object.freeze({ id: TENANT_FIELDS_RPC, version: proof.resolver_version, digest: proof.resolver_digest }) }),
      acquisition: Object.freeze({ state: 'PARTIAL_ACQUISITION' as const, reason_codes: Object.freeze(['FIELDS_COMPONENT_ONLY_NOT_FULL_SCOPE_MANIFEST']) }),
      evaluation: Object.freeze({ state: 'UNKNOWN' as const, reason_codes: Object.freeze(['FIELDS_METADATA_NOT_ASSURANCE']) }),
      exposure: Object.freeze({ level: 'INTERNAL_REVIEW' as const, state: 'HOLD' as const, reason_codes: Object.freeze(['S3_AND_ADVERSARIAL_REVIEW_PENDING']) }),
      members: Object.freeze(members.map(m => m.record_type.startsWith('TECH_') || m.record_type.startsWith('EXEC_')
        ? Object.freeze({ ...m, diagnostic: Object.freeze({ basis: 'DATABASE_SNAPSHOT_ONLY' as const,
          decided_after_effective_at: diagnosticSourceInstant(m) === null ? null : diagnosticInstant(diagnosticSourceInstant(m)!) > request.effective_at }) }) : m)) });
  } catch { return unknown(); }
}
export type TenantFieldsResult = Awaited<ReturnType<typeof readTenantFields>>;

function diagnosticSourceInstant(member: TenantFieldsMember): string | null {
  return member.metadata.decided_at ?? (member.record_type.endsWith('_STATE') ? member.metadata.recorded_at ?? null : null);
}

/** Source decision times are diagnostics, never the value at effective_at.
 * Compare full PostgreSQL microsecond precision, without Date truncation. */
function diagnosticInstant(value: string): string {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:\+00(?::00)?|Z)$/.exec(value);
  requireContract(m);
  return `${m[1]}T${m[2]}.${(m[3] ?? '').padEnd(6,'0')}Z`;
}
