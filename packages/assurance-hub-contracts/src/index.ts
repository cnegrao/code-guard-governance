/**
 * Trust & Assurance V1-S2. Disposable read metadata, never governance authority.
 * Frozen source: docs/trust-assurance/v1-hub-read-contract.{md,json}, §§1–8/15.
 * No reads, projections, credentials, persistence, arithmetic or exposure grants.
 */
import { CANONICAL_OBJECT_KIND, GOVERNED_RELATIONSHIP_TYPE } from '../../canonical-contracts/src/contracts.ts';
import { array, attest, digest, enumeration, integer, literal, nullable, object, requireContract, same, text, timestamp, union, unique, version, type Parsed } from './schema.ts';
import { HUB_READ_CATALOG } from './read-catalog.ts';
export { HubContractError } from './schema.ts';
export { HUB_READ_CATALOG } from './read-catalog.ts';

const ref = object({ id: text, version, digest });
export type HubRef = Parsed<typeof ref>;
const reasons = array(text, 1);
const limitations = array(text);
const modes = enumeration(['PRODUCT_ASSURANCE', 'TENANT_ASSURANCE']);
const exposureLevel = enumeration(['INTERNAL_REVIEW', 'CONTROLLED_DOCUMENT_WALKTHROUGH', 'CONTROLLED_PRODUCT_DEMO', 'EXTERNAL_PUBLICATION', 'TENANT_ASSURANCE', 'EXTERNAL_CERTIFICATION_ASSERTION']);
const acquisition = union(
  object({ state: literal('COMPLETE_FOR_MANIFEST'), reason_codes: array(text) }),
  object({ state: enumeration(['PARTIAL_ACQUISITION', 'SOURCE_PENDING', 'UNKNOWN']), reason_codes: reasons }),
);
const authorization = union(
  object({ state: literal('AUTHORIZED'), access_context: ref }),
  object({ state: enumeration(['ACCESS_DENIED', 'UNKNOWN']), reason_codes: reasons }),
);
const dependency = union(
  object({ state: literal('VALID'), reason_codes: array(text) }),
  object({ state: enumeration(['DEPENDENCY_INVALID', 'UNKNOWN']), reason_codes: reasons }),
);
const unknown = object({ state: literal('UNKNOWN'), reason_codes: reasons });
const axisState = union(
  object({ state: enumeration(['NOT_MAPPED', 'NOT_APPLICABLE', 'INSUFFICIENT_EVIDENCE', 'SOURCE_PENDING', 'ACCESS_DENIED', 'DEPENDENCY_INVALID', 'NOT_ASSERTED', 'MAPPED']), reason_codes: reasons, basis: ref }),
  unknown,
);
const assessment = union(
  object({ state: enumeration(['NOT_ASSESSED', 'INSUFFICIENT_EVIDENCE']), reason_codes: reasons }),
  unknown,
);
const evaluation = union(
  object({ state: literal('KNOWN'), reason_codes: array(text) }), unknown,
);
const axis = object({ axis_ref: ref, value: axisState });
const endpoint = object({ organisation_id: text, kind: enumeration(Object.values(CANONICAL_OBJECT_KIND)), canonical_object_id: text });
const subject = union(
  object({ tag: literal('CANONICAL_OBJECT'), identity: endpoint, state_ref: ref, creating_decision_ref: ref }),
  object({ tag: literal('RELATIONSHIP_STATE'), organisation_id: text, relationship_id: text, relationship_state_id: text,
    relationship_type: enumeration(Object.values(GOVERNED_RELATIONSHIP_TYPE)), source: endpoint, target: endpoint, state_ref: ref, creating_decision_ref: ref }),
);
export type HubSubject = Parsed<typeof subject>;
const sourcePin = object({
  role: enumeration(['FRAMEWORK', 'MAPPING', 'EVIDENCE', 'STATE', 'DECISION', 'POLICY', 'AUTHORIZATION', 'RESOLVER', 'PROJECTION_ALGORITHM', 'REPOSITORY', 'SOURCE_CONNECTION', 'RUN', 'SNAPSHOT', 'ASSERTION']),
  ref, read_id: enumeration(HUB_READ_CATALOG.map(r => r.read_id)),
  source_class: enumeration(['PINNED_PRODUCT_METADATA', 'PINNED_EXTERNAL_REFERENCE', 'PRINCIPAL_BOUND_AUTHORIZED', 'PRINCIPAL_BOUND_PROJECTION', 'PRIVILEGED_APP_FILTERED', 'UNSAFE_FOR_V1', 'NO_READ_SURFACE']),
  original_authority_class: text, original_trust_state: text,
  organisation_id: nullable(text), subject: nullable(subject),
  effective_at: timestamp, recorded_cutoff: timestamp, resolver_ref: ref,
  validity: dependency,
});
export type HubSourcePin = Parsed<typeof sourcePin>;
const vector = array(sourcePin, 1);
const requirement = object({ framework_version_ref: ref, reference_id: text, record_version: version });
const exclusion = object({ source_ref: ref, rationale: text, review_ref: ref, limitation: text });
const manifestSchema = object({
  type: literal('SCOPE_V1'), scope_ref: ref, supersedes: nullable(ref), mode: literal('TENANT_ASSURANCE'), organisation_id: text,
  intended_assurance_use: object({ purpose: text, audience: text, requested_exposure_level: exposureLevel }),
  selected_framework_versions: array(ref, 1), requirement_population_mode: enumeration(['EXPLICIT_REFERENCE_SET', 'FULL_FRAMEWORK']),
  requirement_population: array(requirement), full_framework_source_proof: nullable(ref),
  governed_subject_population: array(subject),
  allowed_source_connections: array(object({ organisation_id: text, connection_ref: ref, allowed_scope_ref: ref })),
  evidence_source_versions: vector,
  effective_at: timestamp, recorded_cutoff: timestamp, access_permission_context: ref,
  acquisition_completeness_state: acquisition,
  excluded_sources: array(exclusion), population_limitations: limitations, unknown_conditions: array(text),
});
export type HubScopeManifest = Parsed<typeof manifestSchema>;
const productBinding = object({ mode: literal('PRODUCT_ASSURANCE'), organisation_id: literal(null), scope_ref: ref, subject: nullable(ref), access_context: ref });
const tenantBinding = object({ mode: literal('TENANT_ASSURANCE'), organisation_id: text, scope_ref: ref, subject: nullable(subject), access_context: ref });
const binding = union(productBinding, tenantBinding);
export type HubBinding = Parsed<typeof binding>;
const requestSchema = object({ type: literal('HUB_READ_REQUEST_V1'), binding, manifest: nullable(manifestSchema), projection_version: version,
  effective_at: timestamp, recorded_cutoff: timestamp, source_versions: vector });
