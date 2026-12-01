import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dashboard = 'apps/dashboard/';
const entries = ['repositories/agents.ts', 'repositories/systems.ts', 'repositories/search.ts',
  'repositories/talk.ts', 'services/knowledge-graph.ts'].map(p => dashboard + p);
const source = (file: string) => ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
function walk(node: ts.Node, visitor: (n: ts.Node) => void) { visitor(node); node.forEachChild(n => walk(n, visitor)); }
function resolve(from: string, specifier: string): string | undefined {
  const target = specifier.startsWith('@/') ? dashboard + specifier.slice(2)
    : specifier.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier)) : undefined;
  if (!target) return undefined;
  return [target, target + '.ts', target + '.tsx', target + '/index.ts'].find(p => existsSync(path.join(root, p)));
}
const legacyTables = new Set(['agents', 'ai_systems', 'governance_users', 'agent_risk_propagation', 'agent_resource_links',
  'agent_edges', 'ict_incidents', 'third_party_providers', 'control_findings', 'organisations']);

/** Closed source boundary: a legacy reader cannot acquire canonical inputs at all,
 * including through a new local helper. Stronger than matching a spelling of name equality.
 * Existing legacy text search and legacy-to-discovery heuristics remain permitted. */
function sourceViolations(ast: ts.SourceFile): string[] {
  const violations: string[] = [];
  walk(ast, n => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      if (!('importClause' in n && n.importClause?.isTypeOnly) &&
        /canonical|registry|governance\/|workspace\/|@council\//i.test(n.moduleSpecifier.text)) violations.push(n.getText(ast));
    }
    if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression) && ['from', 'rpc'].includes(n.expression.name.text)) {
        const arg = n.arguments[0];
        if (!arg || !ts.isStringLiteral(arg) ||
          !(n.expression.name.text === 'from' ? legacyTables.has(arg.text) : arg.text === 'agent_compliance_gaps')) violations.push(n.getText(ast));
      }
      // Dynamic module acquisition could bypass the transitive static boundary.
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword || n.expression.getText(ast) === 'require' ||
        /^(fetch|eval|Function)$/.test(n.expression.getText(ast))) violations.push(n.getText(ast));
    }
    // Canonical selectors/objects cannot be embedded in selects, inline bridges or aliases.
    if ((ts.isStringLiteral(n) && /canonical_objects|canonical_registry|canonical_object_id|canonicalObjectId/i.test(n.text)) ||
      (ts.isIdentifier(n) && /canonicalObject|canonicalAgent|canonicalSystem|registrySubject/i.test(n.text))) violations.push(n.getText(ast));
  });
  return violations;
}
test('LX01 static: transitive legacy readers cannot acquire canonical data or introduce a name bridge', () => {
  const visited = new Set<string>(), pending = [...entries]; const failures: string[] = [];
  while (pending.length) {
    const file = pending.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    const ast = source(file);
    failures.push(...sourceViolations(ast).map(v => `${file}: ${v}`));
    for (const n of ast.statements) {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
        if (ts.isImportDeclaration(n) && n.importClause?.isTypeOnly) continue;
        const target = resolve(file, n.moduleSpecifier.text);
        if (target) pending.push(target);
      }
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
  assert.ok(visited.has(dashboard + 'lib/legacy-subject.ts'));
});
test('LX01 static guard rejects representative name joins, aliases, nested selects and dynamic bridges', () => {
  const mutations = [
    'const hit = canonicalObjects.find(c => c.name === legacy.name);',
    'import { read as resolveByName } from "@/lib/governance/registry-read";',
    'db.from("canonical_objects").select("*").eq("name", legacy.name);',
    'db.from("agents").select("*,canonical_objects!inner(name)");',
    'db.from(table).select("*").eq("name", legacy.name);',
    'const bridge = await import("./name-bridge");',
  ];
  for (const text of mutations) assert.ok(sourceViolations(ts.createSourceFile('mutation.ts', text, ts.ScriptTarget.Latest, true)).length, text);
  assert.deepEqual(sourceViolations(ts.createSourceFile('allowed.ts', 'db.from("agents").select("name").ilike("name", term);', ts.ScriptTarget.Latest, true)), []);
});
test('LX01 static: canonical Executive acquisition retains its canonical-only RPC and no legacy import/fallback', () => {
  const ast = source(dashboard + 'lib/workspace/executive-query.ts');
  const acquisitions: string[] = [];
  walk(ast, n => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ['from', 'rpc'].includes(n.expression.name.text) &&
      n.expression.expression.getText(ast) !== 'Buffer') {
      acquisitions.push(n.arguments[0].getText(ast));
    }
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier))
      assert.doesNotMatch(n.moduleSpecifier.text, /repositories\/|legacy|knowledge-graph/);
  });
  assert.deepEqual(acquisitions, ["'read_executive_workspace_v1'"]);
});

function productionFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', '.next', 'dist', 'tests', '__tests__', 'fixtures'].includes(entry.name)) return [];
    const file = dir + '/' + entry.name;
    return entry.isDirectory() ? productionFiles(file) : /\.[cm]?[jt]sx?$/.test(file) && !/\.(test|spec)\./.test(file) ? [file] : [];
  });
}
const contained: Record<string, string> = {
  // f9cd8ac changes unified.ts and is an ancestor of #84 merge b06d783.
  'packages/scanner/src/unified.ts': '#84',
  'packages/scanner/src/core/classifier.ts': '#84',
  'packages/scanner/src/codeguard/classifier.ts': '#84',
  'apps/dashboard/lib/agent-detail-dto.ts': '#85',
  'apps/dashboard/services/agents.ts': '#85/#86',
  'apps/dashboard/repositories/talk.ts': '#87',
  'apps/dashboard/services/knowledge-graph.ts': '#87',
};
// C6 removed the dormant Reports path and its exclusive oversightNotice helper.
const projections = new Set(['projectScannerOversight', 'projectCodeguardOversight', 'projectAgentOversight', 'projectAgentDetail']);
test('LX07 auxiliary: list every direct/aliased/namespace projection caller and report residuals without repair', t => {
  const inventory: Array<{ file: string; line: number; projection: string; disposition: string }> = [];
  for (const file of ['apps', 'packages', 'services'].flatMap(productionFiles).sort()) {
    const ast = source(file); const aliases = new Map<string, string>();
    for (const n of ast.statements) if (ts.isImportDeclaration(n)) {
      const bindings = n.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) {
        const name = e.propertyName?.text ?? e.name.text;
        if (projections.has(name)) aliases.set(e.name.text, name);
      }
    }
    walk(ast, n => {
      if (!ts.isCallExpression(n)) return;
      // Include projections passed as callbacks (e.g. rows.map(projectAgentDetail)).
      for (const reference of [n.expression, ...n.arguments]) {
        const name = ts.isPropertyAccessExpression(reference) ? reference.name.text : reference.getText(ast);
        const projection = aliases.get(name) ?? name;
        if (!projections.has(projection)) continue;
        inventory.push({ file, line: ast.getLineAndCharacterOfPosition(n.getStart(ast)).line + 1, projection,
          disposition: contained[file] ?? 'RESIDUAL_REPORT_ONLY' });
      }
    });
  }
  assert.ok(inventory.length > 0);
  t.diagnostic('LX07_PROJECTION_CALLERS=' + JSON.stringify(inventory));
  t.diagnostic('LX07_RESIDUAL_CALLERS=' + JSON.stringify(inventory.filter(i => i.disposition === 'RESIDUAL_REPORT_ONLY')));
});
