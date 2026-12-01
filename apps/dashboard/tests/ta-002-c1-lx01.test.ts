import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';
import { projectAgent, projectSystem } from '../lib/legacy-control-dto';

type Row = Record<string, any>;
let tables: Record<string, Row[]>;
let denied = false;
const calls: string[] = [];
const legacyAgent = { organisation_id: 'org-a', agent_id: 'legacy-a', agent_code: 'OLD-A', name: 'Same name',
  status: 'active', agent_type: 'autonomous', oversight_level: 'l1_automated',
  canonical_subject: true, subject_authority: 'AUTHORITATIVE', external_refs: { canonical_object_id: 'canonical-a' } };
const legacySystem = { organisation_id: 'org-a', system_id: 'legacy-s', system_code: 'OLD-S', name: 'Same name', status: 'active' };
// Local transport executes the real repositories and graph; no database or network.
const transport = { from(table: string) {
  calls.push(table);
  const predicates: Array<(row: Row) => boolean> = [];
  let start = 0, end = Infinity, head = false;
  function result() {
    if (denied) throw Error('READ_DENIED');
    const rows = (tables[table] ?? []).filter(row => predicates.every(p => p(row)));
    return { data: head ? null : structuredClone(rows.slice(start, end + 1)), count: rows.length };
  }
  const q = {
    select(_fields?: string, options?: { head?: boolean }) { head = options?.head ?? false; return q; },
    eq(key: string, value: unknown) { predicates.push(r => r[key] === value); return q; },
    neq(key: string, value: unknown) { predicates.push(r => r[key] !== value); return q; },
    in(key: string, values: unknown[]) { predicates.push(r => values.includes(r[key])); return q; },
    is(key: string, value: unknown) { predicates.push(r => (r[key] ?? null) === value); return q; },
    not() { return q; }, or() { return q; }, order() { return q; }, throwOnError() { return q; },
    limit(n: number) { end = n - 1; return q; },
    range(a: number, b: number) { start = a; end = b; return q; },
    async maybeSingle() { return { data: result().data?.[0] ?? null }; },
    then(resolve: (value: unknown) => unknown, reject: (e: unknown) => unknown) {
      try { return Promise.resolve(resolve(result())); } catch (e) { return Promise.resolve(reject(e)); }
    },
  };
  return q;
}, rpc(name: string) {
  assert.equal(name, 'agent_compliance_gaps');
  return { async throwOnError() { if (denied) throw Error('READ_DENIED'); return { data: [] }; } };
} };
let agents: typeof import('../repositories/agents');
let systems: typeof import('../repositories/systems');
let search: typeof import('../repositories/search');
let talk: typeof import('../repositories/talk');
let graph: typeof import('../services/knowledge-graph');
let canonical: typeof import('../lib/workspace/executive-query');
let service: typeof import('../services/talk');
let modelAnswer = '';
let modelPrompt = '';
const canonicalCalls: string[] = [];
before(async () => {
  mock.module('../lib/db', { namedExports: { db: { write: transport } } });
  mock.module('../lib/governance/ledger-write', { namedExports: {
    appendLedgerEvent: async () => {}, LedgerWriteUnavailableError: class extends Error {},
  } });
  mock.module('../lib/llm', { namedExports: { GOVERNANCE_SYSTEM_PROMPT: 'fixture',
    getLLMProvider: () => ({ available: true, name: 'fixture' }) } });
  mock.module('../lib/runtime/openai-governance-answer-producer', { namedExports: {
    generateGovernanceAnswer: async (_p: unknown, _org: string, prompt: string) => { modelPrompt = prompt; return modelAnswer; },
  } });
  mock.module('../lib/governance/persistence', { namedExports: { privilegedDb: { rpc: async (name: string) => {
    canonicalCalls.push(name);
    assert.equal(name, 'read_executive_workspace_v1');
    return { data: { organisation_id: 'org-a', page_size: 12, page: 1,
      objects: [{ organisation_id: 'org-a', canonical_object_id: 'canonical-a', kind: 'AGENT', name: 'Same name' }],
      subjects: [{ id: 'canonical-a', facts: [], risks: { overlay_status: 'UNKNOWN', items: [] } }] } };
  } } } });
  mock.method(globalThis, 'fetch', async () => { throw Error('NETWORK_PROHIBITED'); });
  agents = await import('../repositories/agents'); systems = await import('../repositories/systems');
  search = await import('../repositories/search'); talk = await import('../repositories/talk');
  graph = await import('../services/knowledge-graph');
  canonical = await import('../lib/workspace/executive-query');
  service = await import('../services/talk');
});
beforeEach(() => {
  denied = false; calls.length = 0; canonicalCalls.length = 0;
  tables = { agents: [structuredClone(legacyAgent), { ...legacyAgent, organisation_id: 'org-b', agent_id: 'foreign' }],
    ai_systems: [structuredClone(legacySystem)], agent_edges: [], organisations: [] };
});
function boundary(value: object) {
  const row = value as Row;
  assert.equal(row.subject_authority, 'LEGACY_NON_AUTHORITATIVE');
  assert.equal(row.subject_population, 'LEGACY_INVENTORY');
  assert.equal(row.canonical_subject, false);
}
test('LX01: public agent/system DTOs cannot present a legacy identity as canonical', () => {
  boundary(projectAgent(legacyAgent as any)); boundary(projectSystem(legacySystem as any));
});
test('LX01: list/detail repository reads label inventory and preserve tenant, IDs and storage', async () => {
  const before = structuredClone(tables);
  const a = await agents.getAgents('org-a'), s = await systems.getSystems('org-a');
  assert.equal(a.total, 1); assert.equal(s.total, 1);
  boundary(a.agents[0]); boundary(s.systems[0]);
  boundary((await agents.getAgentById('org-a', 'legacy-a'))!);
  boundary((await systems.getSystemById('org-a', 'legacy-s'))!);
  assert.equal(await agents.getAgentById('org-a', 'foreign'), null);
  assert.deepEqual(tables, before);
});
test('LX01: search by name remains legacy text lookup, with no canonical resolution', async () => {
  const rows = await search.searchAll('org-a', 'Same name');
  assert.equal(rows.length, 2);
  for (const row of rows) { boundary(row); assert.match(row.subtitle, /LEGACY_NON_AUTHORITATIVE/); }
  assert.deepEqual(rows.map(r => r.id), ['legacy-a', 'legacy-s']);
  assert.ok(!calls.some(c => /canonical|registry/.test(c)));
});
test('LX01: graph labels nodes/edges/count population as legacy; no canonical population inferred', async () => {
  tables.agent_edges = [{ organisation_id: 'org-a', source_agent_id: 'legacy-a', target_agent_id: 'legacy-a', relationship_type: 'USES', is_active: true }];
  const result = await graph.getUnifiedGraph('org-a');
  boundary(result); assert.equal((result as any).count_population, 'LEGACY_INVENTORY');
  assert.equal((result as any).canonical_population, 'UNKNOWN');
  assert.equal(result.agentCount, 1); assert.equal(result.systemCount, 1);
  boundary(result.nodes.find(n => 'agent_id' in n)!);
  boundary((result.nodes.find(n => 'nodeType' in n && n.nodeType === 'ai_system') as any).metadata);
  boundary(result.edges[0].metadata);
});
test('LX01: Talk overview never calls legacy counts a governed estate', async () => {
  const result = await talk.executeQuery('org-a', 'overview');
  assert.doesNotMatch(result.answer, /AI Governance Estate/);
  assert.match(result.answer, /LEGACY_NON_AUTHORITATIVE/);
  assert.match(result.answer, /canonical.*UNKNOWN/i);
  boundary(result.supportingData[0]);
});
test('LX01: Talk agent/system context and direct text lookup carry the identity boundary', async () => {
  const context = await talk.buildGovernanceContext('org-a');
  for (const row of context.filter(e => ['agent', 'system'].includes(e.type))) boundary(row.fields);
  const lexical = await talk.lexicalAgentLookup('org-a', 'Same name');
  boundary(lexical[0].fields);
  assert.match(talk.formatContextForLLM(context), /not canonical subjects/i);
});
test('LX01: same-name legacy inventory does not contribute to existing canonical counts', async () => {
  tables.agents.push(...Array.from({ length: 20 }, (_, i) => ({ ...legacyAgent, agent_id: `old-${i}` })));
  const legacy = await graph.getUnifiedGraph('org-a'); await talk.executeQuery('org-a', 'overview');
  assert.equal(legacy.agentCount, 21); assert.equal(canonicalCalls.length, 0);
  const actual = await canonical.getExecutiveWorkspace({ organisationId: 'org-a', actorUserId: 'user',
    issuedAtSeconds: 100, expiresAtSeconds: 200, credentialEpoch: 'fixture' });
  assert.equal(actual.agentCount, 1); assert.equal(actual.objectCount, 1);
  assert.deepEqual(canonicalCalls, ['read_executive_workspace_v1']);
  assert.deepEqual(actual.subjects.map(s => s.id), ['canonical-a']);
  assert.ok(!calls.some(c => /canonical|registry/.test(c)));
});
test('LX01: denied reads fail rather than inventing an empty canonical population', async () => {
  denied = true;
  await assert.rejects(agents.getAgents('org-a'), /READ_DENIED/);
  await assert.rejects(graph.getUnifiedGraph('org-a'), /READ_DENIED/);
  await assert.rejects(talk.executeQuery('org-a', 'overview'), /READ_DENIED/);
});
test('LX01: Talk model output cannot promote same-name legacy inventory to canonical subjects', async () => {
  for (const claim of ['Same name is a canonical agent.', 'This is the governed population.', 'Este agente é canônico.']) {
    modelAnswer = claim;
    const result = await service.ask({ organisationId: 'org-a', actorUserId: 'user', issuedAtSeconds: 100,
      expiresAtSeconds: 200, credentialEpoch: 'fixture' }, 'Describe deployment topology');
    assert.equal(result.intent, 'llm_generated'); boundary(result);
    assert.match(result.answer, /not canonical subjects/); assert.notEqual(result.answer, claim);
    assert.match(modelPrompt, /not canonical subjects/);
    for (const row of result.supportingData) boundary(row);
  }
});