export type HubReadRequest = Parsed<typeof requestSchema>;
const snapshot = union(
  object({ state: literal('ATOMIC'), attestation_ref: ref, source_versions: vector, effective_at: timestamp, recorded_cutoff: timestamp, completeness_proof_ref: ref, resolver_versions: array(ref, 1) }),
  object({ state: enumeration(['NON_ATOMIC', 'UNKNOWN']), reason_codes: reasons }),
);
const drilldown = object({ type: literal('AUTHORIZED_DRILLDOWN_V1'), binding, target_ref: ref, purpose: enumeration(['SOURCE', 'POPULATION_AUDIT']), authorization_ref: ref });
export type HubDrilldownRef = Parsed<typeof drilldown>;
const measureDefinition = object({ definition_ref: ref, predicate_version: version, mode: modes, measure_semantics: text,
  axis_ref: ref, population_ref: ref, kind: enumeration(['COUNT', 'PARTITIONED_COUNT']), partition_names: array(text) });
export type HubMeasureDefinition = Parsed<typeof measureDefinition>;
const count = union(
  object({ kind: literal('COUNT'), display_count: integer }),
  object({ kind: literal('PARTITIONED_COUNT'), display_partitions: array(object({ name: text, display_count: integer }), 1) }),
);
const measure = object({ type: literal('COUNT_OBSERVATION_V1'), definition: measureDefinition, evaluation_state: evaluation, value: nullable(count), population_audit_ref: drilldown });
export type HubMeasure = Parsed<typeof measure>;
const exposure = object({ level: exposureLevel, state: enumeration(['HOLD', 'UNKNOWN']), reason_codes: reasons });
const claimUse = object({ controlling_ceiling_ref: ref, current_claim_ceiling: text, record_access: literal('INTERNAL_ONLY'), affirmative_use: literal('PROHIBITED') });
const resultSchema = object({
  type: literal('HUB_PROJECTION_V1'), projection_ref: ref, request: requestSchema,
  authority: object({ source_class: enumeration(['PINNED_PRODUCT_METADATA', 'PINNED_EXTERNAL_REFERENCE', 'PRINCIPAL_BOUND_AUTHORIZED', 'PRINCIPAL_BOUND_PROJECTION']), original_authority_ref: ref }),
  acquisition, authorization, dependency_validity: dependency, assessment, evaluation, axes: array(axis),
  snapshot, generated_at: timestamp, measures: array(measure), drill_down_refs: array(drilldown), exposure,
  limitations, claim_use: nullable(claimUse), supersedes: nullable(ref), restatement_reason: nullable(text),
});
export type HubProjection = Parsed<typeof resultSchema>;

