/** Closed data selections and exact joins over the verified documentary pack. */
import contract from '../../../docs/trust-assurance/v1-hub-read-contract.json' with { type: 'json' };
import { array, enumeration, integer, literal, nullable, object, requireContract, same, text, unique,
  type Schema, type Parsed } from './schema.ts';
import type { HubRef } from './index.ts';
import { PRODUCT_PINS, sha256 } from './product-pack.ts';

const strings = array(text);
const mappingState = enumeration(['MAPPED', 'NOT_MAPPED', 'UNKNOWN']);
const ceiling = enumeration(['FACTUAL_CAPABILITY_ONLY', 'NO_AFFIRMATIVE_CLAIM']);
const sourceRef = object({ source_id: text, locator: text });
export function documentPath(name: string): string { return `docs/trust-assurance/${name}.json`; }
export function productRef(name: string, id = name, version = '1'): HubRef {
  const pin = PRODUCT_PINS.find(pin => pin.path === documentPath(name));
  requireContract(pin);
  return Object.freeze({ id: `${pin.path}#${id}`, version, digest: pin.sha256_lf_utf8 });
}
function record(input: unknown): Record<string, unknown> {
  requireContract(input !== null && typeof input === 'object' && !Array.isArray(input));
  return input as Record<string, unknown>;
}
/** Ignore upstream-only fields; parse only declared selections, never spread a historical result. */
function select<const S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ readonly [K in keyof S]: Parsed<S[K]> }> {
  return input => {
    const raw = record(input);
    return object(shape)(Object.fromEntries(Object.keys(shape).map(key => [key, raw[key]])));
  };
}
const mapping = select({ mapping_id: text, record_version: integer, capability_id: text, capability_version: text,
  framework_version_id: nullable(text), requirement_id: nullable(text), evidence_ids: strings,
  mapping_state: mappingState, applicability: literal('UNKNOWN'), evidence_sufficiency: literal('NOT_ASSESSED'),
  internal_readiness: literal('UNKNOWN'), external_certification_attestation: literal('NOT_ASSERTED'),
  rationale: text, limitation: text });
const capability = select({ capability_id: text, capability_version: text, record_version: integer,
  evidence_ids: strings, mapping_id: text, framework_version_id: nullable(text), requirement_id: nullable(text),
  implementation_proof: enumeration(['PROVEN', 'PARTIALLY_PROVEN', 'NOT_PROVEN', 'UNKNOWN']), implementation_assertion: text,
  current_claim_ceiling: ceiling, mapping_state: mappingState, applicability: literal('UNKNOWN'),
  evidence_availability: text, evidence_currency: literal('UNKNOWN'), sufficiency_review: literal('NOT_ASSESSED'),
  external_certification_attestation: literal('NOT_ASSERTED'), gap_ids: strings, limitations: strings });
const evidence = select({ evidence_id: text, capability_ids: strings, evidence_type: text,
  authority_classification: text, authority_semantics: text, source_commit: text, exact_locator: text,
  content_sha256_lf_utf8: text, execution_status: text, current_verification_status: text,
  ci_status: text, customer_deployment_status: text, operating_effectiveness_status: text,
  certification_status: literal('NOT_ASSERTED'), limitations: strings, assurance_admissibility: text });
const framework = select({ framework_version_id: text, record_version: integer, framework_name: text,
  publisher: text, edition_version: text, authoritative_source_locator: text, source_status: text,
  verification_status: text, source_access: text, licensing_class: text, requirement_content_access: text,
  requirement_population_status: text, notes: text });
const reference = select({ requirement_id: text, framework_version_id: text, record_version: integer,
  source_locator: text, section_locator: text, source_access: text, content_access: text,
  source_verification_state: text, reference_basis: text, mapping_eligibility: text, applicability: literal('UNKNOWN') });
const gap = select({ gap_id: text, record_version: integer, gap_kind: text, title: text, scope: text,
  framework_version_id: nullable(text), requirement_id: nullable(text), capability_ids: strings,
  evidence_ids: strings, current_state: text, status: literal('OPEN'), limitations: strings });
const validity = select({ cutoff: text, effective_scope: text, valid_from: nullable(text), valid_until: nullable(text),
  publication_validity: literal('NOT_GRANTED'), invalidation_triggers: strings });
