/** V1-S4 PRODUCT only. Deterministic, disposable projections; no persistence or tenant reads. */
import { validateHubAccessDenied, validateHubProjection, validateHubRequest, type HubBinding,
  type HubMeasure, type HubMeasureDefinition, type HubProjection, type HubRef, type HubValidationContext } from './index.ts';
import { literal, object, requireContract, same, timestamp } from './schema.ts';
import { projectProductData, productDataDigest, productRef, type ProductData } from './product-data.ts';
import { PRODUCT_DATA_PATHS, PRODUCT_PINS, PRODUCT_PROJECTION_VERSION, readProductDocuments, sha256 } from './product-pack.ts';

export { PRODUCT_PROJECTION_VERSION } from './product-pack.ts';
export type ProductAccessContext = Pick<HubValidationContext, 'verified_organisation_id' | 'access_context' | 'authorize'>;
const requestSchema = object({ mode: literal('PRODUCT_ASSURANCE'), organisation_id: literal(null),
  effective_at: timestamp, recorded_cutoff: timestamp, generated_at: timestamp });
export type ProductRequest = ReturnType<typeof requestSchema>;
const ref = (id: string, digest = sha256(id)): HubRef => Object.freeze({ id, version: PRODUCT_PROJECTION_VERSION, digest });
const algorithm = ref('TA-003-S4_PRODUCT_PROJECTION');
const scope = ref('V0_E1_IMMUTABLE_PRODUCT_PACK', sha256(JSON.stringify(PRODUCT_PINS)));
const limitations = [
  'Pinned historical repository metadata only; no present deployment, customer estate or operating-effectiveness assertion.',
  'All KPI catalogue entries remain definitions; displayed documentary counts are not operational KPI results.',
  'Evidence availability and mapping do not establish sufficiency, legal compliance, readiness or certification.',
  'Exposure membership is a known open-universe subset; separate from historical S2 assurance gaps.',
  'Explicit effective/cutoff coordinates select the fixed pack; dates and conflicts are not refreshed against wall clock.',
  'Publication, controlled demo, tenant assurance, certification and M18 remain HOLD.',
];
function freeze<T>(input: T): T {
  if (input && typeof input === 'object') {
    for (const value of Object.values(input)) freeze(value);
    Object.freeze(input);
  }
  return input;
}

interface CountSelection { id: string; population: string; axis: string; partitions: readonly string[]; values: readonly string[] }
function countSelections(data: ProductData): CountSelection[] {
  return [
    { id: 'CLAIMS_ELIGIBILITY', population: 'CLAIMS', axis: 'eligibility', partitions: ['ELIGIBLE', 'INELIGIBLE', 'UNKNOWN'], values: data.claims.map(c => c.eligibility) },
    { id: 'CLAIMS_RECORD_ACCESS', population: 'CLAIMS', axis: 'record_access', partitions: ['INTERNAL_ONLY'], values: data.claims.map(c => c.record_access) },
    { id: 'CLAIMS_AFFIRMATIVE_USE', population: 'CLAIMS', axis: 'affirmative_use', partitions: ['PROHIBITED'], values: data.claims.map(c => c.affirmative_use) },
    { id: 'CAPABILITY_CEILINGS', population: 'CAPABILITIES', axis: 'current_claim_ceiling', partitions: ['FACTUAL_CAPABILITY_ONLY', 'NO_AFFIRMATIVE_CLAIM'], values: data.capabilities.map(c => c.current_claim_ceiling) },
    { id: 'ASSURANCE_GAPS_OPEN', population: 'ASSURANCE_GAPS', axis: 'historical_gap_status', partitions: ['OPEN'], values: data.assurance_gaps.members.map(g => g.status) },
    { id: 'EXPOSURE_KNOWN_MEMBERS', population: 'KNOWN_PRESENTATION_EXPOSURE_GATES', axis: 'known_membership', partitions: [], values: data.exposure_gates.members.map(() => 'KNOWN_MEMBER') },
    { id: 'CAPABILITY_PROOF', population: 'CAPABILITIES', axis: 'implementation_proof', partitions: ['PROVEN', 'PARTIALLY_PROVEN', 'NOT_PROVEN', 'UNKNOWN'], values: data.capabilities.map(c => c.implementation_proof) },
    { id: 'CAPABILITY_MAPPING', population: 'CAPABILITY_DISPOSITIONS', axis: 'mapping_state', partitions: ['MAPPED', 'NOT_MAPPED', 'UNKNOWN'], values: data.capabilities.map(c => c.mapping.mapping_state) },
  ];
}
const measureSpecs: readonly (readonly [string, string, string, readonly string[]])[] = [
  ['CLAIMS_ELIGIBILITY', 'CLAIMS', 'eligibility', ['ELIGIBLE', 'INELIGIBLE', 'UNKNOWN']],
  ['CLAIMS_RECORD_ACCESS', 'CLAIMS', 'record_access', ['INTERNAL_ONLY']],
  ['CLAIMS_AFFIRMATIVE_USE', 'CLAIMS', 'affirmative_use', ['PROHIBITED']],
  ['CAPABILITY_CEILINGS', 'CAPABILITIES', 'current_claim_ceiling', ['FACTUAL_CAPABILITY_ONLY', 'NO_AFFIRMATIVE_CLAIM']],
  ['ASSURANCE_GAPS_OPEN', 'ASSURANCE_GAPS', 'historical_gap_status', ['OPEN']],
  ['EXPOSURE_KNOWN_MEMBERS', 'KNOWN_PRESENTATION_EXPOSURE_GATES', 'known_membership', []],
  ['CAPABILITY_PROOF', 'CAPABILITIES', 'implementation_proof', ['PROVEN', 'PARTIALLY_PROVEN', 'NOT_PROVEN', 'UNKNOWN']],
  ['CAPABILITY_MAPPING', 'CAPABILITY_DISPOSITIONS', 'mapping_state', ['MAPPED', 'NOT_MAPPED', 'UNKNOWN']],
];
const definitions: readonly HubMeasureDefinition[] = freeze(measureSpecs.map(([id, population, axis, partitions]) => ({
  definition_ref: ref(`S4.DOCUMENTARY.${id}`), predicate_version: PRODUCT_PROJECTION_VERSION,
  mode: 'PRODUCT_ASSURANCE' as const,
  measure_semantics: id === 'EXPOSURE_KNOWN_MEMBERS' ? 'COUNT_OF_KNOWN_MEMBERS_ONLY_OPEN_UNIVERSE_NOT_EXHAUSTIVE' : 'BOUNDED_HISTORICAL_DOCUMENTARY_STATE_COUNT',
  axis_ref: ref(axis), population_ref: ref(population),
  kind: (partitions.length ? 'PARTITIONED_COUNT' : 'COUNT') as 'PARTITIONED_COUNT' | 'COUNT', partition_names: partitions,
})));