/**
 * Supplied ONLY by the trusted server adapter, never decoded from a request.
 * S2 does not authenticate principals or implement any of these read boundaries.
 * Every successful release/cache/drill-down/export rechecks current access.
 * Attestation callbacks must resolve and verify the full binding, not accept a token.
 */
export interface HubValidationContext {
  readonly verified_organisation_id: string | null;
  readonly access_context: HubRef;
  readonly definitions: readonly HubMeasureDefinition[];
  authorize(binding: HubBinding, target: HubRef | null, purpose: 'READ' | 'DRILL_DOWN' | 'POPULATION_AUDIT', authorizationRef: HubRef | null): boolean;
  verifyManifest(manifest: HubScopeManifest): boolean;
  verifySnapshot(request: HubReadRequest, proof: Extract<Parsed<typeof snapshot>, { state: 'ATOMIC' }>): boolean;
  verifyMeasure(request: HubReadRequest, measure: HubMeasure): boolean;
}
function checkSubject(value: HubSubject, organisation: string): void {
  if (value.tag === 'CANONICAL_OBJECT') requireContract(value.identity.organisation_id === organisation);
  else {
    requireContract(value.organisation_id === organisation && value.source.organisation_id === organisation && value.target.organisation_id === organisation);
    requireContract(value.state_ref.id === value.relationship_state_id);
  }
}
function checkBinding(value: HubBinding, context: HubValidationContext): void {
  requireContract(same(value.access_context, context.access_context));
  if (value.mode === 'PRODUCT_ASSURANCE') requireContract(context.verified_organisation_id === null);
  else {
    requireContract(context.verified_organisation_id !== null && value.organisation_id === context.verified_organisation_id);
    if (value.subject) checkSubject(value.subject, value.organisation_id);
  }
}
function checkVector(values: readonly HubSourcePin[], owner: HubBinding, effective: string, cutoff: string): void {
  unique(values, v => `${v.role}:${v.ref.id}`);
  for (const value of values) {
    const catalog = HUB_READ_CATALOG.find(r => r.read_id === value.read_id);
    requireContract(catalog?.source_class === value.source_class);
    requireContract(value.effective_at === effective && value.recorded_cutoff === cutoff);
    requireContract(value.organisation_id === null || value.organisation_id === owner.organisation_id);
    if (owner.mode === 'PRODUCT_ASSURANCE') {
      requireContract(value.organisation_id === null && value.subject === null);
      requireContract(value.source_class === 'PINNED_PRODUCT_METADATA' || value.source_class === 'PINNED_EXTERNAL_REFERENCE');
    } else {
      const nonTenant = value.source_class === 'PINNED_PRODUCT_METADATA' || value.source_class === 'PINNED_EXTERNAL_REFERENCE';
      requireContract(nonTenant ? value.organisation_id === null && value.subject === null : value.organisation_id === owner.organisation_id);
      if (value.subject) checkSubject(value.subject, owner.organisation_id);
    }
  }
}
function checkManifest(manifest: HubScopeManifest, owner: HubBinding, context: HubValidationContext): void {
  requireContract(owner.mode === 'TENANT_ASSURANCE' && manifest.organisation_id === owner.organisation_id && same(manifest.scope_ref, owner.scope_ref));
  requireContract(same(manifest.access_permission_context, owner.access_context));
  unique(manifest.selected_framework_versions, v => v.id);
  unique(manifest.requirement_population, v => `${v.framework_version_ref.id}:${v.reference_id}`);
  unique(manifest.governed_subject_population, v => v.tag === 'CANONICAL_OBJECT' ? `C:${v.identity.canonical_object_id}` : `R:${v.relationship_id}`);
  for (const requirement of manifest.requirement_population) requireContract(manifest.selected_framework_versions.some(f => same(f, requirement.framework_version_ref)));
  for (const value of manifest.governed_subject_population) checkSubject(value, manifest.organisation_id);
  unique(manifest.allowed_source_connections, v => v.connection_ref.id);
  for (const value of manifest.allowed_source_connections) requireContract(value.organisation_id === manifest.organisation_id);
  if (owner.subject) requireContract(manifest.governed_subject_population.some(s => same(s, owner.subject)));
  if (manifest.requirement_population_mode === 'FULL_FRAMEWORK') requireContract(manifest.full_framework_source_proof !== null);
  else requireContract(manifest.full_framework_source_proof === null);
  if (manifest.acquisition_completeness_state.state === 'COMPLETE_FOR_MANIFEST') requireContract(manifest.unknown_conditions.length === 0);
  checkVector(manifest.evidence_source_versions, owner, manifest.effective_at, manifest.recorded_cutoff);
  attest(() => context.verifyManifest(manifest));
}
export function validateHubRequest(input: unknown, context: HubValidationContext): HubReadRequest {
  const value = requestSchema(input);
  checkBinding(value.binding, context);
  checkVector(value.source_versions, value.binding, value.effective_at, value.recorded_cutoff);
  if (value.binding.mode === 'PRODUCT_ASSURANCE') requireContract(value.manifest === null);
  else {
    requireContract(value.manifest !== null);
    checkManifest(value.manifest, value.binding, context);
    requireContract(value.manifest.effective_at === value.effective_at && value.manifest.recorded_cutoff === value.recorded_cutoff);
    requireContract(value.manifest.evidence_source_versions.every(pin => value.source_versions.some(source => same(source, pin))));
  }
  // Target-free denial: no subject lookups, counts or existence probes in S2.
  attest(() => context.authorize(value.binding, null, 'READ', null));
  return value;
}
export function validateHubDrilldown(input: unknown, request: HubReadRequest, context: HubValidationContext): HubDrilldownRef {
  const checkedRequest = validateHubRequest(request, context);
  const value = drilldown(input);
  requireContract(same(value.binding, checkedRequest.binding));
  attest(() => context.authorize(value.binding, value.target_ref, value.purpose === 'POPULATION_AUDIT' ? 'POPULATION_AUDIT' : 'DRILL_DOWN', value.authorization_ref));
  return value;
}
function checkMeasure(value: HubMeasure, request: HubReadRequest, context: HubValidationContext, complete: boolean): void {
  const definition = value.definition;
  requireContract(definition.mode === request.binding.mode);
  requireContract(context.definitions.some(d => same(measureDefinition(d), definition)));
  unique(definition.partition_names, n => n);
  validateHubDrilldown(value.population_audit_ref, request, context);
  requireContract(value.population_audit_ref.purpose === 'POPULATION_AUDIT');
  if (definition.kind === 'COUNT') requireContract(definition.partition_names.length === 0);
  else requireContract(definition.partition_names.length > 0);
  if (value.evaluation_state.state === 'UNKNOWN') requireContract(value.value === null);
  else {
    requireContract(complete && value.value !== null && value.value.kind === definition.kind);
    if (value.value.kind === 'PARTITIONED_COUNT') {
      unique(value.value.display_partitions, p => p.name);
      requireContract(same(value.value.display_partitions.map(p => p.name), definition.partition_names));
    }
    // This future boundary verifies complete authorized membership, predicate
    // dependencies, conservation and ZERO_V1. A declaration in input is no proof.
    attest(() => context.verifyMeasure(request, value));
  }
}
export function validateHubProjection(input: unknown, context: HubValidationContext): HubProjection {
  const value = resultSchema(input);
  const request = validateHubRequest(value.request, context);
  requireContract(value.projection_ref.version === request.projection_version);
  requireContract(value.authorization.state === 'AUTHORIZED' && same(value.authorization.access_context, request.binding.access_context));
  requireContract(value.axes.every(a => a.value.state !== 'ACCESS_DENIED'));
  requireContract((value.supersedes === null) === (value.restatement_reason === null));
  unique(value.axes, a => a.axis_ref.id);
  unique(value.measures, m => m.definition.definition_ref.id);
  const tenant = request.binding.mode === 'TENANT_ASSURANCE';
  const pinned = (state: string) => state === 'PINNED_PRODUCT_METADATA' || state === 'PINNED_EXTERNAL_REFERENCE';
  requireContract(tenant ? !pinned(value.authority.source_class) : pinned(value.authority.source_class));
  if (tenant) requireContract(value.claim_use === null);
  if (value.snapshot.state === 'ATOMIC') {
    const proof = value.snapshot;
    requireContract(same(proof.source_versions, request.source_versions) && proof.effective_at === request.effective_at && proof.recorded_cutoff === request.recorded_cutoff);
    attest(() => context.verifySnapshot(request, proof));
  }
  const complete = value.acquisition.state === 'COMPLETE_FOR_MANIFEST' && value.dependency_validity.state === 'VALID'
    && request.source_versions.every(s => s.validity.state === 'VALID')
    && (!tenant || (value.snapshot.state === 'ATOMIC' && request.manifest?.acquisition_completeness_state.state === 'COMPLETE_FOR_MANIFEST'));
  if (!complete) {
    requireContract(value.evaluation.state === 'UNKNOWN');
    requireContract(value.axes.every(a => a.value.state === 'UNKNOWN'));
    requireContract(value.measures.every(m => m.evaluation_state.state === 'UNKNOWN' && m.value === null));
  }
  if (value.evaluation.state === 'UNKNOWN') requireContract(value.measures.every(m => m.evaluation_state.state === 'UNKNOWN' && m.value === null));
  if (tenant && value.evaluation.state === 'KNOWN') {
    requireContract(request.source_versions.every(s => s.organisation_id === null
      ? s.source_class === 'PINNED_EXTERNAL_REFERENCE' || s.source_class === 'PINNED_PRODUCT_METADATA'
      : s.source_class === 'PRINCIPAL_BOUND_AUTHORIZED' || s.source_class === 'PRINCIPAL_BOUND_PROJECTION'));
  }
  for (const m of value.measures) checkMeasure(m, request, context, complete);
  for (const d of value.drill_down_refs) validateHubDrilldown(d, request, context);
  return value;
}

