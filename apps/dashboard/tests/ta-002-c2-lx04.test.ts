import assert from 'node:assert/strict';
import { before, mock, test } from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyseFinOps } from '../../../packages/scanner/src/codeguard/enrichment/finops';
import { finOpsToSignals } from '../../../packages/scanner/src/l15/finops-signal-adapter';

const root = resolve(__dirname, '../../..');
const source = (path: string) => readFileSync(resolve(root, path), 'utf8');
function sources(path: string): string[] {
  return readdirSync(resolve(root, path), { withFileTypes: true }).flatMap(entry => {
    const child = `${path}/${entry.name}`;
    return entry.isDirectory() ? sources(child) : /\.[cm]?[jt]sx?$/.test(entry.name) ? [child] : [];
  });
}

test('LX04/LX05: CostAnalytics and its unused financial/budget wiring cannot return', () => {
  assert.equal(existsSync(resolve(root, 'apps/extension/src/dashboard/cost-analytics.ts')), false);
  for (const file of [...sources('apps/extension/src'), ...sources('apps/extension/api')]) {
    assert.doesNotMatch(source(file), /CostAnalytics|costAnalytics|cost-analytics|codeguard_metrics/, file);
  }
  const orchestrator = source('apps/extension/src/intelligence/orchestrator.ts');
  assert.doesNotMatch(orchestrator, /setupCostManagement|getUsageStats|budgetAlerts|smartRouter|actualCost|totalEstimatedCost|monthlySpend|savings|forecast|budgetUsed|budgetLimit|1000/);
  const scan = source('apps/extension/api/v1/scan.ts');
  assert.doesNotMatch(scan, /\bcost\s*:|monthlySpend|totalSpend|budgetUsed|savings|forecast/);
});

test('LX04: legacy graph service and React Flow cannot expose estimated cost/spend fields', () => {
  for (const file of ['apps/dashboard/services/knowledge-graph.ts', 'apps/dashboard/components/graph/ReactFlowGraph.tsx']) {
    assert.doesNotMatch(source(file), /costEstimate|costRisk|monthlyCostEstimate|monthly_cost_estimate|\bfinops\b|\b(?:cost|spend|savings|budgetUsed)\s*[:?]/i, file);
  }
  assert.match(source('apps/dashboard/app/(dashboard)/graph/page.tsx'), /CanonicalGraph/);
});

let storedAgent: Record<string, unknown>;
let graph: typeof import('../services/knowledge-graph');
before(async () => {
  mock.module('../lib/db', { namedExports: { db: { write: { from(table: string) {
    const q = {
      select() { return q; }, eq() { return q; }, neq() { return q; }, not() { return q; }, throwOnError() { return q; },
      async maybeSingle() { return { data: null }; },
      then(done: (v: unknown) => unknown) { return Promise.resolve(done({ data: table === 'agents' ? [structuredClone(storedAgent)] : [] })); },
    };
    return q;
  } } } } });
  mock.module('../lib/governance/ledger-write', { namedExports: {
    appendLedgerEvent: async () => { throw Error('WRITE_PROHIBITED'); }, LedgerWriteUnavailableError: class extends Error {},
  } });
  mock.method(globalThis, 'fetch', async () => { throw Error('NETWORK_PROHIBITED'); });
  graph = await import('../services/knowledge-graph');
});

test('LX04: stored legacy amounts, zero, malformed and absent FinOps never enter graph DTOs', async () => {
  for (const finops of [undefined, null, 'malformed', {}, { monthlyCostEstimate: 0, costRisk: 'low' },
    { monthlyCostEstimate: 987654321, costRisk: 'FINANCIAL_SENTINEL' },
    { monthlyCostEstimate: 987654321, costEvidence: { kind: 'HEURISTIC', authority: 'QUARANTINED' } }]) {
    storedAgent = { agent_id: 'agent-a', agent_code: 'OLD-A', name: 'worker', status: 'active',
      risk_level: 'low', agent_type: 'assistive', external_refs: { discovery: { repository: 'owner/repo', finops,
        lineage: { containsPii: true }, summary: { trust_zone: 'sandbox' } } } };
    const storedBefore = structuredClone(storedAgent);
    const result = await graph.getUnifiedGraph('org-a');
    const agent = result.nodes.find(graph.isAgentNode)!;
    assert.equal(result.agentCount, 1);
    assert.equal(agent.name, 'worker');
    assert.equal(agent.enrichment?.trustZone, 'sandbox');
    assert.equal(agent.enrichment?.containsPii, true);
    assert.equal(agent.subject_authority, 'LEGACY_NON_AUTHORITATIVE');
    assert.doesNotMatch(JSON.stringify(result), /costEstimate|costRisk|monthlyCostEstimate|987654321|FINANCIAL_SENTINEL|finops/);
    assert.deepEqual(storedAgent, storedBefore, 'projection does not mutate stored data');
  }
});

test('LX04: scanner PR #96 remains HEURISTIC/QUARANTINED and L15 ignores amounts', () => {
  const finops = analyseFinOps('import OpenAI from "openai"; openai.chat.completions.create({});');
  assert.deepEqual(finops.costEvidence, {
    kind: 'HEURISTIC', authority: 'QUARANTINED', observedCostState: 'UNKNOWN', evidenceState: 'NOT_EVIDENCED',
  });
  const context = { organisationId: '00000000-0000-4000-8000-000000000017', intakeKeyPrefix: 'c2', detectorVersion: '1.0.0',
    subject: { mode: 'CANONICAL_OBJECT', kind: 'AGENT_VERSION', canonicalObjectId: 'canonical-object:av' },
    evidence: [{ tag: 'DISCOVERY_EVIDENCE', targetId: 'evidence:scan-1' }] } as const;
  assert.deepEqual(finOpsToSignals({ ...finops, monthlyCostEstimate: 987654321, costRisk: 'critical' }, context),
    finOpsToSignals({ ...finops, monthlyCostEstimate: 0, costRisk: 'low' }, context));
});
