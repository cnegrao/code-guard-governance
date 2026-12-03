import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { projectProductHub, serializeProductHub } from '../src/product.ts';
import { auditProductPins, PRODUCT_DATA_PATHS, PRODUCT_PINS, readProductDocuments, sha256 } from '../src/product-pack.ts';
import { readProductRepository } from '../src/product-repository.ts';
import { documentPath, projectProductData } from '../src/product-data.ts';
import { validateHubExport, validateHubPresentation, validateHubProjection } from '../src/index.ts';
import { fixture, clone } from './fixtures.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const artifacts = readProductRepository(root);
const request = { mode: 'PRODUCT_ASSURANCE', organisation_id: null, effective_at: '2026-10-20T12:00:00.123456Z',
  recorded_cutoff: '2026-12-02T12:00:00.987654Z', generated_at: '2026-12-02T18:00:00.000001Z' };
const access = { verified_organisation_id: null, access_context: { id: 'authorized-repository-review', version: '1', digest: 'a'.repeat(64) }, authorize: () => true };
const result = projectProductHub(artifacts, request, access);
const docs = () => Object.fromEntries(PRODUCT_DATA_PATHS.filter(p => p.endsWith('.json'))
  .map(p => [p, JSON.parse(readFileSync(new URL(p, new URL('../../../', import.meta.url)), 'utf8'))]));
const changed = (path, edit) => artifacts.map(a => a.path.endsWith(path) ? { ...a, ...edit(a) } : a);
const measure = id => result.projection.measures.find(m => m.definition.definition_ref.id === `S4.DOCUMENTARY.${id}`);
function unknown(actual, reason) {
  assert.equal(actual.type, 'PRODUCT_HUB_V1');
  assert.equal(actual.data, null);
  assert.equal(actual.projection.evaluation.state, 'UNKNOWN');
  assert.ok(actual.projection.evaluation.reason_codes.some(code => code.includes(reason)), JSON.stringify(actual.projection.evaluation));
  for (const m of actual.projection.measures) {
    assert.equal(m.evaluation_state.state, 'UNKNOWN'); assert.equal(m.value, null);
  }
  assert.ok(actual.projection.axes.every(a => a.value.state === 'UNKNOWN'));
  assert.equal(actual.projection.exposure.state, 'HOLD');
}

test('DEC-TA-003-S4-PINS: 45 historical commit/blob/hash pins intact, 42 HEAD matches, only three PR93 scripts evolved', () => {
  const audit = auditProductPins(artifacts);
  assert.equal(audit.length, 45);
  assert.ok(audit.every(pin => pin.historical_integrity && pin.reason === null));
  assert.equal(audit.filter(pin => pin.head_equal).length, 42);
  assert.deepEqual(audit.filter(pin => !pin.head_equal).map(pin => pin.path.split('/').at(-1)),
    ['verify-e1.test.mjs', 'verify-s5.test.mjs', 'verify-v0.test.mjs']);
  assert.equal(audit.filter(pin => pin.projection_input).length, 17);
  assert.ok(audit.filter(pin => pin.projection_input).every(pin => pin.head_equal));
  assert.equal(readProductDocuments(artifacts).state, 'KNOWN');
});

test('W-V1-12 positive: 38 S2 ceilings, 42 exact claims, E1 use/access and certification mapping correction preserved', () => {
  assert.equal(result.projection.evaluation.state, 'KNOWN');
  const { capabilities, claims } = result.data;
  assert.equal(capabilities.length, 38); assert.equal(claims.length, 42);
  const s2 = docs()[documentPath('commercial-claims-register-v0')];
  assert.deepEqual(capabilities.map(c => [c.capability_id, c.current_claim_ceiling]),
    s2.capability_ceilings.map(c => [c.capability_id, c.current_claim_ceiling]));
  assert.deepEqual(claims.map(c => c.claim_id), s2.claims.map(c => c.claim_id));
  assert.ok(claims.every(c => c.eligibility === 'INELIGIBLE' && c.record_access === 'INTERNAL_ONLY' && c.affirmative_use === 'PROHIBITED'));
  for (const c of claims) {
    assert.equal(c.exact_wording, s2.claims.find(s => s.claim_id === c.claim_id).exact_proposed_wording);
    assert.equal(c.controlling_source, 'S2_COMMERCIAL_CLAIMS_REGISTER');
    assert.ok(c.controlling_capabilities.every(cap => cap.source_ref.digest === PRODUCT_PINS.find(p => p.path.endsWith('commercial-claims-register-v0.json')).sha256_lf_utf8));
    assert.ok(c.required_reviewers && c.validity && c.invalidation_triggers.length && c.evidence_refs.length && c.unresolved_gap_refs.length);
  }
  const corrected = claims.find(c => c.claim_id === 'CL-CERTIFICATION-01');
  assert.equal(corrected.mapping_state, 'UNKNOWN'); assert.match(corrected.mapping_correction_ref.id, /P3-6/);
  assert.equal(s2.claims.find(c => c.claim_id === corrected.claim_id).mapping_state, 'NOT_MAPPED');
  assert.deepEqual(measure('CAPABILITY_CEILINGS').value.display_partitions,
    [{ name: 'FACTUAL_CAPABILITY_ONLY', display_count: 34 }, { name: 'NO_AFFIRMATIVE_CLAIM', display_count: 4 }]);
});