const claim = select({ claim_id: text, record_version: integer, exact_proposed_wording: text,
  claim_class: enumeration(['FACTUAL_CAPABILITY', 'EVIDENCE_BACKED_ALIGNMENT', 'READINESS_STATEMENT', 'EXTERNAL_CERTIFICATION', 'EXTERNAL_ATTESTATION']),
  organisation_id: literal(null), product_scope: text, capability_ids: strings, evidence_ids: strings,
  mapping_ids: strings, framework_version_ids: strings, requirement_ids: strings, eligibility: literal('INELIGIBLE'),
  claim_ceiling: enumeration(['FACTUAL_CAPABILITY_ONLY', 'EVIDENCE_BACKED_ALIGNMENT_CANDIDATE',
    'NO_READINESS_CLAIM', 'NO_EXTERNAL_CERTIFICATION_CLAIM', 'NO_EXTERNAL_ATTESTATION_CLAIM']),
  mapping_state: mappingState, reviewer_requirement: text, gap_ids: strings,
  external_artifact_ids: array(text), validity, limitations: strings });
const use = select({ claim_id: text, eligibility: literal('INELIGIBLE'), record_access_state: literal('INTERNAL_ONLY'),
  affirmative_use_state: literal('PROHIBITED') });
const effectiveCeiling = select({ capability_id: text, current_claim_ceiling: ceiling });
const definition = select({ kpi_id: text, kpi_version: text, predicate_version: text, title: text,
  scope: enumeration(['PRODUCT', 'TENANT']), kpi_type: enumeration(['COUNT', 'PARTITIONED_COUNT']),
  population_ref: text, grouping_dimensions: strings, execution_status: enumeration(['DEFINITION_ONLY', 'PRODUCT_DOCUMENTARY_ONLY']),
  limitations: strings });
const awardSource = select({ source_id: text, url: text, title: text, edition_ids: strings,
  source_status: text, access_status: text, fingerprint_limitation: text });
const award = select({ award_program_id: text, edition_id: text, official_program_name: text,
  organizer: text, edition_year: integer, edition_status: text, source_ids: strings, source_verification: text,
  application_submission_status: literal('NOT_SUBMITTED'), eligibility_state: literal('UNKNOWN'),
  readiness_state: enumeration(['ELIGIBILITY_UNKNOWN', 'SOURCE_PENDING']), submission_window_state: text,
  readiness_limitations: strings, source_issues: strings, review_state: literal('NOT_REVIEWED'),
  publication_prohibition_state: literal('PROHIBITED'), submission_prohibition_state: literal('PROHIBITED'),
  external_award_state: literal('NOT_ASSERTED'), external_artifact_ids: strings });
const assertion = select({ reference: sourceRef, published_opens_at: nullable(text), published_closes_at: nullable(text),
  timezone: text, date_precision: text, role: text });
const event = select({ event_id: text, award_program_id: text, edition_id: text, event_type: text,
  opens_at: nullable(text), closes_at: nullable(text), timezone: text, date_precision: text,
  source_locator: sourceRef, retrieved_at: text, status: enumeration(['OPEN', 'CLOSED', 'FUTURE', 'UNKNOWN']),
  source_reliability: text, status_basis: text, source_assertions: array(assertion) });

function members<T>(rows: readonly T[], key: (row: T) => string, expected: readonly string[]) {
  unique(rows, key);
  requireContract(rows.length === expected.length && rows.every(row => expected.includes(key(row))));
}
function resolves(ids: readonly string[], rows: readonly { id: string }[]) {
  requireContract(ids.every(id => rows.some(row => row.id === id)));
}

