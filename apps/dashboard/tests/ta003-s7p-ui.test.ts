import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { readProductRepository } from '../../../packages/assurance-hub-contracts/src/product-repository';
import { HUB_BINDING_QUERY, HUB_VIEWS, hubHref, type HubView } from '../lib/assurance-hub/views';
import { signToken } from '../lib/auth/session-token';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const artifacts = readProductRepository(root);
let source = artifacts, cookie: string | undefined, valid: string, acquire = 0;
let Page: typeof import('../app/(dashboard)/trust-assurance/[view]/page').default;
let Overview: typeof import('../app/(dashboard)/trust-assurance/page').default;
before(async () => {
  Object.assign(globalThis, { React });
  process.env.JWT_SECRET = 'ta003-s7p-local-tests-strong-key-0123456789abcdef';
  valid = await signToken({ sub: 'user-a', org: 'tenant-a', email: 'offline@example.invalid', role: 'user', credentialEpoch: '2026-10-20T00:00:00Z' });
  mock.module('server-only', { namedExports: {} });
  mock.module('next/headers', { namedExports: { cookies: async () => ({ get: () => cookie ? { value: cookie } : undefined }) } });
  mock.module('next/link', { defaultExport: ({ children, ...props }: any) => React.createElement('a', props, children) });
  mock.module('../../../packages/assurance-hub-contracts/src/product-repository', { namedExports: { readProductRepository: () => { acquire++; return source; } } });
  Page = (await import('../app/(dashboard)/trust-assurance/[view]/page')).default;
  Overview = (await import('../app/(dashboard)/trust-assurance/page')).default;
});
beforeEach(() => { source = artifacts; cookie = valid; acquire = 0; });
const query = { mode: 'PRODUCT_ASSURANCE', organisation_id: 'null' };
async function html(view: string, searchParams: Record<string, string | string[]> = query) {
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ view }), searchParams: Promise.resolve(searchParams) }));
}
function noArithmetic(markup: string) {
  assert.doesNotMatch(markup, /known_population|denominator|total_population|numeric_completeness|\d\s*%|role="progressbar"|<progress|text-success|bg-success|text-green|bg-green|CANARY_RAW_PACK/);
}
test('A–K real SSR pages: permanent candidate banner/HOLD, mode, visible UNKNOWN reasons, accessible provenance and no prohibited arithmetic/green', async () => {
  for (const view of Object.keys(HUB_VIEWS) as HubView[]) {
    const markup = await html(view);
    assert.ok(markup.includes(`${HUB_VIEWS[view][0]} · ${HUB_VIEWS[view][1].replace('&', '&amp;')}`), view);
    assert.match(markup, /Internal candidate — not approved for demo or publication/);
    assert.match(markup, /sticky top-0/); assert.match(markup, /Exposure: HOLD/); assert.match(markup, /PRODUCT_ASSURANCE/);
    assert.match(markup, /organisation_id: null/); assert.match(markup, /TENANT.*HOLD.*UNKNOWN/); assert.match(markup, /QUALIFIED_REVIEW.*HOLD.*UNKNOWN/);
    assert.match(markup, /Provenance &amp; limitations/); assert.match(markup, /SHA-256/); assert.match(markup, /TA-003-S4.1/);
    assert.match(markup, /Effective at:/); assert.match(markup, /Recorded cutoff:/); assert.match(markup, /Generated at:/);
    assert.equal((markup.match(/aria-current="page"/g) ?? []).length, 1); noArithmetic(markup);
  }
  const entry = renderToStaticMarkup(await Overview({ searchParams: Promise.resolve({}) }));
  assert.match(entry, /A · Overview/); assert.match(entry, /Exposure: HOLD/);
});
test('W-V1-02/08: SSR rejects forged sessions and mixed mode/org, duplicate query and renderer selectors without source acquisition', async () => {
  for (const token of [undefined, 'forged']) {
    cookie = token; const markup = await html('claims');
    assert.match(markup, /ACCESS_DENIED/); assert.doesNotMatch(markup, /CL-CERTIFICATION|exact wording|61 OPEN/); noArithmetic(markup);
  }
  cookie = valid;
  const rejectedQueries: Array<Record<string, string | string[]>> = [
    { mode: 'TENANT_ASSURANCE' }, { organisation_id: 'tenant-a' }, { mode: ['PRODUCT_ASSURANCE', 'TENANT_ASSURANCE'] },
    { ...query, renderer: 'PERCENT' }, { ...query, organization_id: 'null' },
  ];
  for (const search of rejectedQueries) {
    const markup = await html('claims', search);
    assert.match(markup, /REJECTED/); assert.doesNotMatch(markup, /CL-CERTIFICATION|INELIGIBLE/);
  }
  assert.equal(acquire, 0);
});
test('W-V1-08/12: source failure renders UNKNOWN and reason on every page, without empty/zero or affirmative claim fallback', async () => {
  source = artifacts.filter(a => !a.path.includes('commercial-claims-register'));
  for (const view of Object.keys(HUB_VIEWS)) {
    const markup = await html(view);
    assert.match(markup, /UNKNOWN/); assert.match(markup, /MISSING_ARTIFACT/); assert.match(markup, /no absence or zero is inferred/i);
    assert.doesNotMatch(markup, /61 OPEN|CL-CERTIFICATION|>CERTIFIED<|>ELIGIBLE<|0 OPEN/); noArithmetic(markup);
  }
});
test('W-V1-12/13/14/16 on rendered screens: ceilings/access/use, separate populations, narrow SAFE and audit boundaries, external state and HOLD', async () => {
  const claims = await html('claims');
  assert.equal((claims.match(/>INELIGIBLE</g) ?? []).length, 42);
  assert.equal((claims.match(/>INTERNAL_ONLY</g) ?? []).length, 42);
  assert.equal((claims.match(/>PROHIBITED</g) ?? []).length, 42);
  assert.match(claims, /S2_COMMERCIAL_CLAIMS_REGISTER/); assert.match(claims, /NO_AFFIRMATIVE_CLAIM/);
  const gaps = await html('gaps');
  assert.match(gaps, /Historical S2 assurance gaps: 61 OPEN/); assert.match(gaps, /Known E1 exposure members shown: 14/);
  assert.match(gaps, /ASSURANCE_GAPS/); assert.match(gaps, /PRESENTATION_EXPOSURE_GATES/);
  assert.match(gaps, /OPEN_UNIVERSE_NOT_EXHAUSTIVE/); assert.match(gaps, /SAFE is limited/); assert.match(gaps, /No audit payload is read here/);
  assert.doesNotMatch(gaps, />75<|75 (?:gaps|records)|61 total gaps|combined total/);
  assert.match(await html('certification'), /NOT_ASSERTED/);
  const eu = await html('european-profile'); assert.match(eu, /operative law state<\/dt><dd[^>]*>UNKNOWN/); assert.match(eu, /applicability<\/dt><dd[^>]*>UNKNOWN/);
  const awards = await html('awards'); assert.match(awards, /source assertions/); assert.match(awards, /UNKNOWN/); assert.match(awards, /conflict/i);
  const kpis = await html('kpi-definitions'); assert.equal((kpis.match(/>state<\/dt><dd[^>]*>DEFINITION_ONLY</g) ?? []).length, 11);
  assert.match(kpis, /no calculated value/);
});
test('exact drill-down links preserve PRODUCT/null; filtering never promotes empty selection into known absence', async () => {
  const markup = await html('claims', { ...query, record: 'CL-CERTIFICATION-01' });
  assert.equal((markup.match(/>INELIGIBLE</g) ?? []).length, 1);
  assert.match(markup, /mode=PRODUCT_ASSURANCE&amp;organisation_id=null&amp;record=/);
  assert.match(await html('claims', { ...query, record: 'missing' }), /UNKNOWN — source, pin or exact record unavailable/);
  assert.equal(hubHref('claims', 'a/b?#'), `/trust-assurance/claims?${HUB_BINDING_QUERY}&record=a%2Fb%3F%23`);
});
test('navigation is additive and server acquisition/raw historical sources cannot enter a client module', () => {
  const sidebar = readFileSync(new URL('../components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  assert.match(sidebar, /href: "\/trust-assurance", label: "Trust & Assurance"/);
  const component = readFileSync(new URL('../components/assurance-hub/ProductHub.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(component, /use client|product-repository|product-pack|readProductRepository|JSON.stringify|dangerouslySetInnerHTML/);
});