test('W-V1-12 negative: five historical S1 candidates never control; no missing or inconsistent S2 fallback', () => {
  const original = docs(), s1 = original[documentPath('framework-crosswalk-v0')];
  assert.equal(s1.capability_dispositions.filter(m => m.external_claim_ceiling === 'EVIDENCE_BACKED_ALIGNMENT_CANDIDATE').length, 5);
  assert.ok(result.data.claims.filter(c => c.claim_class === 'EVIDENCE_BACKED_ALIGNMENT')
    .every(c => c.current_claim_ceiling === 'FACTUAL_CAPABILITY_ONLY'));
  for (const mutate of [
    d => delete d[documentPath('commercial-claims-register-v0')],
    d => d[documentPath('commercial-claims-register-v0')].capability_ceilings.pop(),
    d => d[documentPath('commercial-claims-register-v0')].capability_ceilings[10].current_claim_ceiling = 'EVIDENCE_BACKED_ALIGNMENT_CANDIDATE',
    d => d[documentPath('commercial-claims-register-v0')].capability_ceilings[0].current_claim_ceiling = 'NO_AFFIRMATIVE_CLAIM',
    d => d[documentPath('v0-closure-errata-v1')].claim_ceiling_precedence.effective_ceilings.pop(),
    d => d[documentPath('v0-closure-errata-v1')].claim_use_interpretation.records[0].affirmative_use_state = 'APPROVED',
    d => d[documentPath('commercial-claims-register-v0')].claims[0].mapping_ids = ['WRONG_ID'],
  ]) { const d = clone(original); mutate(d); assert.throws(() => projectProductData(d)); }
  unknown(projectProductHub(artifacts.filter(a => !a.path.endsWith('commercial-claims-register-v0.json')), request, access), 'MISSING_ARTIFACT');
  unknown(projectProductHub(changed('commercial-claims-register-v0.json', a => {
    const d = JSON.parse(a.head_body); d.capability_ceilings.pop(); return { head_body: JSON.stringify(d) };
  }), request, access), 'CURRENT_DATA_HASH_MISMATCH');
});

test('W-V1-13: historical 61 OPEN and 14 known open-universe exposure gates are distinct exact sets, L04 expansion stays inside L04', () => {
  const { assurance_gaps: gaps, exposure_gates: gates } = result.data;
  assert.equal(gaps.members.length, 61); assert.ok(gaps.members.every(g => g.status === 'OPEN'));
  assert.equal(gaps.label, 'Historical S2 assurance gaps: 61 OPEN');
  assert.equal(gates.members.length, 14); assert.equal(gates.completeness, 'OPEN_UNIVERSE_NOT_EXHAUSTIVE');
  assert.ok(gates.members.some(g => g.id === 'L04')); assert.ok(!gates.members.some(g => g.id === 'L04_PACKAGE_COMPATIBILITY'));
  assert.deepEqual(gates.scope_expansions, [{ input_id: 'L04_PACKAGE_COMPATIBILITY', parent_surface_id: 'L04' }]);
  assert.deepEqual(measure('ASSURANCE_GAPS_OPEN').value.display_partitions, [{ name: 'OPEN', display_count: 61 }]);
  assert.equal(measure('EXPOSURE_KNOWN_MEMBERS').value.display_count, 14);
  assert.notEqual(measure('ASSURANCE_GAPS_OPEN').definition.population_ref.id, measure('EXPOSURE_KNOWN_MEMBERS').definition.population_ref.id);
  assert.doesNotMatch(JSON.stringify(result), /61 (?:total gaps|gaps no total)/);
  for (const mutate of [
    d => d[documentPath('gap-register-v0')].gaps.push(d[documentPath('gap-register-v0')].gaps[0]),
    d => d[documentPath('v0-closure-errata-v1')].populations.presentation_exposure_gate_population.appended_ids.push('L04_PACKAGE_COMPATIBILITY'),
  ]) { const d = docs(); mutate(d); assert.throws(() => projectProductData(d)); }
});

