import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(__dirname, '../../..');
const source = (file: string) => readFileSync(resolve(root, file), 'utf8');
function files(directory: string): string[] {
  return readdirSync(resolve(root, directory), { withFileTypes: true }).flatMap(entry => {
    const file = `${directory}/${entry.name}`;
    if (['node_modules', '.next', 'tests', '__tests__', 'reports', 'docs', 'supabase', 'dist'].includes(entry.name)) return [];
    return entry.isDirectory() ? files(file) : /\.[cm]?[jt]sx?$/.test(entry.name) ? [file] : [];
  });
}
test('LX06: only three inventoried operational reads may access ict_incidents; no canonical/Hub/evidence bridge', () => {
  const found: string[] = [];
  for (const file of ['apps', 'packages', 'services'].flatMap(files)) {
    const ast = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'from' && node.arguments[0]
        && ts.isStringLiteralLike(node.arguments[0]) && node.arguments[0].text === 'ict_incidents') found.push(file);
      ts.forEachChild(node, visit);
    } visit(ast);
  }
  assert.deepEqual(found.sort(), ['apps/dashboard/repositories/search.ts', 'apps/dashboard/repositories/talk.ts',
    'apps/dashboard/services/knowledge-graph.ts']);
});
test('LX06: removed projections, evidence type and fabricated incident links cannot return', () => {
  // C6 owns removal of these modules; LX06 must never restore them for a test.
  for (const file of ['apps/dashboard/repositories/reports.ts', 'apps/dashboard/services/reports.ts']) {
    assert.equal(existsSync(resolve(root, file)), false, file);
  }
  const dashboard = source('apps/dashboard/repositories/dashboard.ts');
  assert.doesNotMatch(dashboard, /ict_incidents|openIncidents|openDoraIncidents|recentIncidents|doraMajorIncidents|totalIncidents|majorIncidents/);
  // Even indirect graph dependencies must not fetch the removed incident input.
  assert.doesNotMatch(dashboard, /getUnifiedGraph\(orgId\)/);
  assert.match(dashboard, /includeLegacyIncidents: false/);
  const graph = source('apps/dashboard/services/knowledge-graph.ts');
  assert.doesNotMatch(graph, /\bincidentCount\b|type: "(?:affects|involves)"/);
  assert.match(graph, /metadata: projectLegacyIncident\(inc, orgId\)/);
  const talk = source('apps/dashboard/repositories/talk.ts');
  const context = talk.slice(talk.indexOf('export async function buildGovernanceContext'), talk.indexOf('export async function lexicalAgentLookup'));
  assert.doesNotMatch(context, /ict_incidents|type: "incident"/);
  assert.match(talk, /type: "agent" \| "system" \| "gap" \| "direct_lexical"/);
  assert.doesNotMatch(talk, /No major DORA incidents currently open|affects \$\{deps\}/);
  assert.match(source('apps/dashboard/services/talk.ts'), /containLegacyIncidentText\(llmAnswer\)/);
});
