import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { GraphEngine } from '../src/index';
import { Scanner } from '../../scanner/src/unified';

test('L04 scanner graph contains exactly the observations acquired from local source', async () => {
  const scanner = new Scanner();
  const result = await scanner.scan({ type: 'local', path: fileURLToPath(new URL('../../scanner/src', import.meta.url)) });
  const entities = [result.agents, result.decisions, result.tools, result.models, result.risks,
    result.evidence, result.regulations, result.dataAssets, result.controls, result.incidents,
    result.owners, result.prompts].flat();
  assert.ok(entities.length > 0, 'real local source must produce observations');
  // GraphEngine is keyed by source ID: repeated observations keep the last value.
  const byId = new Map(entities.map(entity => [entity.id, entity]));
  for (const engine of [scanner.toGraph(result), scanner.toGraph()]) {
    assert.ok(engine instanceof GraphEngine, 'scanner resolves this worktree package root');
    assert.deepEqual(engine.entities, byId);
    assert.deepEqual(engine.relationships, result.relationships);
    assert.equal(engine.getEntitiesByKind('certificate').length, 0);
    const replay = new GraphEngine();
    replay.deserialize(engine.serialize());
    assert.deepEqual(replay.stats(), engine.stats());
    assert.equal(replay.serialize(), engine.serialize());
    assert.deepEqual(replay.validate(), engine.validate());
  }
});

test('L04 empty engine and scanner graph have no seeded entities or relationships', () => {
  for (const engine of [new GraphEngine(), new Scanner().toGraph()]) {
    assert.ok(engine instanceof GraphEngine);
    assert.deepEqual(engine.stats(), { nodes: 0, edges: 0, byKind: {}, relsByKind: {} });
    assert.deepEqual(engine.validate(), { valid: true, issues: [] });
    assert.deepEqual(engine.traverse('missing'), { entities: [], rels: [] });
  }
});