test('W-V1-14: PRODUCT certification stays NOT_ASSERTED; internal proof and invented/expired/revoked artifacts cannot establish a positive', () => {
  assert.equal(result.data.certification.state, 'NOT_ASSERTED');
  assert.ok(result.data.capabilities.every(c => c.external_certification_attestation === 'NOT_ASSERTED'));
  assert.ok(result.data.awards.every(a => a.external_award_state === 'NOT_ASSERTED'));
  for (const state of ['CERTIFIED', 'ATTESTED', 'EXPIRED', 'REVOKED']) {
    const altered = changed('commercial-claims-register-v0.json', a => {
      const doc = JSON.parse(a.head_body); doc.claims[40].external_artifact_ids = [state]; return { head_body: JSON.stringify(doc) };
    });
    unknown(projectProductHub(altered, request, access), 'CURRENT_DATA_HASH_MISMATCH');
  }
  const d = docs(); d[documentPath('commercial-claims-register-v0')].claims[40].external_artifact_ids = ['unverified-artifact'];
  assert.throws(() => projectProductData(d));
});

test('W-V1-15 PRODUCT: original OJ reference panel has seven independent axes, qualified law/applicability UNKNOWN and no legal aggregate', () => {
  const eu = result.data.european_profile;
  assert.equal(eu.kind, 'PRODUCT_REFERENCE_PANEL'); assert.equal(eu.base_reference, 'EU-AI-ACT-2024-1689-OJ-20240712');
  assert.equal(eu.reference_refs.length, 3); assert.equal(eu.operative_law_state, 'UNKNOWN');
  assert.equal(eu.applicability, 'UNKNOWN'); assert.equal(eu.mapping, 'UNKNOWN'); assert.equal(eu.evidence_availability, 'UNKNOWN');
  assert.equal(eu.internal_readiness, 'UNKNOWN'); assert.equal(eu.evidence_sufficiency, 'NOT_ASSESSED');
  assert.equal(eu.external_certification_attestation, 'NOT_ASSERTED'); assert.ok(eu.source_version_status.basis);
  assert.equal(Object.hasOwn(eu, 'aggregate_legal_compliance_state'), false);
  assert.ok(result.data.frameworks.every(f => f.full_framework_evaluation.state === 'UNKNOWN'));
});

test('W-V1-19: eleven COUNT/PARTITIONED_COUNT definitions remain definitions; six editions/25 frozen events retain conflicts and UNKNOWN', () => {
  const d = result.data;
  assert.equal(d.kpi_definitions.length, 11); assert.equal(d.kpi_definitions.filter(k => k.definition_scope === 'PRODUCT').length, 5);
  assert.ok(d.kpi_definitions.every(k => k.state === 'DEFINITION_ONLY' && ['COUNT', 'PARTITIONED_COUNT'].includes(k.kind)
    && !Object.hasOwn(k, 'value') && !Object.hasOwn(k, 'display_count')));
  assert.equal(d.awards.length, 6); assert.equal(d.award_calendar.length, 25);
  assert.ok(d.awards.every(a => a.eligibility_state === 'UNKNOWN' && a.publication_prohibition_state === 'PROHIBITED'));
  const eaif = d.awards.find(a => a.edition_id === 'EAIF-AI-2026');
  assert.equal(eaif.readiness_state, 'SOURCE_PENDING'); assert.equal(eaif.source_issues.length, 2);
  const conflict = d.award_calendar.find(e => e.event_id === 'EAIF-AI-2026-APPLICATION');
  assert.equal(conflict.status, 'UNKNOWN'); assert.equal(conflict.opens_at, null); assert.equal(conflict.closes_at, null);
  assert.deepEqual(conflict.source_assertions.map(a => a.published_closes_at), ['2026-10-31', '2026-10-15']);
  const pni = d.award_calendar.find(e => e.event_id === 'PNI-9-2025-26-APPLICATION');
  assert.equal(pni.status, 'CLOSED'); assert.equal(pni.closes_at, null); assert.equal(pni.source_assertions.length, 2);
  assert.ok(d.award_calendar.filter(e => e.edition_id === 'APDSI-TD-2026-6' && e.source_reliability === 'CONFLICTING')
    .every(e => e.status === 'UNKNOWN' && e.closes_at === null));
  const later = projectProductHub(artifacts, { ...request, generated_at: '2027-12-02T18:00:00Z' }, access);
  assert.deepEqual(later.data.award_calendar, d.award_calendar); // Never turn a historical date into a live deadline service.
});