/** A denial response is a distinct, target-free envelope. Never serialize a denied projection. */
const denial = object({ type: literal('HUB_ACCESS_DENIED_V1'), mode: modes, state: literal('ACCESS_DENIED') });
export type HubAccessDenied = Parsed<typeof denial>;
export function validateHubAccessDenied(input: unknown): HubAccessDenied { return denial(input); }

const cacheSchema = object({ type: literal('HUB_CACHE_KEY_V1'), request: requestSchema });
export type HubCacheKey = Parsed<typeof cacheSchema>;
export function validateHubCacheKey(input: unknown, request: HubReadRequest, context: HubValidationContext): HubCacheKey {
  const value = cacheSchema(input);
  const checked = validateHubRequest(request, context);
  validateHubRequest(value.request, context);
  requireContract(same(value.request, checked));
  return value;
}
const presentation = object({ renderer: enumeration(['COUNT', 'PARTITIONED_COUNT', 'STATE', 'DEFINITION']),
  operation: enumeration(['DISPLAY_INTEGER', 'DISPLAY_CLOSED_PARTITIONS', 'FILTER_DECLARED_DIMENSION', 'DRILL_DOWN_AUTHORIZED']),
  definition_ref: nullable(ref), axis_ref: nullable(ref), population_ref: nullable(ref) });
