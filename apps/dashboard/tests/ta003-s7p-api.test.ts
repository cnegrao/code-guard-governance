import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { projectProductHub } from '../../../packages/assurance-hub-contracts/src/product';
import { readProductRepository } from '../../../packages/assurance-hub-contracts/src/product-repository';
import { presentProductView } from '../lib/assurance-hub/presentation';
import { HUB_BINDING_QUERY, HUB_VIEWS, type HubView } from '../lib/assurance-hub/views';
import { signToken, SESSION_COOKIE_NAME } from '../lib/auth/session-token';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const artifacts = readProductRepository(root);
const coordinate = '2026-10-20T23:59:59Z';
const input = { mode: 'PRODUCT_ASSURANCE', organisation_id: null, effective_at: coordinate, recorded_cutoff: coordinate, generated_at: coordinate };
const access = { verified_organisation_id: null, access_context: { id: 'test', version: '1', digest: 'a'.repeat(64) }, authorize: () => true } as const;
let cookie: string | undefined, valid: string, acquire = 0, cookieReads = 0, changeAtRelease = false;
let source = artifacts;
let GET: typeof import('../app/api/trust-assurance/[view]/route').GET;
before(async () => {
  process.env.JWT_SECRET = 'ta003-s7p-local-tests-strong-key-0123456789abcdef';
  valid = await signToken({ sub: 'user-a', org: 'tenant-a', email: 'offline@example.invalid', role: 'user', credentialEpoch: '2026-10-20T00:00:00.000Z' });
  mock.module('next/headers', { namedExports: { cookies: async () => {
    cookieReads++;
    return { get: (name: string) => name === SESSION_COOKIE_NAME ? { value: changeAtRelease && cookieReads >= 3 ? 'forged' : cookie } : undefined };
  } } });
  mock.module('../../../packages/assurance-hub-contracts/src/product-repository', { namedExports: { readProductRepository: (path: string) => {
    assert.equal(path.replaceAll('\\', '/'), root.replaceAll('\\', '/').replace(/\/$/, ''));
    acquire++; return source;
  } } });
  GET = (await import('../app/api/trust-assurance/[view]/route')).GET;
});
beforeEach(() => { cookie = valid; source = artifacts; acquire = 0; cookieReads = 0; changeAtRelease = false; });
async function get(view = 'overview', query = HUB_BINDING_QUERY) {
  return GET(new Request(`http://localhost/api/trust-assurance/${view}?${query}`), { params: Promise.resolve({ view }) });
}
const rows = (body: any) => body.sections?.flatMap((s: any) => s.records) ?? [];
const value = (row: any, name: string) => row.fields.find((f: any) => f.name === name)?.value;
const forbiddenKeys = /^(known_population|denominator|total_population|coverage|percentage|ratio|score|numeric_completeness|measures|display_partitions|historical_body|head_body|working_body|access_context)$/;
function inspect(value: any) {
  if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    assert.doesNotMatch(key, forbiddenKeys); inspect(child);
  }
}