function measures(binding: HubBinding, data: ProductData | null, reasons: readonly string[]): HubMeasure[] {
  const selections = data ? countSelections(data) : [];
  return definitions.map(definition => {
    const selection = selections.find(s => `S4.DOCUMENTARY.${s.id}` === definition.definition_ref.id);
    if (selection) {
      requireContract(selection.population === definition.population_ref.id && selection.axis === definition.axis_ref.id
        && same(selection.partitions, definition.partition_names));
      if (definition.kind === 'PARTITIONED_COUNT') requireContract(selection.values.every(value => definition.partition_names.includes(value)));
    }
    return { type: 'COUNT_OBSERVATION_V1', definition,
      evaluation_state: selection ? { state: 'KNOWN', reason_codes: [] } : { state: 'UNKNOWN', reason_codes: reasons },
      value: !selection ? null : definition.kind === 'COUNT'
        ? { kind: 'COUNT', display_count: selection.values.length }
        : { kind: 'PARTITIONED_COUNT', display_partitions: definition.partition_names.map(name => ({ name,
          display_count: selection.values.filter(value => value === name).length })) },
      population_audit_ref: { type: 'AUTHORIZED_DRILLDOWN_V1', binding,
        target_ref: ref(`S4.AUDIT.${definition.definition_ref.id}`), purpose: 'POPULATION_AUDIT',
        authorization_ref: binding.access_context },
    };
  });
}

/**
 * Caller supplies only acquired bytes and explicit times. Access context is trusted in-process,
 * as in S2, never request-deserialized. No tenant source, shared cache, API or UI is present.
 * Source errors return UNKNOWN/null; access denial uses the S2 target-free envelope.
 */