export type HubPresentation = Parsed<typeof presentation>;
export function validateHubPresentation(input: unknown): HubPresentation {
  const value = presentation(input);
  requireContract((value.renderer === 'COUNT' && value.operation !== 'DISPLAY_CLOSED_PARTITIONS') ||
    (value.renderer === 'PARTITIONED_COUNT' && value.operation !== 'DISPLAY_INTEGER') ||
    ((value.renderer === 'STATE' || value.renderer === 'DEFINITION') && (value.operation === 'FILTER_DECLARED_DIMENSION' || value.operation === 'DRILL_DOWN_AUTHORIZED')));
  if (value.renderer === 'COUNT' || value.renderer === 'PARTITIONED_COUNT') requireContract(value.definition_ref && value.axis_ref && value.population_ref);
  return value;
}
const exportSchema = object({ type: literal('HUB_EXPORT_V1'), channel: enumeration(['CLIENT', 'EXPORT', 'EXPLANATION_TOOL']), request: requestSchema, projections: array(resultSchema), presentation: array(presentation) });
export type HubExport = Parsed<typeof exportSchema>;
export function validateHubExport(input: unknown, context: HubValidationContext): HubExport {
  const value = exportSchema(input);
  const request = validateHubRequest(value.request, context);
  for (const result of value.projections) {
    requireContract(same(result.request, request));
    validateHubProjection(result, context);
  }
  for (const spec of value.presentation) {
    validateHubPresentation(spec);
    if (spec.definition_ref) requireContract(value.projections.some(p => p.measures.some(m => same(m.definition.definition_ref, spec.definition_ref)
      && m.definition.kind === spec.renderer && same(m.definition.axis_ref, spec.axis_ref) && same(m.definition.population_ref, spec.population_ref))));
  }
  return value;
}
export function serializeHubProjection(input: unknown, context: HubValidationContext): string { return JSON.stringify(validateHubProjection(input, context)); }
export function serializeHubExport(input: unknown, context: HubValidationContext): string { return JSON.stringify(validateHubExport(input, context)); }