test('W-V1-02 real projections: PRODUCT/null only; reject tenant org/mode/data injection, no shared cache and target-free denial', () => {
  assert.equal(result.projection.request.binding.mode, 'PRODUCT_ASSURANCE');
  assert.equal(result.projection.request.binding.organisation_id, null);
  for (const delta of [{ mode: 'TENANT_ASSURANCE' }, { organisation_id: 'tenant' }, { tenant_data: [] }, { cache_key: 'tenant' }])
    assert.throws(() => projectProductHub(artifacts, { ...request, ...delta }, access));
  assert.throws(() => projectProductHub(artifacts, request, { ...access, verified_organisation_id: 'tenant' }));
  const denied = projectProductHub(new Proxy([], { get() { throw Error('SOURCE MUST NOT BE READ'); } }), request, { ...access, authorize: () => false });
  assert.deepEqual(denied, { type: 'HUB_ACCESS_DENIED_V1', mode: 'PRODUCT_ASSURANCE', state: 'ACCESS_DENIED' });
  assert.deepEqual(projectProductHub(null, request, { ...access, authorize() { throw Error('DENIED'); } }), denied);
  assert.equal(Object.hasOwn(result, 'cache'), false);
});

test('W-V1-08 source failures: each missing DATA artifact, historical commit/blob/hash failures and changed current bytes yield UNKNOWN/null', () => {
  for (const path of PRODUCT_DATA_PATHS) {
    unknown(projectProductHub(changed(path, () => ({ head_body: null })), request, access), 'CURRENT_DATA_MISSING');
    unknown(projectProductHub(changed(path, a => ({ head_body: a.head_body + '\nTAMPERED' })), request, access), 'CURRENT_DATA_HASH_MISMATCH');
  }
  for (const delta of [{ selection_commit: null }, { selected_blob: null }, { selected_blob: '0'.repeat(40) },
    { historical_body: null }, { historical_body: 'tampered historical artifact' }])
    unknown(projectProductHub(changed('verify-v0.test.mjs', () => delta), request, access), 'HISTORICAL_');
  unknown(projectProductHub([], request, access), 'MISSING_ARTIFACT');
  unknown(projectProductHub([...artifacts, artifacts[0]], request, access), 'DUPLICATE_ARTIFACT');
  unknown(projectProductHub([...artifacts, { ...artifacts[0], path: 'tenant-input.json' }], request, access), 'UNLISTED_ARTIFACT');
  unknown(projectProductHub(artifacts, { ...request, recorded_cutoff: '2026-01-01T00:00:00Z' }, access), 'CUTOFF_PRECEDES_PINNED_PACK');
  unknown(projectProductHub(changed('gap-register-v0.json', () => ({ working_body: null })), request, access), 'WORKING_DATA_MISSING');
  unknown(projectProductHub(changed('gap-register-v0.json', a => ({ working_body: a.working_body + '\n' })), request, access), 'WORKING_DATA_HASH_MISMATCH');
  // CRLF checkouts are compared as LF text, while the raw historical Git blob remains exact.
  assert.equal(projectProductHub(artifacts.map(a => ({ ...a, head_body: a.head_body?.replace(/\r?\n/g, '\r\n'),
    working_body: a.working_body?.replace(/\r?\n/g, '\r\n') })), request, access).projection.evaluation.state, 'KNOWN');
});