test('W-V1-02/08: real cookie verification denies absent/forged/expired sessions before acquisition, without counts or targets', async () => {
  const { SignJWT } = await import('jose');
  const expired = await new SignJWT({ org: 'tenant-a', credential_epoch: '2026-10-20T00:00:00Z' })
    .setProtectedHeader({ alg: 'HS256' }).setSubject('user-a').setIssuer('codeguard-governance').setAudience('codeguard-dashboard')
    .setIssuedAt(1).setExpirationTime(2).sign(new TextEncoder().encode(process.env.JWT_SECRET));
  for (const token of [undefined, 'forged', expired, valid.slice(0, -5) + 'xxxxx']) {
    cookie = token;
    const response = await get('claims');
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { type: 'HUB_ACCESS_DENIED_V1', mode: 'PRODUCT_ASSURANCE', state: 'ACCESS_DENIED' });
  }
  assert.equal(acquire, 0);
});
test('W-V1-02/09: closed API rejects missing/mixed modes, organisations, duplicate keys and arbitrary arithmetic/rendering selectors', async () => {
  for (const query of ['', 'mode=TENANT_ASSURANCE&organisation_id=null', 'mode=PRODUCT_ASSURANCE&organisation_id=tenant-a',
    'mode=PRODUCT_ASSURANCE', 'organisation_id=null', `${HUB_BINDING_QUERY}&mode=TENANT_ASSURANCE`,
    `${HUB_BINDING_QUERY}&organisation_id=null`, `${HUB_BINDING_QUERY}&organization_id=null`,
    `${HUB_BINDING_QUERY}&percentage=true`, `${HUB_BINDING_QUERY}&renderer=RATIO`, `${HUB_BINDING_QUERY}&x=61`,
    `${HUB_BINDING_QUERY}&record=`, `${HUB_BINDING_QUERY}&effective_at=2026-10-20T00:00:00Z`]) {
    const response = await get('overview', query);
    assert.equal(response.status, 400, query); assert.deepEqual(await response.json(), { state: 'REJECTED', reason: 'INVALID_PRODUCT_REQUEST' });
  }
  assert.equal((await get('__proto__')).status, 400);
  assert.equal(acquire, 0);
});
test('A–K API: PRODUCT/null, HOLD, pins/versions/limitations and view-only records; no session, raw pack or denominator serialization', async () => {
  const expected = { overview: ['product'], capabilities: ['capabilities'], evidence: ['evidence'], frameworks: ['frameworks'],
    references: ['references'], gaps: ['ASSURANCE_GAPS', 'PRESENTATION_EXPOSURE_GATES'], claims: ['claims'],
    certification: ['certification'], awards: ['editions', 'calendar', 'sources'], 'kpi-definitions': ['definitions'], 'european-profile': ['european-profile'] };
  for (const view of Object.keys(HUB_VIEWS) as HubView[]) {
    const response = await get(view), body = await response.json();
    assert.equal(response.status, 200, view); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('vary'), 'Cookie');
    assert.equal(body.mode, 'PRODUCT_ASSURANCE'); assert.equal(body.organisation_id, null); assert.equal(body.state, 'KNOWN');
    assert.equal(body.exposure.state, 'HOLD'); assert.deepEqual(body.sections.map((s: any) => s.id), expected[view]);
    assert.equal(body.source_pins.length, 17); assert.ok(body.source_pins.every((p: any) => p.ref.version && p.ref.digest));
    assert.ok(body.limitations.length && body.pending.every((p: any) => p.state === 'HOLD' && p.reason.includes('UNKNOWN')));
    assert.ok(rows(body).every((r: any) => r.provenance.length && r.limitations.length));
    inspect(body); assert.doesNotMatch(JSON.stringify(body), /tenant-a|user-a|credentialEpoch|\d\s*%|CANARY_UNLISTED/);
    for (const row of rows(body)) for (const field of row.fields) assert.doesNotMatch(field.name, forbiddenKeys);
    if (view !== 'claims') assert.ok(!rows(body).some((r: any) => r.fields.some((f: any) => f.name === 'exact_wording')));
  }
});
test('W-V1-02: a different authenticated session organisation cannot select TENANT data or change PRODUCT claims', async () => {
  const original = await (await get('claims')).json();
  cookie = await signToken({ sub: 'user-b', org: 'tenant-b', email: 'offline@example.invalid', role: 'org_admin', credentialEpoch: '2026-10-20T00:00:00Z' });
  const changed = await (await get('claims')).json();
  assert.equal(changed.organisation_id, null); assert.deepEqual(changed.sections, original.sections);
  assert.doesNotMatch(JSON.stringify(changed), /tenant-a|tenant-b|user-a|user-b/);
});
test('W-V1-16: all fourteen historical exposure inputs map to HOLD view paths and exact pinned records', async () => {
  const union = new Set<string>();
  for (const view of Object.keys(HUB_VIEWS)) {
    const body = await (await get(view)).json();
    for (const input of body.legacy_exposure_inputs) {
      union.add(input.id); assert.equal(input.state, 'HOLD'); assert.equal(input.provenance.length, 1);
      assert.ok(input.reason.includes('no approval'));
    }
  }
  assert.equal(union.size, 14); assert.ok(union.has('L05') && union.has('LX08_AUDIT_TRAIL') && union.has('LX09_DORMANT_PDF_GENERATORS'));
});
test('per-view nested allowlists discard injected aliases, renderer requests and unknown source fields at every object depth', () => {
  const result = structuredClone(projectProductHub(artifacts, input, access));
  function poison(v: any) {
    if (!v || typeof v !== 'object') return;
    for (const child of Object.values(v)) poison(child);
    if (!Array.isArray(v)) { v.denominator = 61; v.innocent_alias = 'CANARY_UNLISTED'; v.renderer = 'PERCENT'; }
  }
  poison(result);
  for (const view of Object.keys(HUB_VIEWS) as HubView[]) {
    const body = presentProductView(result, view);
    inspect(body); assert.doesNotMatch(JSON.stringify(body), /CANARY_UNLISTED|"denominator"|"renderer"|"innocent_alias"/);
  }
});
test('W-V1-08/12: pin/data/lineage failure yields reasoned UNKNOWN/null on every API view, never empty, zero or fallback S1 claims', async () => {
  source = artifacts.filter(a => !a.path.includes('commercial-claims-register'));
  for (const view of Object.keys(HUB_VIEWS)) {
    const body = await (await get(view)).json();
    assert.equal(body.state, 'UNKNOWN'); assert.equal(body.sections, null); assert.ok(body.reason_codes.length);
    assert.equal(body.exposure.state, 'HOLD'); assert.equal(rows(body).length, 0);
    assert.doesNotMatch(JSON.stringify(body), /EVIDENCE_BACKED_ALIGNMENT_CANDIDATE|"display_count":0/);
  }
});
test('W-V1-08: session loss at release denies without serializing acquired data; missing exact record is UNKNOWN, not absence', async () => {
  changeAtRelease = true;
  assert.equal((await get()).status, 401);
  changeAtRelease = false; cookieReads = 0;
  const body = await (await get('evidence', `${HUB_BINDING_QUERY}&record=not-a-reference`)).json();
  assert.equal(body.state, 'UNKNOWN'); assert.equal(body.sections, null); assert.deepEqual(body.reason_codes, ['RECORD_UNAVAILABLE_IN_PINNED_VIEW']);
});
test('W-V1-12/13/14/16: 38 ceilings, 42 prohibited claims, separate 61 OPEN / 14 known gates, no inferred artifact or exposure approval', async () => {
  const capabilities = rows(await (await get('capabilities')).json()); assert.equal(capabilities.length, 38);
  assert.equal(capabilities.filter((r: any) => value(r, 'current_claim_ceiling') === 'NO_AFFIRMATIVE_CLAIM').length, 4);
  const claims = rows(await (await get('claims')).json()); assert.equal(claims.length, 42);
  for (const c of claims) {
    assert.equal(value(c, 'eligibility'), 'INELIGIBLE'); assert.equal(value(c, 'record_access'), 'INTERNAL_ONLY');
    assert.equal(value(c, 'affirmative_use'), 'PROHIBITED'); assert.equal(value(c, 'controlling_source'), 'S2_COMMERCIAL_CLAIMS_REGISTER');
    assert.equal(value(c, 'exposure_state'), 'HOLD'); assert.ok(value(c, 'required_reviewers')); assert.ok(value(c, 'exact_wording'));
  }
  assert.equal(value(claims.find((c: any) => c.id === 'CL-CERTIFICATION-01'), 'mapping_state'), 'UNKNOWN');
  const gaps = await (await get('gaps')).json();
  assert.equal(gaps.sections[0].records.length, 61); assert.ok(gaps.sections[0].records.every((r: any) => value(r, 'status') === 'OPEN'));
  assert.equal(gaps.sections[1].records.length, 14); assert.match(gaps.sections[1].boundary, /OPEN_UNIVERSE/);
  assert.ok(gaps.sections[1].records.some((r: any) => r.id === 'LX08_AUDIT_TRAIL'));
  assert.ok(!gaps.sections[1].records.some((r: any) => r.id === 'L04_PACKAGE_COMPATIBILITY'));
  assert.equal(value(rows(await (await get('certification')).json())[0], 'state'), 'NOT_ASSERTED');
  const kpis = rows(await (await get('kpi-definitions')).json()); assert.equal(kpis.length, 11);
  assert.ok(kpis.every((r: any) => value(r, 'state') === 'DEFINITION_ONLY' && !r.fields.some((f: any) => f.name === 'value')));
  const eu = rows(await (await get('european-profile')).json())[0];
  assert.equal(value(eu, 'operative_law_state'), 'UNKNOWN'); assert.equal(value(eu, 'applicability'), 'UNKNOWN');
  const awards = await (await get('awards')).json(); assert.equal(awards.sections[0].records.length, 6); assert.equal(awards.sections[1].records.length, 25);
  assert.ok(awards.sections[0].records.every((r: any) => value(r, 'eligibility_state') === 'UNKNOWN'));
});
test('exact identity drill-down resolves all related links without mode/organisation changes', () => {
  const result = projectProductHub(artifacts, input, access);
  for (const view of Object.keys(HUB_VIEWS) as HubView[]) {
    const body = presentProductView(result, view);
    for (const row of rows(body)) for (const link of row.links) {
      const target = presentProductView(result, link.view, link.record);
      assert.equal(rows(target).length, 1, `${view}:${row.id} -> ${link.view}:${link.record}`);
    }
  }
});
