import type { HubRef } from '../../../../packages/assurance-hub-contracts/src/index';
import type { ProductHubResult } from '../../../../packages/assurance-hub-contracts/src/product';
import { type HubView } from './views';

type Product = Extract<ProductHubResult, { type: 'PRODUCT_HUB_V1' }>;
type Data = NonNullable<Product['data']>;
type Value = string | readonly string[] | null;
export interface HubRecord {
  id: string; title: string; fields: readonly { name: string; value: Value }[];
  provenance: readonly HubRef[]; limitations: readonly string[];
  links: readonly { view: HubView; record: string }[];
}
export interface HubSection {
  id: string; title: string; boundary: string; records: readonly HubRecord[];
}
const ref = (r: HubRef): HubRef => ({ id: r.id, version: r.version, digest: r.digest });
const refs = (rows: readonly HubRef[]) => rows.map(ref);
const strings = (rows: readonly string[]) => rows.map(v => v);
/** Only named scalar/string-array fields may cross the boundary. Nested objects never pass through. */
function fields<T, K extends keyof T & string>(row: T, keys: readonly K[]) {
  return keys.map(name => {
    const value = row[name];
    if (value === null) return { name, value: null };
    if (typeof value === 'string' || typeof value === 'number') return { name, value: String(value) };
    if (Array.isArray(value) && value.every(v => typeof v === 'string')) return { name, value: strings(value) };
    throw Error('Invalid Hub display field');
  });
}
const links = (view: HubView, ids: readonly string[]) => ids.map(record => ({ view, record }));
const refLinks = (view: HubView, rows: readonly HubRef[]) => links(view, rows.map(r => r.id.split('#')[1]));
const section = (id: string, title: string, boundary: string, records: readonly HubRecord[]): HubSection => ({ id, title, boundary, records });
// Frozen read-contract §12/13 dependencies, not a new containment assessment.
const legacyInputs: Record<HubView, readonly string[]> = {
  overview: ['L01', 'L02', 'L03', 'L04', 'LX01', 'LX02', 'LX03', 'LX04', 'LX06', 'LX07', 'LX08_AUDIT_TRAIL', 'LX09_DORMANT_PDF_GENERATORS'],
  capabilities: ['L01', 'L02', 'L04', 'LX01', 'LX03', 'LX04', 'LX05', 'LX07'],
  evidence: ['L01', 'L03', 'L04', 'LX01', 'LX03', 'LX05', 'LX06', 'LX07', 'LX08_AUDIT_TRAIL'],
  frameworks: ['LX03'], references: ['L01', 'LX01', 'LX03', 'LX06', 'LX07', 'LX08_AUDIT_TRAIL'],
  gaps: [], claims: ['L01', 'L02', 'L03', 'L04', 'L05', 'LX08_AUDIT_TRAIL', 'LX09_DORMANT_PDF_GENERATORS'],
  certification: ['L01', 'L02', 'L03', 'L04', 'L05', 'LX08_AUDIT_TRAIL', 'LX09_DORMANT_PDF_GENERATORS'],
  awards: [], 'kpi-definitions': ['LX02', 'LX04', 'LX05'],
  'european-profile': ['L01', 'L02', 'L03', 'L04', 'L05', 'LX01', 'LX02', 'LX03', 'LX06', 'LX07', 'LX08_AUDIT_TRAIL', 'LX09_DORMANT_PDF_GENERATORS'],
};