test('W-V1-08/12 exact typed joins: duplicate/version-mismatched evidence, mappings or framework references fail the semantic gate', () => {
  for (const mutate of [
    d => d[documentPath('evidence-index-v0')].evidence.push(d[documentPath('evidence-index-v0')].evidence[0]),
    d => d[documentPath('framework-crosswalk-v0')].capability_dispositions[0].capability_version = 'wrong-version',
    d => d[documentPath('framework-crosswalk-v0')].capability_dispositions[0].evidence_ids = ['E109'],
    d => d[documentPath('framework-source-catalog-v0')].requirements[0].framework_version_id = 'wrong-framework',
    d => d[documentPath('award-calendar-v0')].events[0].edition_id = 'wrong-edition',
  ]) { const d = docs(); mutate(d); assert.throws(() => projectProductData(d)); }
  for (const c of result.data.capabilities) {
    assert.equal(c.mapping.capability_id, c.capability_id); assert.equal(c.mapping.capability_version, c.capability_version);
    assert.ok(c.evidence_refs.every(ref => result.data.evidence.some(e => e.provenance.id === ref.id && e.provenance.digest === ref.digest)));
    if (c.reference_ref) assert.ok(result.data.references.some(r => r.provenance.id === c.reference_ref.id && r.framework_version_id === c.framework_version_id));
  }
});

test('W-V1-09 real serialization: closed documentary measures, no denominator/weights/totals/arithmetic or historical result forwarding', () => {
  const json = serializeProductHub(artifacts, request, access);
  assert.deepEqual(JSON.parse(json), result);
  const forbidden = new Set(['known_population', 'denominator', 'total_population', 'coverage', 'percentage', 'ratio', 'score',
    'numeric_completeness', 'official_weight_percent', 'total', 'sum', 'formula']);
  const visit = value => {
    if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      assert.equal(forbidden.has(key), false, key); visit(child);
    }
  };
  visit(JSON.parse(json));
  for (const m of result.projection.measures) {
    assert.ok(['COUNT', 'PARTITIONED_COUNT'].includes(m.definition.kind));
    assert.equal(m.population_audit_ref.purpose, 'POPULATION_AUDIT');
    assert.equal(Object.hasOwn(m, 'selected_members'), false);
  }
  for (const field of ['known_population', 'denominator', 'score', 'formula', 'hidden_total'])
    assert.throws(() => serializeProductHub(artifacts, { ...request, [field]: 75 }, access));
  for (const renderer of ['RATIO', 'PERCENT', 'SCORE', 'SUM'])
    assert.throws(() => validateHubPresentation({ renderer, operation: 'DIVIDE', definition_ref: null, axis_ref: null, population_ref: null }));
  const f = fixture();
  const bad = clone(result.projection); bad.measures[0].value.hidden_total = 42;
  assert.throws(() => validateHubProjection(bad, f.context));
  assert.throws(() => validateHubExport({ type: 'HUB_EXPORT_V1', channel: 'EXPORT', request: f.request, projections: [result.projection], presentation: [] }, f.context));
});

test('Deterministic version/provenance: detached immutable output, explicit times and 45 pins; inputs and upstream files are untouched', () => {
  assert.deepEqual(projectProductHub(artifacts, request, access), result);
  assert.equal(result.projection.request.effective_at, request.effective_at);
  assert.equal(result.projection.request.recorded_cutoff, request.recorded_cutoff);
  assert.equal(result.projection.generated_at, request.generated_at);
  assert.equal(result.provenance.pins.length, 45); assert.equal(result.projection.request.source_versions.length, 17);
  assert.ok(Object.isFrozen(result.data.capabilities[0].mapping));
  assert.equal(Reflect.set(result.data.claims[0], 'affirmative_use', 'APPROVED'), false);
  assert.equal(result.data.claims[0].affirmative_use, 'PROHIBITED');
  assert.throws(() => result.provenance.pins.pop(), TypeError);
  for (const pin of result.provenance.pins.filter(p => PRODUCT_DATA_PATHS.includes(p.path)))
    assert.equal(sha256(readFileSync(new URL(pin.path, new URL('../../../', import.meta.url)), 'utf8').replace(/\r\n/g, '\n')), pin.sha256_lf_utf8);
});
