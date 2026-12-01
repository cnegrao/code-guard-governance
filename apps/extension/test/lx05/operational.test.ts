import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PROVIDERS } from '../../src/core/llm-config';
import { LLMRouter } from '../../src/core/llm-router';

function localRouter(t: TestContext) {
    const original = structuredClone(PROVIDERS);
    t.after(() => { for (const name of Object.keys(PROVIDERS)) Object.assign(PROVIDERS[name], original[name]); });
    for (const provider of Object.values(PROVIDERS)) provider.apiKey = '';
    PROVIDERS.openai.apiKey = 'local-fixture-no-network';
    PROVIDERS.openai.pricing = { inputPer1M: 1, outputPer1M: 1 };
    const warnings: string[] = [];
    t.mock.method(console, 'warn', (message: string) => { warnings.push(message); });
    t.mock.method(globalThis, 'fetch', async () => { throw Error('NETWORK_PROHIBITED'); });
    return { router: new LLMRouter(), warnings };
}

// Characterization: these assertions pass before and after C3. No provider or DB access.
test('monthly warning and exceeded thresholds remain 800 and 1000 local estimate units', t => {
    const { router, warnings } = localRouter(t);
    assert.equal(router.checkMonthlyLimit().warning, undefined);
    router.trackUsage('openai', 799_000_000, 0);
    assert.equal(warnings.length, 0);
    assert.equal(router.checkMonthlyLimit().exceeded, false);
    router.trackUsage('openai', 1_000_000, 0);
    assert.equal(warnings.length, 1);
    assert.equal(router.checkMonthlyLimit().exceeded, false);
    router.trackUsage('openai', 200_000_000, 0);
    assert.equal(warnings.length, 2);
    assert.equal(router.checkMonthlyLimit().exceeded, true);
});

test('completion, fallback and embedding still execute after monthly threshold; warnings never blocked calls', async t => {
    const { router, warnings } = localRouter(t);
    router.trackUsage('openai', 1_001_000_000, 0);
    PROVIDERS.minimax.apiKey = 'local-fallback-no-network';
    let calls = 0;
    t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
        calls++;
        if (calls === 1) return new Response('{}', { status: 503 });
        if (String(url).endsWith('/embeddings')) return Response.json({ data: [{ embedding: [0.1, 0.2] }], usage: { total_tokens: 5 } });
        return Response.json({ choices: [{ message: { content: 'local-completion' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } });
    });
    assert.equal((await router.complete('patch', { messages: [{ role: 'user', content: 'local' }] })).content, 'local-completion');
    assert.deepEqual((await router.embed('local')).embeddings, [[0.1, 0.2]]);
    assert.equal(calls, 3);
    assert.ok(warnings.length >= 3);
    assert.equal(router.checkMonthlyLimit().exceeded, true);
});
