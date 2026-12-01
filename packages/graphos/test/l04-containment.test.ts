import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';
import * as publicGraphos from '../src/index';
import { GraphEngine } from '../src/engine';

const root = fileURLToPath(new URL('..', import.meta.url));
const removed = /^(?:buildGovernanceSeed|buildFullGraph|build\w+View|VIEW_META|VIEW_BUILDERS|ViewName|ViewResult|GraphNodeType|GraphNode|GraphEdge)$/;
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : /\.[cm]?[jt]sx?$/.test(path) ? [path] : [];
  });
}

// Inspect executable syntax, not interface declarations describing source observations.
function fixedClaims(source: string): string[] {
  const findings: string[] = [];
  const ast = ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true);
  const constants = new Map<string, ts.Expression>();
  function collect(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) constants.set(node.name.text, node.initializer);
    ts.forEachChild(node, collect);
  }
  collect(ast);
  function valueText(node: ts.Expression, seen = new Set<string>()): string {
    if (ts.isIdentifier(node) && constants.has(node.text) && !seen.has(node.text)) {
      return valueText(constants.get(node.text)!, new Set([...seen, node.text]));
    }
    return node.getText(ast);
  }
  function visit(node: ts.Node) {
    if (ts.isIdentifier(node) && removed.test(node.text)) findings.push(node.text);
    if (ts.isStringLiteralLike(node) && /AI Act Technical File|ISO 42001 Readiness|SOC2 Control Pack|DORA ICT Evidence|GDPR DPIA|Certification Readiness|@councilia\.local/i.test(node.text)) findings.push(node.text);
    if (ts.isArrayLiteralExpression(node) && node.elements.some(element => ts.isStringLiteralLike(element) && /^(?:cert|reg|dec|owner)-/.test(element.text))) findings.push(node.getText(ast));
    let key: string | undefined;
    let value: ts.Expression | undefined;
    if (ts.isPropertyAssignment(node)) {
      key = ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name) ? node.name.text : undefined;
      value = node.initializer;
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)) {
      key = node.left.name.text;
      value = node.right;
    }
    if (key && value) {
      const text = valueText(value);
      if (key === 'kind' && /['"]certificate['"]/.test(text)) findings.push(node.getText(ast));
      if (/^(?:status|complianceStatus|readinessStatus)$/.test(key) && /['"](?:compliant|non_compliant|partial|ready|certified|in_review)['"]/i.test(text)) findings.push(node.getText(ast));
      if (/^(?:score|overallScore|complianceScore|readiness|confidence|costUsd|totalCostUsd|costPerToken|tokensUsed|verdict|certType|email)$/.test(key) && /(?:^|[^\w])(?:\d+(?:\.\d+)?|['"][^'"]+['"])/.test(text)) findings.push(node.getText(ast));
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return findings;
}

test('L04 compatibility files, exports and fabricated scoring methods cannot return', () => {
  assert.equal(existsSync(join(root, 'src/compat.ts')), false);
  assert.equal(existsSync(join(root, 'src/views/index.ts')), false);
  assert.deepEqual(Object.keys(publicGraphos).sort(), [
    'GraphEngine', 'RELATIONSHIP_DEFS', 'projectL15RiskExposure', 'retrieveL15RiskVectors', 'runL15LlmBoundaryStub',
  ].sort());
  for (const name of ['convertToVisualization', 'propagateRisk', 'computeTripleConfidence', 'lens']) {
    assert.equal(name in GraphEngine.prototype, false, name);
  }
});

test('L04 every graphos product source rejects fixed certificates, statuses, grades and costs', () => {
  for (const file of [...sourceFiles(join(root, 'src')), join(root, 'governed.ts')]) {
    assert.deepEqual(fixedClaims(readFileSync(file, 'utf8')), [], file);
  }
});

test('L04 static guard detects renamed fixed claims and permits source field reads', () => {
  for (const source of [
    "const renamed = { kind: 'certificate', label: 'New certificate' };",
    "const renamed = { status: 'compliant' };",
    "const renamed = { complianceStatus: 'partial' };",
    'const renamed = { score: 88 };', 'const renamed = { costUsd: 12450 };',
    'const renamed = { tokensUsed: 12500000 };', "value.status = 'ready';",
    'const amount = 234; const renamed = { costUsd: amount };',
    "const state = 'compliant'; const renamed = { status: state };",
    "const renamed = [['reg-new', 'New regulation', 'compliant']] as const;",
  ]) assert.ok(fixedClaims(source).length > 0, source);
  assert.deepEqual(fixedClaims('const observed = { score: input.score, status: input.status, costUsd: input.costUsd };'), []);
});
