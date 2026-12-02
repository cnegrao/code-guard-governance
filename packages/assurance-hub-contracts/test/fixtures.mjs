// Synthetic contract fixtures only. Callbacks simulate trusted future adapters;
// they are not evidence of principal authentication, SQL reads or projection execution.
export const ref = (id, version = 'v1') => ({ id, version, digest: 'a'.repeat(64) });
export const effective = '2026-12-02T12:34:56.123456Z';
export const cutoff = '2026-12-02T12:35:01.987654Z';
export const clone = value => structuredClone(value);
export function fixture(tenant = false) {
  const mode = tenant ? 'TENANT_ASSURANCE' : 'PRODUCT_ASSURANCE';
  const organisation_id = tenant ? 'org-verified' : null;
  const access_context = ref('access-current');
  const scope_ref = ref(tenant ? 'scope-tenant' : 'scope-product');
  const subject = { tag: 'CANONICAL_OBJECT', identity: { organisation_id, kind: 'AGENT', canonical_object_id: 'agent-1' }, state_ref: ref('state-1'), creating_decision_ref: ref('decision-1') };
  const binding = { mode, organisation_id, scope_ref, subject: tenant ? subject : ref('product-pack'), access_context };
  const source = { role: tenant ? 'STATE' : 'REPOSITORY', ref: ref('source-1'), read_id: tenant ? 'R-M16-PASSPORT' : 'R-PRODUCT', source_class: tenant ? 'PRINCIPAL_BOUND_PROJECTION' : 'PINNED_PRODUCT_METADATA',
    original_authority_class: tenant ? 'M16_ORIGINAL_GOVERNED_DECISION' : 'REPOSITORY_DOCUMENTARY_EVIDENCE', original_trust_state: tenant ? 'VALIDATED' : 'NOT_APPLICABLE',
    organisation_id, subject: tenant ? subject : null, effective_at: effective, recorded_cutoff: cutoff, resolver_ref: ref('resolver-1'), validity: { state: 'VALID', reason_codes: [] } };
  const manifest = tenant ? { type: 'SCOPE_V1', scope_ref, supersedes: null, mode, organisation_id,
    intended_assurance_use: { purpose: 'Internal scoped review', audience: 'Authorized reviewers', requested_exposure_level: 'INTERNAL_REVIEW' },
    selected_framework_versions: [ref('framework-1')], requirement_population_mode: 'EXPLICIT_REFERENCE_SET',
    requirement_population: [{ framework_version_ref: ref('framework-1'), reference_id: 'reference-1', record_version: 'v1' }], full_framework_source_proof: null,
    governed_subject_population: [subject], allowed_source_connections: [{ organisation_id, connection_ref: ref('connection-1'), allowed_scope_ref: ref('connection-scope-1') }],
    evidence_source_versions: [source], effective_at: effective, recorded_cutoff: cutoff, access_permission_context: access_context,
    acquisition_completeness_state: { state: 'COMPLETE_FOR_MANIFEST', reason_codes: [] }, excluded_sources: [], population_limitations: ['One explicit reference only'], unknown_conditions: [] } : null;
  const request = { type: 'HUB_READ_REQUEST_V1', binding, manifest, projection_version: 'v1', effective_at: effective, recorded_cutoff: cutoff, source_versions: [source] };
  const definition = { definition_ref: ref('definition-1'), predicate_version: 'v1', mode, measure_semantics: 'Exact declared categorical observation',
    axis_ref: ref('mapping-axis'), population_ref: ref('bounded-references'), kind: 'COUNT', partition_names: [] };
  const drilldown = { type: 'AUTHORIZED_DRILLDOWN_V1', binding, target_ref: ref('audit-1'), purpose: 'POPULATION_AUDIT', authorization_ref: ref('authorization-1') };
  const measure = { type: 'COUNT_OBSERVATION_V1', definition, evaluation_state: { state: 'KNOWN', reason_codes: [] }, value: { kind: 'COUNT', display_count: 1 }, population_audit_ref: drilldown };
  const projection = { type: 'HUB_PROJECTION_V1', projection_ref: ref('projection-1'), request,
    authority: { source_class: source.source_class, original_authority_ref: ref('authority-upstream') },
    acquisition: { state: 'COMPLETE_FOR_MANIFEST', reason_codes: [] }, authorization: { state: 'AUTHORIZED', access_context }, dependency_validity: { state: 'VALID', reason_codes: [] },
    assessment: { state: 'NOT_ASSESSED', reason_codes: ['WORKFLOW_NOT_PERFORMED'] }, evaluation: { state: 'KNOWN', reason_codes: [] },
    axes: [{ axis_ref: ref('mapping-axis'), value: { state: 'NOT_MAPPED', reason_codes: ['NO_REVIEWED_MAPPING'], basis: ref('mapping-review-1') } }],
    snapshot: { state: 'ATOMIC', attestation_ref: ref('snapshot-1'), source_versions: [source], effective_at: effective, recorded_cutoff: cutoff, completeness_proof_ref: ref('complete-1'), resolver_versions: [ref('resolver-1')] },
    generated_at: '2026-12-02T13:00:00.000001Z', measures: [measure], drill_down_refs: [drilldown], exposure: { level: 'INTERNAL_REVIEW', state: 'HOLD', reason_codes: ['NO_EXPOSURE_GRANTED'] },
    limitations: ['Synthetic bounded contract fixture; no assurance verdict'], claim_use: null, supersedes: null, restatement_reason: null };
  const context = { verified_organisation_id: organisation_id, access_context, definitions: [definition],
    authorize: () => true, verifyManifest: () => true, verifySnapshot: () => true, verifyMeasure: () => true, verifyAudit: () => true };
  return { request, projection, context, measure, definition, drilldown, manifest };
}
export function unknownProjection(value, reason = 'UNESTABLISHED_DEPENDENCY') {
  const result = clone(value);
  result.evaluation = { state: 'UNKNOWN', reason_codes: [reason] };
  result.axes = result.axes.map(a => ({ axis_ref: a.axis_ref, value: { state: 'UNKNOWN', reason_codes: [reason] } }));
  result.measures = result.measures.map(m => ({ ...m, evaluation_state: { state: 'UNKNOWN', reason_codes: [reason] }, value: null }));
  return result;
}
export function exportFixture(f) {
  return { type: 'HUB_EXPORT_V1', channel: 'EXPORT', request: f.request, projections: [f.projection],
    presentation: [{ renderer: 'COUNT', operation: 'DISPLAY_INTEGER', definition_ref: f.definition.definition_ref, axis_ref: f.definition.axis_ref, population_ref: f.definition.population_ref }] };
}
