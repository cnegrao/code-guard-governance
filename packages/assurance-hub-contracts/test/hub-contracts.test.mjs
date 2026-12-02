import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import * as hub from '../src/index.ts';
import { CANONICAL_OBJECT_KIND, GOVERNED_RELATIONSHIP_TYPE } from '../../canonical-contracts/src/contracts.ts';
import { clone, cutoff, effective, exportFixture, fixture, ref, unknownProjection } from './fixtures.mjs';

const rejects = fn => assert.throws(fn, { name: 'Error', message: 'HUB_CONTRACT_REJECTED' });
const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const frozen = JSON.parse(read('packages/assurance-hub-contracts/test/frozen-boundary.json'));
const hash = text => createHash('sha256').update(text).digest('hex');
function checkFrozen(files) {
  assert.deepEqual(Object.fromEntries(Object.keys(frozen.files).map(path => [path, hash(files(path))])), frozen.files);
}

test('W-V1-01 positive: frozen kinds/relations/Passport 11/12/16, trust, authority, permissions, families and historical contract bytes', () => {
  assert.equal(Object.keys(CANONICAL_OBJECT_KIND).length, 11);
  assert.equal(Object.keys(GOVERNED_RELATIONSHIP_TYPE).length, 12);
  const passport = read('apps/dashboard/lib/governance/agent-passport.ts').split('export const PASSPORT_FAMILIES = [')[1].split('] as const;')[0];
  assert.equal([...passport.matchAll(/\['[^']+', '[^']+'\]/g)].length, 16);
  checkFrozen(read);
  const actual = readdirSync(new URL('packages/canonical-contracts/src/', root)).filter(f => f.endsWith('.ts')).sort();
  assert.deepEqual(actual, Object.keys(frozen.files).filter(p => p.startsWith('packages/canonical-contracts/src/')).map(p => p.split('/').at(-1)).sort());
  const source = read('packages/assurance-hub-contracts/src/index.ts');
  assert.doesNotMatch(source, /(?:from|import\s*\()\s*['"][^'"]*(?:dashboard|supabase|react|next)/i);
});
test('W-V1-01 negative: static guard rejects any canonical vocabulary/authority permission edit', () => {
  for (const path of ['packages/canonical-contracts/src/contracts.ts', 'packages/canonical-contracts/src/l14-authority-policy.ts', 'apps/dashboard/lib/governance/agent-passport.ts']) {
    assert.throws(() => checkFrozen(p => read(p) + (p === path ? '\n// unauthorized catalog extension' : '')));
  }
});
test('W-V1-02 positive: isolated PRODUCT and verified single-organisation TENANT across request/result/cache/drilldown/export', () => {
  for (const tenant of [false, true]) {
    const f = fixture(tenant);
    const request = hub.validateHubRequest(f.request, f.context);
    assert.equal(request.binding.organisation_id, tenant ? 'org-verified' : null);
    hub.validateHubProjection(f.projection, f.context);
    hub.validateHubCacheKey({ type: 'HUB_CACHE_KEY_V1', request }, request, f.context);
    hub.validateHubDrilldown(f.drilldown, request, f.context);
    hub.validateHubExport(exportFixture(f), f.context);
  }
});
test('W-V1-02 negative: reject mode/org/manifest mixtures on every boundary and caller-selected organisation', () => {
  const p = fixture(), t = fixture(true);
  for (const edit of [r => r.binding.organisation_id = 'caller-org', r => r.binding.mode = 'TENANT_ASSURANCE', r => r.manifest = t.manifest, r => r.source_versions[0].organisation_id = 'org-verified']) {
    const bad = clone(p.request); edit(bad); rejects(() => hub.validateHubRequest(bad, p.context));
  }
  for (const edit of [r => r.manifest = null, r => r.binding.organisation_id = 'caller-org', r => r.manifest.organisation_id = 'caller-org', r => r.binding.subject.identity.organisation_id = 'other']) {
    const bad = clone(t.request); edit(bad); rejects(() => hub.validateHubRequest(bad, t.context));
  }
  rejects(() => hub.validateHubRequest(t.request, { ...t.context, verified_organisation_id: 'caller-org' }));
  rejects(() => hub.validateHubCacheKey({ type: 'HUB_CACHE_KEY_V1', request: t.request }, p.request, p.context));
  rejects(() => hub.validateHubDrilldown(t.drilldown, p.request, p.context));
  const mixed = exportFixture(p); mixed.projections.push(t.projection);
  rejects(() => hub.validateHubExport(mixed, p.context));
  const badResult = clone(t.projection); badResult.claim_use = { controlling_ceiling_ref: ref('S2'), current_claim_ceiling: 'INTERNAL_ONLY', record_access: 'INTERNAL_ONLY', affirmative_use: 'PROHIBITED' };
  rejects(() => hub.validateHubProjection(badResult, t.context));
});
test('D-V1-03 positive: detached deeply immutable manifest, version vector and typed relationship subjects', () => {
  const f = fixture(true), result = hub.validateHubRequest(f.request, f.context);
  assert.ok(Object.isFrozen(result.manifest.governed_subject_population[0].identity));
  assert.ok(Object.isFrozen(result.source_versions[0].ref));
  f.manifest.requirement_population[0].reference_id = 'changed';
  assert.equal(result.manifest.requirement_population[0].reference_id, 'reference-1');
  assert.throws(() => result.source_versions.push(result.source_versions[0]), TypeError);
  const relation = { tag: 'RELATIONSHIP_STATE', organisation_id: 'org-verified', relationship_id: 'rel-1', relationship_state_id: 'rs-1', relationship_type: Object.values(GOVERNED_RELATIONSHIP_TYPE)[0],
    source: { organisation_id: 'org-verified', kind: 'AGENT', canonical_object_id: 'a' }, target: { organisation_id: 'org-verified', kind: 'TOOL', canonical_object_id: 'b' }, state_ref: ref('rs-1'), creating_decision_ref: ref('rd-1') };
  const r = fixture(true); r.request.binding.subject = relation; r.manifest.governed_subject_population = [relation]; r.request.source_versions[0].subject = relation;
  hub.validateHubRequest(r.request, r.context);
});
test('D-V1-03 negative: reject conflicting versions, unknown full-framework membership and unverified manifest digest', () => {
  for (const edit of [
    f => f.manifest.requirement_population.push({ ...f.manifest.requirement_population[0], record_version: 'v2' }),
    f => f.manifest.selected_framework_versions.push(ref('framework-1', 'v2')),
    f => f.manifest.governed_subject_population.push({ ...clone(f.manifest.governed_subject_population[0]), state_ref: ref('state-2') }),
    f => f.manifest.requirement_population_mode = 'FULL_FRAMEWORK',
    f => f.manifest.unknown_conditions.push('UNKNOWN_MEMBERSHIP'),
    f => f.manifest.allowed_source_connections[0].organisation_id = 'other',
    f => f.manifest.governed_subject_population[0].identity.kind = 'ASSURANCE_KIND',
    f => f.request.source_versions.push({ ...clone(f.request.source_versions[0]), ref: ref('source-1', 'v2') }),
  ]) { const f = fixture(true); edit(f); rejects(() => hub.validateHubRequest(f.request, f.context)); }
  const f = fixture(true); rejects(() => hub.validateHubRequest(f.request, { ...f.context, verifyManifest: () => false }));
});
test('W-V1-07 positive: preserve independent microsecond coordinates, bound snapshot vector and generated timestamp', () => {
  const f = fixture(true), p = hub.validateHubProjection(f.projection, f.context);
  assert.equal(p.request.effective_at, effective); assert.equal(p.request.recorded_cutoff, cutoff);
  assert.equal(p.generated_at, '2026-12-02T13:00:00.000001Z');
  const diagnostic = unknownProjection(f.projection, 'INCOMPLETE_TEMPORAL_CUTOFF');
  diagnostic.snapshot = { state: 'NON_ATOMIC', reason_codes: ['INDEPENDENT_RPCS'] };
  hub.validateHubProjection(diagnostic, f.context);
});
test('W-V1-07 negative: timestamps alone cannot prove ATOMIC; reject missing/rounded coordinates and changed snapshot vector', () => {
  for (const edit of [p => p.snapshot = { state: 'NON_ATOMIC', reason_codes: ['INDEPENDENT_RPCS'] }, p => p.snapshot.source_versions = [], p => p.snapshot.recorded_cutoff = p.generated_at,
    p => p.request.recorded_cutoff = null, p => p.request.effective_at = '2026-02-30T00:00:00Z', p => p.request.source_versions[0].ref.version = 'latest']) {
    const f = fixture(true); edit(f.projection); rejects(() => hub.validateHubProjection(f.projection, f.context));
  }
  const f = fixture(true); rejects(() => hub.validateHubProjection(f.projection, { ...f.context, verifySnapshot: () => false }));
});
test('W-V1-08 positive: UNKNOWN has reasons and null measures; complete empty display is integer zero without green', () => {
  const f = fixture(), p = unknownProjection(f.projection);
  p.acquisition = { state: 'PARTIAL_ACQUISITION', reason_codes: ['PAGE_FAILED'] };
  hub.validateHubProjection(p, f.context);
  f.measure.value.display_count = 0;
  assert.equal(hub.validateHubProjection(f.projection, f.context).measures[0].value.display_count, 0);
  hub.validateHubAccessDenied({ type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED' });
});
test('W-V1-08 negative: reject zero/known after failed acquisition/dependency, unsupported/green states and empty UNKNOWN reasons', () => {
  for (const edit of [p => p.acquisition = { state: 'PARTIAL_ACQUISITION', reason_codes: ['PAGE_FAILED'] }, p => p.dependency_validity = { state: 'DEPENDENCY_INVALID', reason_codes: ['REVOKED'] },
    p => p.request.source_versions[0].validity = { state: 'UNKNOWN', reason_codes: ['MISSING_PIN'] }, p => p.axes[0].value.state = 'GREEN', p => p.assessment.state = 'COMPLIANT',
    p => p.evaluation = { state: 'UNKNOWN', reason_codes: [] }, p => p.measures[0].value.display_count = -1, p => p.measures[0].value.display_count = 0.5]) {
    const f = fixture(); edit(f.projection); rejects(() => hub.validateHubProjection(f.projection, f.context));
  }
  const f = fixture(); f.measure.value.display_count = 0;
  rejects(() => hub.validateHubProjection(f.projection, { ...f.context, verifyMeasure: () => false }));
});
test('W-V1-08 negative denial: no existence/count/target/reason side channel, including cache/drilldown/export release after revocation', () => {
  for (const field of ['exists', 'count', 'display_count', 'target_ref', 'reason_codes', 'organisation_id', 'absent']) {
    rejects(() => hub.validateHubAccessDenied({ type: 'HUB_ACCESS_DENIED_V1', mode: 'TENANT_ASSURANCE', state: 'ACCESS_DENIED', [field]: field === 'count' ? 0 : 'secret' }));
  }
  const f = fixture(true), denied = { ...f.context, authorize: () => false };
  rejects(() => hub.serializeHubProjection(f.projection, denied));
  rejects(() => hub.validateHubCacheKey({ type: 'HUB_CACHE_KEY_V1', request: f.request }, f.request, denied));
  rejects(() => hub.validateHubDrilldown(f.drilldown, f.request, denied));
  rejects(() => hub.serializeHubExport(exportFixture(f), denied));
  f.projection.authorization = { state: 'ACCESS_DENIED', reason_codes: ['DENIED'] };
  rejects(() => hub.validateHubProjection(f.projection, f.context));
});
test('W-V1-09 positive: closed COUNT serialization and non-composable PARTITIONED_COUNT retain known UNKNOWN-category members', () => {
  const f = fixture(); assert.equal(JSON.parse(hub.serializeHubProjection(f.projection, f.context)).measures[0].value.display_count, 1);
  f.definition.kind = 'PARTITIONED_COUNT'; f.definition.partition_names = ['NOT_MAPPED', 'UNKNOWN'];
  f.measure.value = { kind: 'PARTITIONED_COUNT', display_partitions: [{ name: 'NOT_MAPPED', display_count: 1 }, { name: 'UNKNOWN', display_count: 2 }] };
  hub.validateHubProjection(f.projection, f.context);
  hub.validateHubPresentation({ renderer: 'PARTITIONED_COUNT', operation: 'DISPLAY_CLOSED_PARTITIONS', definition_ref: f.definition.definition_ref, axis_ref: f.definition.axis_ref, population_ref: f.definition.population_ref });
});
test('W-V1-09 negative: arbitrary denominator aliases at every depth and historical KPI envelopes rejected', () => {
  for (const alias of ['known_population', 'denominator', 'total_population', 'eligible_base', 'universe_size', 'numeric_completeness', 'coverage', 'percentage', 'ratio', 'score']) {
    for (const location of [p => p, p => p.measures[0], p => p.measures[0].value, p => p.request, p => p.request.binding, p => p.request.source_versions[0], p => p.measures[0].definition]) {
      const f = fixture(); location(f.projection)[alias] = 5; rejects(() => hub.serializeHubProjection(f.projection, f.context));
    }
  }
  const f = fixture(); const historical = { ...f.measure, known_population: 5, numerator: 1, result: 0.2 };
  f.projection.measures = [historical]; rejects(() => hub.serializeHubProjection(f.projection, f.context));
});
test('W-V1-09 negative: reject arithmetic operators/renderers, crossed axes/populations/KPIs and renamed total definitions', () => {
  const f = fixture();
  for (const operation of ['DIVIDE', 'RATIO', 'PERCENT', 'WEIGHT', 'NORMALIZE', 'RANK_ASSURANCE', 'SUM_ACROSS_AXES', 'SUM_ACROSS_KPIS', 'SUM_PARTITIONS_AS_DENOMINATOR']) {
    const e = exportFixture(f); e.presentation[0].operation = operation; rejects(() => hub.serializeHubExport(e, f.context));
  }
  for (const renderer of ['PERCENTAGE', 'SCORE', 'RATIO']) { const e = exportFixture(f); e.presentation[0].renderer = renderer; rejects(() => hub.serializeHubExport(e, f.context)); }
  for (const field of ['axis_ref', 'population_ref', 'definition_ref']) { const e = exportFixture(f); e.presentation[0][field] = ref('crossed'); rejects(() => hub.serializeHubExport(e, f.context)); }
  const renamed = clone(f.projection); renamed.measures[0].definition.measure_semantics = 'hidden total of all populations';
  rejects(() => hub.serializeHubProjection(renamed, f.context));
  const combined = clone(f.projection); combined.measures[0].value = { kind: 'COUNT', display_count: 1, components: [ref('other-axis')] };
  rejects(() => hub.serializeHubProjection(combined, f.context));
});
function auditFixture(f) {
  f.definition.kind = 'PARTITIONED_COUNT'; f.definition.partition_names = ['NOT_MAPPED', 'UNKNOWN'];
  return { type: 'HUB_POPULATION_AUDIT_V1', authorization_ref: f.drilldown, definition: f.definition,
    selection_rule_ref: ref('rule-1'), deduplication_rule_ref: ref('dedup-1'), selected_members: [ref('member-1'), ref('member-2')],
    partitions: [{ name: 'NOT_MAPPED', members: [ref('member-1')], member_digest: 'b'.repeat(64) }, { name: 'UNKNOWN', members: [ref('member-2')], member_digest: 'c'.repeat(64) }],
    selected_member_digest: 'd'.repeat(64), exclusions: [], unknown_conditions: [], source_versions: f.request.source_versions, completeness: 'COMPLETE_FOR_MANIFEST' };
}
test('W-V1-10 positive: separate authorized audit proves exact disjoint set conservation including known UNKNOWN members', () => {
  const f = fixture(true), a = auditFixture(f), checked = hub.validateHubPopulationAudit(a, f.request, f.context);
  assert.deepEqual(checked.selected_members.map(m => m.id), ['member-1', 'member-2']);
  assert.ok(!Object.hasOwn(checked, 'known_population'));
});
test('W-V1-10 negative: reject duplicate/omitted/changed/unacquired audit members and audit embedded in generic projection', () => {
  for (const edit of [a => a.partitions[1].members = [ref('member-1')], a => a.partitions[1].members = [], a => a.partitions[1].members = [ref('member-2', 'v2')],
    a => a.unknown_conditions.push('UNKNOWN_MEMBERSHIP'), a => a.partitions[1].name = 'hidden_total', a => a.known_population = 2]) {
    const f = fixture(true), a = auditFixture(f); edit(a); rejects(() => hub.validateHubPopulationAudit(a, f.request, f.context));
  }
  const f = fixture(true), a = auditFixture(f);
  rejects(() => hub.validateHubPopulationAudit(a, f.request, { ...f.context, verifyAudit: () => false }));
  rejects(() => hub.validateHubPopulationAudit(a, f.request, { ...f.context, authorize: (_b, _t, purpose) => purpose !== 'POPULATION_AUDIT' }));
  const p = fixture(); p.projection.population_audit = a; rejects(() => hub.serializeHubProjection(p.projection, p.context));
});
test('W-V1-11 positive: all 40 immutable read categories retain their exact security classes/dispositions; transport has no authority', () => {
  const contract = JSON.parse(read('docs/trust-assurance/v1-hub-read-contract.json'));
  assert.equal(hub.HUB_READ_CATALOG.length, 40);
  assert.deepEqual(hub.HUB_READ_CATALOG, contract.read_inventory.map(r => ({ read_id: r.read_id, source_class: r.security_class, disposition: r.usable_by_v1 })));
  hub.validateHubProjection(fixture(true).projection, fixture(true).context);
});
test('W-V1-11 negative: unlisted reads, app-filtered sources, transport-as-authority and NO_READ_SURFACE cannot establish tenant assurance', () => {
  for (const edit of [f => f.request.source_versions[0].read_id = 'R-UNLISTED', f => f.request.source_versions[0].source_class = 'PRIVILEGED_TRANSPORT_WITH_DB_AUTHZ',
    f => { f.request.source_versions[0].read_id = 'R-IDENTITY'; f.request.source_versions[0].source_class = 'PRIVILEGED_APP_FILTERED'; },
    f => f.request.source_versions[0].organisation_id = null,
    f => { f.request.source_versions[0].read_id = 'R-TENANT-SCOPE'; f.request.source_versions[0].source_class = 'NO_READ_SURFACE'; }]) {
    const f = fixture(true); edit(f); rejects(() => hub.validateHubProjection(f.projection, f.context));
  }
});
test('W-V1-17 positive: neutral future-consumer fields and independent states survive serialization without exposure release', () => {
  const f = fixture(), p = JSON.parse(hub.serializeHubProjection(f.projection, f.context));
  for (const field of ['projection_ref', 'authority', 'request', 'acquisition', 'authorization', 'dependency_validity', 'assessment', 'evaluation', 'axes', 'snapshot', 'generated_at', 'drill_down_refs', 'exposure', 'limitations']) assert.ok(Object.hasOwn(p, field));
  assert.equal(p.exposure.state, 'HOLD'); assert.equal(p.assessment.state, 'NOT_ASSESSED');
  assert.equal(p.axes[0].value.state, 'NOT_MAPPED'); assert.equal(p.evaluation.state, 'KNOWN');
  f.projection.claim_use = { controlling_ceiling_ref: ref('S2'), current_claim_ceiling: 'INTERNAL_ONLY', record_access: 'INTERNAL_ONLY', affirmative_use: 'PROHIBITED' };
  hub.validateHubProjection(f.projection, f.context);
});
test('W-V1-17 negative: required metadata cannot be omitted; no consumer/authority/approval extensions accepted', () => {
  for (const field of ['authority', 'limitations', 'snapshot', 'generated_at', 'drill_down_refs', 'exposure', 'assessment']) {
    const f = fixture(); delete f.projection[field]; rejects(() => hub.validateHubProjection(f.projection, f.context));
  }
  for (const field of ['M18', 'Normative_Intelligence', 'canonical_authority', 'permission']) {
    const f = fixture(); f.projection[field] = true; rejects(() => hub.validateHubProjection(f.projection, f.context));
  }
  const f = fixture(); f.projection.exposure.state = 'APPROVED'; rejects(() => hub.validateHubProjection(f.projection, f.context));
});
test('Closed JSON boundary rejects getters, symbols, prototypes, NaN and infinities without executing injected serialization', () => {
  const f = fixture();
  const getter = clone(f.projection); Object.defineProperty(getter, 'generated_at', { get() { throw new Error('must not execute'); }, enumerable: true });
  rejects(() => hub.validateHubProjection(getter, f.context));
  const symbol = clone(f.projection); symbol[Symbol('denominator')] = 10; rejects(() => hub.validateHubProjection(symbol, f.context));
  const prototype = Object.create(f.projection); rejects(() => hub.validateHubProjection(prototype, f.context));
  for (const n of [NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) { const bad = clone(f.projection); bad.measures[0].value.display_count = n; rejects(() => hub.validateHubProjection(bad, f.context)); }
  const aliased = clone(f.projection); aliased.measures.known_population = 10;
  rejects(() => hub.validateHubProjection(aliased, f.context));
  const sparse = clone(f.projection); sparse.measures = new Array(1);
  rejects(() => hub.validateHubProjection(sparse, f.context));
  const arrayGetter = clone(f.projection); Object.defineProperty(arrayGetter.measures, '0', { get() { throw new Error('must not execute'); }, enumerable: true });
  rejects(() => hub.validateHubProjection(arrayGetter, f.context));
  rejects(() => hub.validateHubRequest(f.request, { ...f.context, authorize: () => { throw new Error('secret target exists'); } }));
  assert.ok(Object.isFrozen(hub.HUB_READ_CATALOG[0]));
});