/** Internal semantic gate, also exercised independently with inconsistent S2 fixtures. */
export function projectProductData(documents: Record<string, unknown>) {
  const doc = (name: string) => record(documents[documentPath(name)]);
  const s2 = doc('commercial-claims-register-v0'), e1 = doc('v0-closure-errata-v1');
  requireContract(s2.organisation_id === null && doc('gap-register-v0').organisation_id === null);
  const capabilities = array(capability)(s2.capability_ceilings);
  const claims = array(claim)(s2.claims);
  const mappings = array(mapping)(doc('framework-crosswalk-v0').capability_dispositions);
  const evidences = array(evidence)(doc('evidence-index-v0').evidence);
  const frameworks = array(framework)(doc('framework-source-catalog-v0').framework_versions);
  const references = array(reference)(doc('framework-source-catalog-v0').requirements);
  const gaps = array(gap)(doc('gap-register-v0').gaps);
  const uses = array(use)(record(e1.claim_use_interpretation).records);
  const precedence = record(e1.claim_ceiling_precedence);
  const ceilings = array(effectiveCeiling)(precedence.effective_ceilings);
  requireContract(precedence.controlling_claim_ceiling_source === 'S2_COMMERCIAL_CLAIMS_REGISTER');
  requireContract(precedence.s1_candidate_is_publication_ceiling === false);
  requireContract(precedence.v1_may_use_s1_candidate_as_effective_external_ceiling === false);
  members(capabilities, c => c.capability_id, contract.claim_contract.capability_ceilings.map(c => c.capability_id));
  members(ceilings, c => c.capability_id, capabilities.map(c => c.capability_id));
  members(claims, c => c.claim_id, contract.claim_contract.claim_ids);
  members(uses, c => c.claim_id, contract.claim_contract.claim_ids);
  members(mappings, m => m.capability_id, capabilities.map(c => c.capability_id));
  members(gaps, g => g.gap_id, contract.populations.ASSURANCE_GAPS.member_ids);
  for (const [rows, key] of [[evidences, 'evidence_id'], [mappings, 'mapping_id'], [frameworks, 'framework_version_id'],
    [references, 'requirement_id']] as const) unique(rows as readonly unknown[], row => text(record(row)[key]));
  const evidenceIDs = evidences.map(row => ({ id: row.evidence_id }));
  const capabilityIDs = capabilities.map(row => ({ id: row.capability_id }));
  const gapIDs = gaps.map(row => ({ id: row.gap_id }));
  const frameworkIDs = frameworks.map(row => ({ id: row.framework_version_id }));
  const mappingIDs = mappings.map(row => ({ id: row.mapping_id }));
  const referenceIDs = references.map(row => ({ id: row.requirement_id }));
  for (const cap of capabilities) {
    const expected = contract.claim_contract.capability_ceilings.find(row => row.capability_id === cap.capability_id)!;
    const overlay = ceilings.find(row => row.capability_id === cap.capability_id)!;
    const map = mappings.find(row => row.mapping_id === cap.mapping_id);
    requireContract(expected.current_claim_ceiling === cap.current_claim_ceiling && same(expected, overlay));
    requireContract(map && map.capability_id === cap.capability_id && map.capability_version === cap.capability_version);
    requireContract(same(map.evidence_ids, cap.evidence_ids) && map.framework_version_id === cap.framework_version_id
      && map.requirement_id === cap.requirement_id && map.mapping_state === cap.mapping_state);
    resolves(cap.evidence_ids, evidenceIDs); resolves(cap.gap_ids, gapIDs);
    for (const id of cap.evidence_ids) requireContract(evidences.find(e => e.evidence_id === id)!.capability_ids.includes(cap.capability_id));
    if (cap.framework_version_id) resolves([cap.framework_version_id], frameworkIDs);
    if (cap.requirement_id) requireContract(references.some(r => r.requirement_id === cap.requirement_id && r.framework_version_id === cap.framework_version_id));
  }
  for (const ref of references) resolves([ref.framework_version_id], frameworkIDs);
  for (const row of claims) {
    resolves(row.capability_ids, capabilityIDs); resolves(row.evidence_ids, evidenceIDs); resolves(row.mapping_ids, mappingIDs);
    resolves(row.framework_version_ids, frameworkIDs); resolves(row.requirement_ids, referenceIDs); resolves(row.gap_ids, gapIDs);
    requireContract(row.capability_ids.length > 0 && row.external_artifact_ids.length === 0);
    // Multi-capability claims are constrained by every S2 member, never S1 candidate metadata.
    const controlling = capabilities.filter(cap => row.capability_ids.includes(cap.capability_id));
    requireContract(controlling.length === row.capability_ids.length);
    const historicalByClass = { FACTUAL_CAPABILITY: 'FACTUAL_CAPABILITY_ONLY',
      EVIDENCE_BACKED_ALIGNMENT: 'EVIDENCE_BACKED_ALIGNMENT_CANDIDATE', READINESS_STATEMENT: 'NO_READINESS_CLAIM',
      EXTERNAL_CERTIFICATION: 'NO_EXTERNAL_CERTIFICATION_CLAIM', EXTERNAL_ATTESTATION: 'NO_EXTERNAL_ATTESTATION_CLAIM' };
    requireContract(row.claim_ceiling === historicalByClass[row.claim_class]);
  }
  const corrections = array(select({ claim_id: text, framework_version_id: text, corrected_scoped_mapping_state: literal('UNKNOWN') }))(
    (e1.corrected_interpretations as unknown[]).filter(row => record(row).claim_id !== undefined));
  requireContract(corrections.length === 1 && corrections[0].claim_id === 'CL-CERTIFICATION-01'
    && corrections[0].framework_version_id === 'ISO-IEC-42001-2023-ED1');
  const population = record(record(e1.populations).presentation_exposure_gate_population);
  const exposureMembers = [...strings(population.inherited_ids), ...strings(population.appended_ids)];
  members(exposureMembers, id => id, contract.populations.PRESENTATION_EXPOSURE_GATES.member_ids);
  requireContract(population.scope_expansions_are_new_members === false && population.closure === 'OPEN_UNIVERSE_NOT_EXHAUSTIVE');
  const expansions = array(select({ input_id: text, parent_surface_id: text }))(e1.exposure_scope_expansions);
  requireContract(expansions.length === 1 && expansions[0].input_id === 'L04_PACKAGE_COMPATIBILITY' && expansions[0].parent_surface_id === 'L04');
  const definitions = array(definition)(doc('kpi-framework-v0').definitions);
  requireContract(definitions.length === 11 && definitions.filter(d => d.scope === 'PRODUCT').length === 5);
  unique(definitions, d => d.kpi_id);
  const awardDoc = doc('award-readiness-matrix-v0');
  const awards = array(award)(awardDoc.awards), sources = array(awardSource)(awardDoc.sources);
  const events = array(event)(doc('award-calendar-v0').events);
  requireContract(awards.length === 6 && events.length === 25);
  unique(awards, a => a.edition_id); unique(events, e => e.event_id); unique(sources, s => s.source_id);
  for (const row of awards) {
    resolves(row.source_ids, sources.map(s => ({ id: s.source_id })));
    requireContract(row.external_artifact_ids.length === 0);
  }
  for (const row of events) {
    requireContract(awards.some(a => a.edition_id === row.edition_id && a.award_program_id === row.award_program_id));
    for (const ref of [row.source_locator, ...row.source_assertions.map(a => a.reference)])
      requireContract(sources.some(s => s.source_id === ref.source_id && s.edition_ids.includes(row.edition_id)));
  }
  const withRef = <T>(rows: readonly T[], name: string, id: (row: T) => string) => rows.map(row => ({
    ...row, provenance: productRef(name, id(row)),
  }));
  const euFramework = frameworks.find(f => f.framework_version_id === contract.european_profile.base_reference);
  requireContract(euFramework);
  const euRefs = references.filter(r => contract.european_profile.reference_ids.includes(r.requirement_id));
  members(euRefs, r => r.requirement_id, contract.european_profile.reference_ids);
  return {
    capabilities: withRef(capabilities, 'commercial-claims-register-v0', c => c.capability_id).map(cap => ({
      ...cap, mapping: { ...mappings.find(m => m.mapping_id === cap.mapping_id)!,
        provenance: productRef('framework-crosswalk-v0', cap.mapping_id) },
      evidence_refs: cap.evidence_ids.map(id => productRef('evidence-index-v0', id)),
      framework_ref: cap.framework_version_id ? productRef('framework-source-catalog-v0', cap.framework_version_id) : null,
      reference_ref: cap.requirement_id ? productRef('framework-source-catalog-v0', cap.requirement_id) : null,
    })),
    evidence: withRef(evidences, 'evidence-index-v0', e => e.evidence_id),
    frameworks: withRef(frameworks, 'framework-source-catalog-v0', f => f.framework_version_id).map(f => ({ ...f,
      full_framework_evaluation: { state: 'UNKNOWN' as const, reason_codes: ['NO_COMPLETE_LAWFUL_FULL_FRAMEWORK_POPULATION_IN_PACK'] } })),
    references: withRef(references, 'framework-source-catalog-v0', r => r.requirement_id),
    claims: claims.map(row => ({
      claim_id: row.claim_id, record_version: row.record_version, exact_wording: row.exact_proposed_wording,
      claim_class: row.claim_class, eligibility: row.eligibility, scope: row.product_scope,
      mapping_state: corrections.some(c => c.claim_id === row.claim_id) ? 'UNKNOWN' : row.mapping_state,
      mapping_correction_ref: corrections.some(c => c.claim_id === row.claim_id) ? productRef('v0-closure-errata-v1', 'P3-6') : null,
      controlling_source: 'S2_COMMERCIAL_CLAIMS_REGISTER' as const,
      controlling_ceiling_ref: productRef('commercial-claims-register-v0', `ceilings:${row.capability_ids.join(',')}`),
      current_claim_ceiling: capabilities.some(cap => row.capability_ids.includes(cap.capability_id)
        && cap.current_claim_ceiling === 'NO_AFFIRMATIVE_CLAIM') ? 'NO_AFFIRMATIVE_CLAIM' : 'FACTUAL_CAPABILITY_ONLY',
      controlling_capabilities: row.capability_ids.map(id => ({ capability_id: id,
        current_claim_ceiling: capabilities.find(c => c.capability_id === id)!.current_claim_ceiling,
        source_ref: productRef('commercial-claims-register-v0', id) })),
      record_access: uses.find(u => u.claim_id === row.claim_id)!.record_access_state,
      affirmative_use: uses.find(u => u.claim_id === row.claim_id)!.affirmative_use_state,
      overlay_ref: productRef('v0-closure-errata-v1', row.claim_id),
      required_reviewers: row.reviewer_requirement, validity: row.validity,
      invalidation_triggers: [...row.validity.invalidation_triggers, 'Access or review validity loss'],
      unresolved_gap_refs: row.gap_ids.map(id => productRef('gap-register-v0', id)),
      evidence_refs: row.evidence_ids.map(id => productRef('evidence-index-v0', id)),
      mapping_refs: row.mapping_ids.map(id => productRef('framework-crosswalk-v0', id)),
      framework_refs: row.framework_version_ids.map(id => productRef('framework-source-catalog-v0', id)),
      reference_refs: row.requirement_ids.map(id => productRef('framework-source-catalog-v0', id)),
      exposure_state: 'HOLD' as const, limitations: row.limitations,
      provenance: productRef('commercial-claims-register-v0', row.claim_id),
    })),
    assurance_gaps: { population_id: 'ASSURANCE_GAPS' as const, label: contract.populations.ASSURANCE_GAPS.label,
      completeness: 'HISTORICAL_S2_SET' as const, members: withRef(gaps, 'gap-register-v0', g => g.gap_id) },
    exposure_gates: { population_id: 'PRESENTATION_EXPOSURE_GATES' as const,
      completeness: 'OPEN_UNIVERSE_NOT_EXHAUSTIVE' as const, members: exposureMembers.map(id => ({ id,
        exposure_state: 'HOLD' as const, provenance: productRef('v0-closure-errata-v1', id) })), scope_expansions: expansions },
    certification: { state: 'NOT_ASSERTED' as const, reason_codes: ['NO_AUTHENTICATED_EXTERNAL_ARTIFACT_IN_PACK'],
      provenance: productRef('v0-closure-errata-v1') },
    kpi_definitions: definitions.map(d => ({ definition_ref: productRef('kpi-framework-v0', d.kpi_id, d.kpi_version),
      predicate_version: d.predicate_version, definition_scope: d.scope, kind: d.kpi_type, title: d.title,
      population_ref: d.population_ref, grouping_dimensions: d.grouping_dimensions,
      historical_execution_status: d.execution_status, state: 'DEFINITION_ONLY' as const, limitations: d.limitations })),
    awards: withRef(awards, 'award-readiness-matrix-v0', a => a.edition_id),
    award_sources: withRef(sources, 'award-readiness-matrix-v0', s => s.source_id),
    award_calendar: withRef(events, 'award-calendar-v0', e => e.event_id),
    european_profile: { kind: 'PRODUCT_REFERENCE_PANEL' as const, base_reference: euFramework.framework_version_id,
      reference_refs: euRefs.map(r => productRef('framework-source-catalog-v0', r.requirement_id)),
      operative_law_state: 'UNKNOWN' as const, applicability: 'UNKNOWN' as const,
      source_version_status: { state: euFramework.verification_status, basis: productRef('framework-source-catalog-v0', euFramework.framework_version_id) },
      mapping: 'UNKNOWN' as const, evidence_availability: 'UNKNOWN' as const,
      evidence_sufficiency: 'NOT_ASSESSED' as const, internal_readiness: 'UNKNOWN' as const,
      external_certification_attestation: 'NOT_ASSERTED' as const,
      reason_codes: ['ORIGINAL_OJ_REFERENCE_ONLY', 'QUALIFIED_CURRENT_LAW_AND_APPLICABILITY_REVIEW_MISSING'],
    },
  };
}
export type ProductData = ReturnType<typeof projectProductData>;

/** Deterministic identity of the detached selection, independent of wall clock. */
export function productDataDigest(data: ProductData): string { return sha256(JSON.stringify(data)); }
