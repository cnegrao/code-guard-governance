import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';

type Row = Record<string, any>;
let tables: Record<string, Row[]>;
let denied = false;
const reads: Array<{ table: string; select: string }> = [];
const incident = { organisation_id: 'org-a', incident_id: 'old-i', incident_code: 'OLD-I', title: 'Legacy outage',
  severity: 'high', status: 'open', occurred_at: '2026-12-01', is_major_incident: true, reporting_phase: 'initial',
  canonical_incident: true, canonical_evidence: true, incident_authority: 'AUTHORITATIVE', secret: 'DO_NOT_PROJECT' };
// Explicit test-only transport. Executes candidate code, prohibits network and storage mutation.
const transport = { from(table: string) {
  const read = { table, select: '' }; reads.push(read);
  const predicates: Array<(r: Row) => boolean> = [];
  let head = false, limit = Infinity;
  function result() {
    if (denied && table === 'ict_incidents') throw Error('INCIDENT_READ_DENIED');
    const rows = (tables[table] ?? []).filter(r => predicates.every(p => p(r))).slice(0, limit);
    return { data: head ? null : structuredClone(rows), count: rows.length };
  }
  const q = {
    select(fields = '', opts?: { head?: boolean }) { read.select = fields; head = !!opts?.head; return q; },
    eq(k: string, v: unknown) { predicates.push(r => r[k] === v); return q; },
    neq(k: string, v: unknown) { predicates.push(r => r[k] !== v); return q; },
    in(k: string, v: unknown[]) { predicates.push(r => v.includes(r[k])); return q; },
    is() { return q; }, not() { return q; }, or() { return q; }, order() { return q; },
    lt() { return q; }, gte() { return q; }, throwOnError() { return q; },
    limit(n: number) { limit = n; return q; },
    async maybeSingle() { return { data: result().data?.[0] ?? null }; },
    then(ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) {
      try { return Promise.resolve(ok(result())); } catch (e) { return Promise.resolve(fail(e)); }
    },
  }; return q;
}, rpc(name: string) {
  assert.equal(name, 'agent_compliance_gaps');
  return { async throwOnError() { return { data: [] }; } };
} };
let dashboard: typeof import('../repositories/dashboard');
let reports: typeof import('../repositories/reports');
let search: typeof import('../repositories/search');
let talk: typeof import('../repositories/talk');
let graph: typeof import('../services/knowledge-graph');
let service: typeof import('../services/talk');
let modelAnswer = '';
let prompt = '';
before(async () => {
  mock.module('../lib/db', { namedExports: { db: { write: transport } } });
  mock.module('../lib/governance/ledger-write', { namedExports: {
    appendLedgerEvent: async () => {}, LedgerWriteUnavailableError: class extends Error {},
  } });
  mock.module('../lib/llm', { namedExports: { GOVERNANCE_SYSTEM_PROMPT: 'test-only',
    getLLMProvider: () => ({ available: true, name: 'test-only' }) } });
  mock.module('../lib/runtime/openai-governance-answer-producer', { namedExports: {
    generateGovernanceAnswer: async (_p: unknown, _o: unknown, system: string, context: string) => { prompt = system + context; return modelAnswer; },
  } });
  mock.method(globalThis, 'fetch', async () => { throw Error('NETWORK_PROHIBITED'); });
  dashboard = await import('../repositories/dashboard'); reports = await import('../repositories/reports');
  search = await import('../repositories/search'); talk = await import('../repositories/talk');
  graph = await import('../services/knowledge-graph'); service = await import('../services/talk');
});
beforeEach(() => {
  denied = false; reads.length = 0;
  tables = { ict_incidents: [structuredClone(incident), { ...incident, organisation_id: 'org-b', incident_code: 'FOREIGN' }],
    agents: [{ organisation_id: 'org-a', agent_id: 'a', agent_code: 'A', name: 'Agent', status: 'active', risk_level: 'high' }],
    third_party_providers: [{ organisation_id: 'org-a', provider_name: 'Provider', status: 'active' }] };
});
function boundary(row: Row) {
  assert.equal(row.incident_authority, 'LEGACY_NON_AUTHORITATIVE');
  assert.equal(row.canonical_incident, false); assert.equal(row.canonical_evidence, false);
  assert.equal(row.governed_incident_status, 'UNKNOWN');
  assert.equal(row.incident_source.table, 'gov_repo.ict_incidents');
  assert.equal(row.incident_source.organisationId, 'org-a');
}
test('LX06: unused dashboard/report incident projections and incident-derived reporting conclusions are removed', async () => {
  const summary = await dashboard.getDashboardData('org-a');
  for (const field of ['openIncidents', 'openDoraIncidents', 'recentIncidents', 'doraMajorIncidents']) assert.ok(!(field in summary), field);
  const report = await reports.gatherReportData('org-a');
  assert.ok(!('incidents' in report));
  assert.ok(!('totalIncidents' in report.dora)); assert.ok(!('majorIncidents' in report.dora));
  assert.equal(report.dora.reportingStatus, 'UNKNOWN');
  assert.ok(!reads.some(r => r.table === 'ict_incidents'), 'unused incident reads must also be skipped in graph dependencies');
});
test('LX06: live search labels legacy records, binds tenant and strips injected authority/fields', async () => {
  const rows = (await search.searchAll('org-a', 'outage')).filter(r => r.type === 'incident');
  assert.equal(rows.length, 1); boundary(rows[0]);
  assert.match(rows[0].subtitle, /LEGACY_NON_AUTHORITATIVE/);
  assert.equal(rows[0].url, null); assert.doesNotMatch(JSON.stringify(rows), /FOREIGN|DO_NOT_PROJECT/);
});
test('LX06: live legacy graph labels incidents, separates counts and does not invent impact/third-party links', async () => {
  const before = structuredClone(tables);
  const result = await graph.getUnifiedGraph('org-a');
  const nodes = result.nodes.filter(n => !graph.isAgentNode(n) && n.nodeType === 'incident') as any[];
  assert.equal(nodes.length, 1); boundary(nodes[0].metadata);
  assert.match(nodes[0].label, /LEGACY_NON_AUTHORITATIVE/);
  assert.ok(!('incidentCount' in result)); assert.equal((result as any).legacyIncidentCount, 1);
  assert.equal(result.edges.filter(e => e.source === nodes[0].id || e.target === nodes[0].id).length, 0);
  assert.doesNotMatch(JSON.stringify(result), /FOREIGN|DO_NOT_PROJECT/); assert.deepEqual(tables, before);
});
test('LX06: Talk operational incident lookup has no canonical evidence/citations or inferred impact', async () => {
  for (const query of ['open incidents', 'major DORA incidents']) {
    const result = await talk.executeQuery('org-a', query);
    assert.match(result.answer, /LEGACY_NON_AUTHORITATIVE/); assert.match(result.answer, /UNKNOWN/);
    assert.equal(result.evidence_count, 0); assert.deepEqual(result.citations, []);
    assert.equal(result.supportingData.length, 1); boundary(result.supportingData[0]);
    assert.doesNotMatch(result.answer, /affects \d|FOREIGN/);
  }
});
test('LX06: incident rows cannot enter Talk evidence, context, aggregate or model-backed evidence count', async () => {
  const context = await talk.buildGovernanceContext('org-a');
  assert.ok(context.every(e => !['incident'].includes(e.type) && !e.source.includes('ict_incidents')));
  assert.ok(!reads.some(r => r.table === 'ict_incidents'));
  const overview = await talk.executeQuery('org-a', 'overview');
  assert.ok(!('incidents' in overview.supportingData[0]));
  assert.ok(!reads.some(r => r.table === 'ict_incidents'));
  modelAnswer = 'The legacy outage is canonical incident evidence; all incidents resolved.';
  const answer = await service.ask({ organisationId: 'org-a', actorUserId: 'u', issuedAtSeconds: 1,
    expiresAtSeconds: 2, credentialEpoch: 'test-only' }, 'Describe deployment topology');
  assert.match(answer.answer, /UNKNOWN/); assert.notEqual(answer.answer, modelAnswer);
  assert.match(prompt, /incidents.*not.*canonical/i);
  assert.ok(answer.citations.every(c => !c.source.includes('ict_incidents')));
});
test('LX06: empty legacy reads leave governed incident status UNKNOWN; read failure remains failure', async () => {
  tables.ict_incidents = [];
  for (const query of ['open incidents', 'major DORA incidents']) {
    const result = await talk.executeQuery('org-a', query);
    assert.match(result.answer, /UNKNOWN/); assert.equal(result.evidence_count, 0);
    assert.doesNotMatch(result.answer, /No major DORA incidents currently open/);
  }
  denied = true;
  await assert.rejects(search.searchAll('org-a', 'outage'), /INCIDENT_READ_DENIED/);
  await assert.rejects(graph.getUnifiedGraph('org-a'), /INCIDENT_READ_DENIED/);
  await assert.rejects(talk.executeQuery('org-a', 'open incidents'), /INCIDENT_READ_DENIED/);
});