/** Identity proof is a separate authorized boundary, never embedded in generic counts. */
const auditSchema = object({ type: literal('HUB_POPULATION_AUDIT_V1'), authorization_ref: drilldown, definition: measureDefinition,
  selection_rule_ref: ref, deduplication_rule_ref: ref, selected_members: array(ref),
  partitions: array(object({ name: text, members: array(ref), member_digest: digest }), 1),
  selected_member_digest: digest, exclusions: array(exclusion), unknown_conditions: array(text),
  source_versions: vector, completeness: literal('COMPLETE_FOR_MANIFEST') });
export type HubPopulationAudit = Parsed<typeof auditSchema>;
export interface HubAuditValidationContext extends HubValidationContext {
  /** Checks selection/predicate decisions, reproducible digests and exact version pins. */
  verifyAudit(request: HubReadRequest, audit: HubPopulationAudit): boolean;
}
export function validateHubPopulationAudit(input: unknown, request: HubReadRequest, context: HubAuditValidationContext): HubPopulationAudit {
  const value = auditSchema(input);
  const checked = validateHubRequest(request, context);
  validateHubDrilldown(value.authorization_ref, checked, context);
  requireContract(value.authorization_ref.purpose === 'POPULATION_AUDIT');
  requireContract(value.definition.mode === checked.binding.mode && context.definitions.some(d => same(measureDefinition(d), value.definition)));
  requireContract(value.unknown_conditions.length === 0 && same(value.source_versions, checked.source_versions));
  unique(value.selected_members, m => m.id);
  unique(value.partitions, p => p.name);
  if (value.definition.kind === 'PARTITIONED_COUNT') requireContract(same(value.partitions.map(p => p.name), value.definition.partition_names));
  const members = value.partitions.flatMap(p => p.members);
  unique(members, m => m.id);
  requireContract(members.length === value.selected_members.length && members.every(m => value.selected_members.some(s => same(m, s))));
  attest(() => context.verifyAudit(checked, value));
  return value;
}