/** Explicit per-view field allowlists. No object spread, raw pack, historical KPI result or generic measure. */
function selectSections(view: HubView, d: Data, p: Product): HubSection[] {
  switch (view) {
    case 'overview': return [section('product', 'Product assurance', 'Pinned repository metadata; no tenant operating-effectiveness conclusion.', [{
      id: 'product', title: 'Independent assurance states', fields: [
        { name: 'assessment', value: p.projection.assessment.state },
        { name: 'certification', value: d.certification.state },
        { name: 'operative_law', value: d.european_profile.operative_law_state },
        { name: 'applicability', value: d.european_profile.applicability },
        { name: 'exposure', value: p.projection.exposure.state },
      ], provenance: [ref(d.certification.provenance), ref(d.european_profile.source_version_status.basis)],
      limitations: strings(p.projection.limitations), links: [],
    }])];
    case 'capabilities': return [section('capabilities', 'Capabilities', 'S2 controls the current claim ceiling; mapping does not establish satisfaction.', d.capabilities.map(c => ({
      id: c.capability_id, title: c.capability_id,
      fields: [...fields(c, ['capability_version', 'record_version', 'implementation_proof', 'implementation_assertion',
        'current_claim_ceiling', 'mapping_state', 'applicability', 'evidence_availability', 'evidence_currency',
        'sufficiency_review', 'external_certification_attestation']),
        ...fields(c.mapping, ['mapping_id', 'record_version', 'rationale', 'limitation', 'internal_readiness'])],
      provenance: [ref(c.provenance), ref(c.mapping.provenance), ...refs(c.evidence_refs),
        ...(c.framework_ref ? [ref(c.framework_ref)] : []), ...(c.reference_ref ? [ref(c.reference_ref)] : [])],
      limitations: strings(c.limitations), links: [...links('evidence', c.evidence_ids), ...links('gaps', c.gap_ids),
        ...links('frameworks', c.framework_version_id ? [c.framework_version_id] : []),
        ...links('references', c.requirement_id ? [c.requirement_id] : [])],
    })))];
    case 'evidence': return [section('evidence', 'Evidence references', 'Availability does not establish sufficiency. Source authority and historical execution remain separate.', d.evidence.map(e => ({
      id: e.evidence_id, title: e.evidence_id,
      fields: fields(e, ['evidence_type', 'authority_classification', 'authority_semantics', 'source_commit', 'exact_locator',
        'content_sha256_lf_utf8', 'execution_status', 'current_verification_status', 'ci_status', 'customer_deployment_status',
        'operating_effectiveness_status', 'certification_status', 'assurance_admissibility']),
      provenance: [ref(e.provenance)], limitations: strings(e.limitations), links: links('capabilities', e.capability_ids),
    })))];
    case 'frameworks': return [section('frameworks', 'Pinned framework editions', 'Bibliographic metadata only; pending licensed populations remain UNKNOWN.', d.frameworks.map(f => ({
      id: f.framework_version_id, title: f.framework_name,
      fields: [...fields(f, ['framework_version_id', 'record_version', 'publisher', 'edition_version', 'authoritative_source_locator',
        'source_status', 'verification_status', 'source_access', 'licensing_class', 'requirement_content_access', 'requirement_population_status']),
        { name: 'full_framework_evaluation', value: f.full_framework_evaluation.state },
        { name: 'reason_codes', value: strings(f.full_framework_evaluation.reason_codes) }],
      provenance: [ref(f.provenance)], limitations: [f.notes],
      links: links('references', d.references.filter(r => r.framework_version_id === f.framework_version_id).map(r => r.requirement_id)),
    })))];
    case 'references': return [section('references', 'Bounded public references', 'MAPPED is not satisfied. Tenant subject/decision traversal is HOLD pending S5.', d.references.map(r => ({
      id: r.requirement_id, title: r.requirement_id,
      fields: fields(r, ['framework_version_id', 'record_version', 'source_locator', 'section_locator', 'source_access',
        'content_access', 'source_verification_state', 'reference_basis', 'mapping_eligibility', 'applicability']),
      provenance: [ref(r.provenance)], limitations: ['Bounded reference; no full-framework or legal applicability conclusion.'],
      links: [...links('frameworks', [r.framework_version_id]), ...links('capabilities', d.capabilities.filter(c => c.requirement_id === r.requirement_id).map(c => c.capability_id))],
    })))];
    case 'gaps': return [
      section('ASSURANCE_GAPS', 'Historical S2 assurance gaps', d.assurance_gaps.completeness, d.assurance_gaps.members.map(g => ({
        id: g.gap_id, title: g.title, fields: fields(g, ['gap_kind', 'record_version', 'scope', 'framework_version_id', 'requirement_id', 'current_state', 'status']),
        provenance: [ref(g.provenance)], limitations: strings(g.limitations),
        links: [...links('capabilities', g.capability_ids), ...links('evidence', g.evidence_ids)],
      }))),
      section('PRESENTATION_EXPOSURE_GATES', 'Presentation / exposure gates', d.exposure_gates.completeness, d.exposure_gates.members.map(g => ({
        id: g.id, title: g.id, fields: fields(g, ['exposure_state']), provenance: [ref(g.provenance)],
        limitations: ['Known historical E1 input; no present exposure approval or exhaustive containment assertion.',
          ...(g.id === 'L04' ? ['L04_PACKAGE_COMPATIBILITY expands L04; it is not another population member.'] : []),
          ...(g.id === 'L05' ? ['SAFE is limited to its original narrow guard; it does not approve this Hub.'] : []),
          ...(g.id === 'LX08_AUDIT_TRAIL' ? ['No audit payload is read here. Principal-bound reads, EMPTY/missing/UNKNOWN semantics and independent security acceptance remain separate.'] : [])],
        links: [],
      }))),
    ];
    case 'claims': return [section('claims', 'Internal claim records', 'Exact proposed wording below is ineligible for affirmative use. S1 mapping candidates never control the ceiling.', d.claims.map(c => ({
      id: c.claim_id, title: c.claim_id,
      fields: [...fields(c, ['record_version', 'exact_wording', 'claim_class', 'eligibility', 'scope', 'mapping_state', 'controlling_source',
        'current_claim_ceiling', 'record_access', 'affirmative_use', 'required_reviewers', 'invalidation_triggers', 'exposure_state']),
        ...fields(c.validity, ['cutoff', 'effective_scope', 'valid_from', 'valid_until', 'publication_validity']),
        { name: 'controlling_capabilities', value: c.controlling_capabilities.map(cap => `${cap.capability_id}: ${cap.current_claim_ceiling}`) }],
      provenance: [ref(c.provenance), ref(c.controlling_ceiling_ref), ref(c.overlay_ref),
        ...refs(c.controlling_capabilities.map(cap => cap.source_ref)), ...(c.mapping_correction_ref ? [ref(c.mapping_correction_ref)] : []),
        ...refs(c.mapping_refs)], limitations: strings(c.limitations),
      links: [...links('capabilities', c.controlling_capabilities.map(cap => cap.capability_id)), ...refLinks('evidence', c.evidence_refs),
        ...refLinks('gaps', c.unresolved_gap_refs), ...refLinks('frameworks', c.framework_refs), ...refLinks('references', c.reference_refs)],
    })))];
    case 'certification': return [section('certification', 'Certification & attestation', 'A positive assertion requires an independently authenticated external artifact matching exact issuer, subject, scope, framework/version, validity and revocation basis.', [{
      id: 'certification', title: 'External certification', fields: fields(d.certification, ['state', 'reason_codes']),
      provenance: [ref(d.certification.provenance)], limitations: ['Readiness, mapping, tests, ledger integrity, internal review and awards cannot establish certification.'], links: [],
    }])];
    case 'awards': return [
      section('editions', 'Award editions', 'Organizer metadata does not establish applicant eligibility or an award outcome.', d.awards.map(a => ({
        id: a.edition_id, title: a.official_program_name,
        fields: fields(a, ['award_program_id', 'edition_id', 'organizer', 'edition_year', 'edition_status', 'source_ids', 'source_verification',
          'application_submission_status', 'eligibility_state', 'readiness_state', 'submission_window_state', 'source_issues', 'review_state',
          'publication_prohibition_state', 'submission_prohibition_state', 'external_award_state']),
        provenance: [ref(a.provenance)], limitations: strings(a.readiness_limitations), links: links('awards', a.source_ids),
      }))),
      section('calendar', 'Source-pinned calendar', 'Historical dates, precision, timezone and conflicting source assertions are preserved; no live refresh.', d.award_calendar.map(e => ({
        id: e.event_id, title: e.event_id,
        fields: [...fields(e, ['award_program_id', 'edition_id', 'event_type', 'opens_at', 'closes_at', 'timezone', 'date_precision',
          'retrieved_at', 'status', 'source_reliability', 'status_basis']),
          { name: 'source_locator', value: `${e.source_locator.source_id}: ${e.source_locator.locator}` },
          { name: 'source_assertions', value: e.source_assertions.map(a => `${a.reference.source_id}: ${a.reference.locator}; opens ${a.published_opens_at ?? 'UNKNOWN'}; closes ${a.published_closes_at ?? 'UNKNOWN'}; timezone ${a.timezone}; precision ${a.date_precision}; ${a.role}`) }],
        provenance: [ref(e.provenance)], limitations: ['Conflicts and missing source dates remain unresolved; no eligibility, submission or outcome approval.'],
        links: links('awards', [e.edition_id, e.source_locator.source_id]),
      }))),
      section('sources', 'Organizer sources', 'Historical source fingerprints and access limitations.', d.award_sources.map(s => ({
        id: s.source_id, title: s.title, fields: fields(s, ['source_id', 'url', 'edition_ids', 'source_status', 'access_status']),
        provenance: [ref(s.provenance)], limitations: [s.fingerprint_limitation], links: links('awards', s.edition_ids),
      }))),
    ];
    case 'kpi-definitions': return [section('definitions', 'KPI definitions', 'Definitions only; no calculated value or operational evaluation. TENANT definitions describe a future contract, not tenant data.', d.kpi_definitions.map(k => ({
      id: k.definition_ref.id.split('#')[1], title: k.title,
      fields: fields(k, ['predicate_version', 'definition_scope', 'kind', 'population_ref', 'grouping_dimensions', 'historical_execution_status', 'state']),
      provenance: [ref(k.definition_ref)], limitations: [...strings(k.limitations), ...(k.definition_scope === 'TENANT' ? ['HOLD — tenant execution depends on S5.'] : [])], links: [],
    })))];
    case 'european-profile': return [section('european-profile', 'European reference panel', 'Original OJ base text is a bounded reference. Qualified current-law and applicability review is pending S6.', [{
      id: 'european-profile', title: 'Seven independent axes',
      fields: [...fields(d.european_profile, ['kind', 'base_reference', 'operative_law_state', 'applicability', 'mapping',
        'evidence_availability', 'evidence_sufficiency', 'internal_readiness', 'external_certification_attestation', 'reason_codes']),
        { name: 'source_version_status', value: d.european_profile.source_version_status.state }],
      provenance: [ref(d.european_profile.source_version_status.basis), ...refs(d.european_profile.reference_refs)],
      limitations: ['HOLD — no qualified operative-law/applicability review (S6) or tenant projection (S5).'],
      links: [...links('frameworks', [d.european_profile.base_reference]), ...refLinks('references', d.european_profile.reference_refs)],
    }])];
  }
}