export function projectProductHub(artifacts: unknown, input: unknown, access: ProductAccessContext) {
  const coordinate = requestSchema(input);
  requireContract(access.verified_organisation_id === null);
  const binding: HubBinding = { mode: 'PRODUCT_ASSURANCE', organisation_id: null, scope_ref: scope,
    subject: null, access_context: access.access_context };
  let authorized = false;
  try { authorized = access.authorize(binding, null, 'READ', null) === true; } catch { /* Denied without inspecting sources. */ }
  if (!authorized) return validateHubAccessDenied({ type: 'HUB_ACCESS_DENIED_V1', mode: 'PRODUCT_ASSURANCE', state: 'ACCESS_DENIED' });

  let data: ProductData | null = null;
  let reasons: readonly string[] = [];
  try {
    const source = readProductDocuments(artifacts);
    if (source.state === 'UNKNOWN') reasons = source.reason_codes;
    else {
      try { data = projectProductData(source.documents); }
      catch { reasons = ['S2_OR_PRODUCT_LINEAGE_INCONSISTENT']; }
    }
  } catch { reasons = ['INVALID_PRODUCT_SOURCE_ENVELOPE']; }
  if (coordinate.recorded_cutoff.slice(0, 10) < '2026-10-20') {
    data = null; reasons = ['CUTOFF_PRECEDES_PINNED_PACK'];
  }
  const known = data !== null;
  const expectedMeasures = measures(binding, data, reasons);
  const context: HubValidationContext = {
    ...access, definitions,
    verifyManifest: () => false, verifySnapshot: () => false,
    // Counts are derived from the exact validated member selections above, never caller totals.
    verifyMeasure: (request, measure) => known && same(request.binding, binding)
      && expectedMeasures.some(expected => same(expected, measure)),
  };
  const source_versions = PRODUCT_PINS.filter(pin => PRODUCT_DATA_PATHS.includes(pin.path)).map(pin => ({
    role: 'REPOSITORY' as const, ref: { id: pin.path, version: pin.git_blob, digest: pin.sha256_lf_utf8 },
    read_id: pin.path.includes('framework-source-catalog') ? 'R-FRAMEWORK' : 'R-PRODUCT',
    source_class: pin.path.includes('framework-source-catalog') ? 'PINNED_EXTERNAL_REFERENCE' as const : 'PINNED_PRODUCT_METADATA' as const,
    original_authority_class: 'PINNED_V0_E1_DOCUMENTARY_METADATA', original_trust_state: 'HISTORICAL_BOUNDED_REFERENCE_ONLY',
    organisation_id: null, subject: null, effective_at: coordinate.effective_at, recorded_cutoff: coordinate.recorded_cutoff,
    resolver_ref: algorithm, validity: known ? { state: 'VALID' as const, reason_codes: [] }
      : { state: 'UNKNOWN' as const, reason_codes: reasons },
  }));
  const request = validateHubRequest({ type: 'HUB_READ_REQUEST_V1', binding, manifest: null,
    projection_version: PRODUCT_PROJECTION_VERSION, effective_at: coordinate.effective_at,
    recorded_cutoff: coordinate.recorded_cutoff, source_versions }, context);
  const digest = sha256(JSON.stringify({ request, data_digest: data ? productDataDigest(data) : null, reasons }));
  const projection: HubProjection = validateHubProjection({
    type: 'HUB_PROJECTION_V1', projection_ref: ref('PRODUCT_HUB_V1', digest), request,
    authority: { source_class: 'PINNED_PRODUCT_METADATA', original_authority_ref: productRef('v0-closure-errata-v1') },
    acquisition: known ? { state: 'COMPLETE_FOR_MANIFEST', reason_codes: [] } : { state: 'UNKNOWN', reason_codes: reasons },
    authorization: { state: 'AUTHORIZED', access_context: access.access_context },
    dependency_validity: known ? { state: 'VALID', reason_codes: [] } : { state: 'UNKNOWN', reason_codes: reasons },
    assessment: { state: 'NOT_ASSESSED', reason_codes: ['NO_SUFFICIENCY_OR_READINESS_ASSESSMENT_PERFORMED'] },
    evaluation: known ? { state: 'KNOWN', reason_codes: [] } : { state: 'UNKNOWN', reason_codes: reasons },
    axes: [{ axis_ref: ref('external_certification_attestation'), value: known
      ? { state: 'NOT_ASSERTED', reason_codes: ['NO_AUTHENTICATED_EXTERNAL_ARTIFACT_IN_PACK'], basis: productRef('v0-closure-errata-v1') }
      : { state: 'UNKNOWN', reason_codes: reasons } }],
    snapshot: { state: 'UNKNOWN', reason_codes: ['IMMUTABLE_REPOSITORY_PACK_NO_MUTABLE_DB_SNAPSHOT'] },
    generated_at: coordinate.generated_at, measures: expectedMeasures, drill_down_refs: [],
    exposure: { level: 'INTERNAL_REVIEW', state: 'HOLD', reason_codes: ['NO_EXPOSURE_OR_PUBLICATION_APPROVED'] },
    limitations, claim_use: null, supersedes: null, restatement_reason: null,
  }, context);
  return freeze({ type: 'PRODUCT_HUB_V1' as const, projection, data,
    provenance: { contract_id: 'M17.5-V1-S0', projection_version: PRODUCT_PROJECTION_VERSION,
      pins: PRODUCT_PINS, pin_policy: 'DEC-TA-003-S4-PINS' } });
}
export type ProductHubResult = ReturnType<typeof projectProductHub>;

/** Closed construction boundary: serialize recomputed output, never an arbitrary modified result. */
export function serializeProductHub(artifacts: unknown, request: unknown, access: ProductAccessContext): string {
  return JSON.stringify(projectProductHub(artifacts, request, access));
}
