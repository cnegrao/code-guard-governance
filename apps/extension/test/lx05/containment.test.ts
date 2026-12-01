import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { PROVIDERS, ROUTING_CONFIG } from '../../src/core/llm-config';
import { LLMRouter } from '../../src/core/llm-router';

const root = resolve(__dirname, '../..');
const source = (file: string) => readFileSync(resolve(root, file), 'utf8');
function sources(dir: string): string[] {
    return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(entry => {
        const child = `${dir}/${entry.name}`;
        return entry.isDirectory() ? sources(child) : /\.[cm]?[jt]sx?$/.test(entry.name) ? [child] : [];
    });
}

test('LX05: unused alert/router modules, alias and orchestration budget API cannot return', () => {
    for (const file of ['src/alerts/budget-alerts.ts', 'src/optimization/smart-router.ts']) assert.equal(existsSync(resolve(root, file)), false, file);
    for (const file of [...sources('src'), ...sources('api'), ...sources('bin'), ...sources('packages/sdk/src')]) {
        assert.doesNotMatch(source(file), /BudgetAlerts|budgetAlerts|budget-alerts|SmartRouter|smartRouter|smart-router|ACTIVE_CONFIG|budgetUsed|budgetLimit|remainingBudget|projectedOverage|maxPer(?:Scan|Patch|Embed|Explain)|checkCostLimit/, file);
        if (!['src/core/llm-config.ts', 'src/core/llm-router.ts'].includes(file)) {
            assert.doesNotMatch(source(file), /\bmaxMonthly\b|\bcostLimits\b|checkMonthlyLimit|LOCAL_LIMIT_BOUNDARY/, `${file}: local warning configuration cannot feed another consumer`);
        }
    }
    assert.doesNotMatch(source('src/intelligence/orchestrator.ts'), /checkCostLimit|checkMonthlyLimit|percentage/);
});

test('LX05: only inventoried warning defaults may exist, with explicit local non-authority', () => {
    assert.deepEqual(ROUTING_CONFIG.costLimits, {
        authority: 'NON_AUTHORITATIVE', scope: 'LOCAL_PROCESS', source: 'LOCAL_DEFAULT', behavior: 'WARNING_ONLY',
        maxMonthly: 1000,
    });
    const allowed = new Set(['maxMonthly']);
    const manifest = JSON.parse(source('package.json'));
    assert.doesNotMatch(JSON.stringify(manifest.contributes), /budget|monthly.?limit|(?:spend|cost).?limit/i);
    for (const file of [...sources('src'), ...sources('api'), ...sources('bin'), ...sources('packages/sdk/src')]) {
        const tree = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true);
        function visit(node: ts.Node) {
            if ((ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) || ts.isVariableDeclaration(node)) && node.initializer && node.name) {
                const name = node.name.getText(tree).replace(/['"]/g, '');
                if (/budget|(?:spend|cost).*limit|limit.*(?:spend|cost)|monthlyLimit|max(?:Monthly|PerScan|PerPatch|PerEmbed|PerExplain)|max.*(?:cost|spend)/i.test(name)) {
                    assert.ok(file === 'src/core/llm-config.ts' && (allowed.has(name) || name === 'costLimits'), `${file}: unreviewed budget/limit default ${name}`);
                }
            }
            ts.forEachChild(node, visit);
        }
        visit(tree);
    }
});

test('LX05: monthly status/logs never export budget percentage, amount, validation or KPI', t => {
    const original = PROVIDERS.openai.pricing;
    t.after(() => { PROVIDERS.openai.pricing = original; });
    PROVIDERS.openai.pricing = { inputPer1M: 1, outputPer1M: 1 };
    const warnings: string[] = [];
    t.mock.method(console, 'warn', (message: string) => { warnings.push(message); });
    const router = new LLMRouter();
    router.trackUsage('openai', 1_000_000_000, 0);
    const status = router.checkMonthlyLimit();
    assert.deepEqual(Object.keys(status).sort(), ['authority', 'behavior', 'exceeded', 'scope', 'source', 'warning']);
    assert.equal(status.authority, 'NON_AUTHORITATIVE');
    assert.equal(status.scope, 'LOCAL_PROCESS');
    assert.equal(status.source, 'LOCAL_DEFAULT');
    assert.equal(status.behavior, 'WARNING_ONLY');
    assert.equal(status.exceeded, true);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0], status.warning);
    assert.match(warnings[0], /NON_AUTHORITATIVE.*local/i);
    assert.doesNotMatch(JSON.stringify(status), /percentage|budget|validated|KPI|%|\$/i);
    assert.doesNotMatch(source('src/core/llm-router.ts'), /percentage|budgetUsed|budgetLimit|forecast|\.toFixed\(0\).*limite/);
});

test('LX05: unused per-operation defaults disappear while provider/model/estimate and context warning remain', t => {
    const original = structuredClone(PROVIDERS);
    t.after(() => { for (const name of Object.keys(PROVIDERS)) Object.assign(PROVIDERS[name], original[name]); });
    for (const provider of Object.values(PROVIDERS)) provider.apiKey = '';
    PROVIDERS.openai.apiKey = 'local-fixture-no-network';
    PROVIDERS.openai.pricing = { inputPer1M: 1000, outputPer1M: 1000 };
    t.mock.method(console, 'warn', () => {});
    const router = new LLMRouter();
    for (const task of ['scan', 'patch', 'embeddings', 'explain'] as const) {
        const decision = router.route(task);
        assert.equal(decision.provider, 'openai');
        assert.equal(decision.model, PROVIDERS.openai.models[task]);
        assert.ok(decision.estimatedCost > 0.05, 'estimate exceeds every removed operation default');
        assert.equal(decision.warning, undefined);
        assert.match(router.route(task, 999999).warning!, /Contexto.*limite do provider/);
    }
});
