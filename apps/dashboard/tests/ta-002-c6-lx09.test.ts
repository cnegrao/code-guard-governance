import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));
const removed = ['services/reports.ts', 'repositories/reports.ts'];
const forbidden = /\b(generateExecutiveReport|generateAIActReport|generateDORAReport|gatherReportData|ReportOversight|oversightNotice)\b|(?:services|repositories)\/reports\b|\bpdfkit\b|Compliance\s+Rate|AI\s+Act\s+Exposure|DORA\s+Status/i;
const parse = (text: string) => ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest, true);

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', '.next', 'dist', 'tests', 'test', '__tests__', 'fixtures', 'supabase'].includes(entry.name)) return [];
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? sources(file) : /\.[cm]?[jt]sx?$/.test(file) && !/\.(test|spec)\./.test(file) ? [file] : [];
  });
}

function guardViolations(text: string): string[] {
  const violations: string[] = [];
  const ast = parse(text);
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && (!ts.isStringLiteral(node.moduleSpecifier) ||
      !['next/server', '@/lib/auth'].includes(node.moduleSpecifier.text))) violations.push('unexpected route dependency');
    // A new generator, alias, callback or dynamic import cannot bypass the rejection guard.
    if (ts.isCallExpression(node) && !['requireVerifiedGovernancePrincipal', 'NextResponse.json'].includes(node.expression.getText(ast)))
      violations.push('unexpected route call');
    if (ts.isNewExpression(node) || ts.isExportDeclaration(node)) violations.push('unexpected constructor/re-export');
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (!/await requireVerifiedGovernancePrincipal\(\)/.test(text)) violations.push('missing principal');
  if (!/status: "NOT_ASSESSED"/.test(text) || !/\{ status: 409 \}/.test(text)) violations.push('missing L05 rejection');
  if (!/organisationId: orgId/.test(text)) violations.push('missing tenant binding');
  if (!/error instanceof SessionAuthenticationError/.test(text) || !/\{ status: 401 \}/.test(text) || !/\{ status: 500 \}/.test(text))
    violations.push('missing fail-closed errors');
  return violations;
}

test('LX09: dormant PDF writers, data acquisition and exclusive oversight helper stay removed', () => {
  for (const file of removed) assert.equal(existsSync(path.join(root, 'dashboard', file)), false, file);
  for (const file of sources(path.join(root, 'dashboard'))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), forbidden, path.relative(root, file));
  }
  const manifest = JSON.parse(readFileSync(path.join(root, 'dashboard/package.json'), 'utf8'));
  assert.equal(manifest.dependencies.pdfkit, undefined);
  assert.equal(manifest.devDependencies['@types/pdfkit'], undefined);
});

test('L05: each regulatory route has only authentication and JSON rejection calls', () => {
  for (const report of ['executive', 'ai-act', 'dora']) {
    const file = path.join(root, 'dashboard/app/api/reports', report, 'route.ts');
    assert.deepEqual(guardViolations(readFileSync(file, 'utf8')), [], report);
  }
});

test('LX09 negative controls reject renamed PDF claims and indirect route activation', () => {
  for (const text of ['export function generateExecutiveReport() {}', 'import { gatherReportData as read } from "./data";',
    'const label = "Compliance Rate";', 'const label = "AI Act Exposure";', 'const label = "DORA Status";',
    'import PDF from "pdfkit";']) assert.match(text, forbidden);
  const route = readFileSync(path.join(root, 'dashboard/app/api/reports/executive/route.ts'), 'utf8');
  for (const addition of ['\nrenderRenamedPdf();', '\nconst run = renderRenamedPdf; run();',
    '\nimport("./writer");', '\nnew Writer();', '\nexport { GET } from "./writer";',
    '\nimport "./writer";']) assert.ok(guardViolations(route + addition).length, addition);
  assert.ok(guardViolations(route.replace('status: "NOT_ASSESSED"', 'status: "ASSESSED"')).length);
  assert.ok(guardViolations(route.replace('status: 409', 'status: 200')).length);
});