export function presentProductView(result: ProductHubResult, view: HubView, record?: string) {
  if (result.type === 'HUB_ACCESS_DENIED_V1') return { type: 'HUB_ACCESS_DENIED_V1' as const, mode: 'PRODUCT_ASSURANCE' as const, state: 'ACCESS_DENIED' as const };
  const p = result.projection;
  const sections = result.data ? selectSections(view, result.data, result) : null;
  const selected = record && sections ? sections.map(s => ({ id: s.id, title: s.title, boundary: s.boundary,
    records: s.records.filter(r => r.id === record) })).filter(s => s.records.length > 0) : sections;
  const missing = Boolean(record && selected && selected.length === 0);
  return {
    type: 'PRODUCT_HUB_VIEW_V1' as const, view, mode: 'PRODUCT_ASSURANCE' as const, organisation_id: null,
    projection_ref: ref(p.projection_ref), projection_version: result.provenance.projection_version,
    authority: { source_class: p.authority.source_class, original_authority_ref: ref(p.authority.original_authority_ref) },
    effective_at: p.request.effective_at, recorded_cutoff: p.request.recorded_cutoff, generated_at: p.generated_at,
    state: missing ? 'UNKNOWN' : p.evaluation.state,
    reason_codes: missing ? ['RECORD_UNAVAILABLE_IN_PINNED_VIEW'] : strings(p.evaluation.reason_codes),
    acquisition: { state: p.acquisition.state, reason_codes: strings(p.acquisition.reason_codes) },
    dependency_validity: { state: p.dependency_validity.state, reason_codes: strings(p.dependency_validity.reason_codes) },
    assessment: { state: p.assessment.state, reason_codes: strings(p.assessment.reason_codes) },
    snapshot: { state: p.snapshot.state, reason_codes: 'reason_codes' in p.snapshot ? strings(p.snapshot.reason_codes) : [] },
    exposure: { state: 'HOLD' as const, reason_codes: strings(p.exposure.reason_codes) },
    legacy_exposure_inputs: legacyInputs[view].map(id => ({ id, state: 'HOLD' as const,
      reason: 'Historical exposure dependency; no approval for this candidate. Separate surface acceptance is required.',
      provenance: result.data ? refs(result.data.exposure_gates.members.filter(g => g.id === id).map(g => g.provenance)) : [] })),
    limitations: strings(p.limitations),
    pending: [
      { section: 'TENANT', state: 'HOLD', reason: 'UNKNOWN — tenant data and exact governed lineage require S5; S7 TENANT is not implemented.' },
      { section: 'QUALIFIED_REVIEW', state: 'HOLD', reason: 'UNKNOWN — qualified operative-law/applicability review requires S6; no review approval is supplied.' },
    ],
    // The S4 source vector contains only admitted DATA references; historical bodies and audit inputs never leave the server.
    source_pins: p.request.source_versions.map(s => ({ read_id: s.read_id, source_class: s.source_class,
      original_authority_class: s.original_authority_class, original_trust_state: s.original_trust_state, ref: ref(s.ref) })),
    sections: missing ? null : selected,
  };
}
export type ProductViewResult = ReturnType<typeof presentProductView>;
export type ProductView = Extract<ProductViewResult, { type: 'PRODUCT_HUB_VIEW_V1' }>;
