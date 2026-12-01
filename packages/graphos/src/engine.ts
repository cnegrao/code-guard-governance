import type { GraphEntity, Relationship, RelKind, FullGraph } from './types';

export class GraphEngine {
  private g: FullGraph = { entities: new Map(), relationships: [] };

  get graph() { return this.g; }
  get entities() { return this.g.entities; }
  get relationships() { return this.g.relationships; }
  get size() { return this.g.entities.size; }

  load(entities: GraphEntity[], relationships: Relationship[]) {
    for (const e of entities) this.g.entities.set(e.id, e);
    this.g.relationships.push(...relationships);
  }

  addEntity(e: GraphEntity) { this.g.entities.set(e.id, e); }
  addRelationship(r: Relationship) { this.g.relationships.push(r); }

  getEntity(id: string) { return this.g.entities.get(id); }

  getEntitiesByKind(kind: string): GraphEntity[] {
    return Array.from(this.g.entities.values()).filter(e => e.kind === kind);
  }

  getRelationships(kind?: RelKind): Relationship[] {
    return kind ? this.g.relationships.filter(r => r.kind === kind) : this.g.relationships;
  }

  reconstructDecision(decisionId: string, maxDepth = 5): { entities: GraphEntity[]; rels: Relationship[] } {
    if (!this.getEntity(decisionId)) return { entities: [], rels: [] };
    return this.traverse(
      decisionId,
      [
        'EVIDENCED_BY', 'GENERATED_BY_PROMPT', 'USES_PROMPT', 'USES_MODEL',
        'IMPACTS_RISK', 'REQUIRES_CERT', 'COSTS', 'USES_TOOL',
        'ACCESSES_SYSTEM', 'PROCESSES_DATA', 'OWNED_BY',
      ],
      ['MAKES_DECISION', 'REGULATES'],
      maxDepth,
    );
  }

  traverse(
    sourceId: string,
    forwardKinds: RelKind[] = [],
    reverseKinds: RelKind[] = [],
    maxDepth = 3,
  ): { entities: GraphEntity[]; rels: Relationship[] } {
    const visited = new Set<string>([sourceId]);
    const rels: Relationship[] = [];
    const queue: { id: string; depth: number }[] = [{ id: sourceId, depth: 0 }];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      if (depth >= maxDepth) continue;
      for (const rel of this.g.relationships) {
        if (forwardKinds.includes(rel.kind) && rel.sourceId === id && !visited.has(rel.targetId)) {
          visited.add(rel.targetId);
          rels.push(rel);
          queue.push({ id: rel.targetId, depth: depth + 1 });
        }
        if (reverseKinds.includes(rel.kind) && rel.targetId === id && !visited.has(rel.sourceId)) {
          visited.add(rel.sourceId);
          rels.push(rel);
          queue.push({ id: rel.sourceId, depth: depth + 1 });
        }
      }
    }

    return {
      entities: Array.from(visited).map(id => this.g.entities.get(id)).filter(Boolean) as GraphEntity[],
      rels,
    };
  }

  serialize(): string {
    return JSON.stringify({
      entities: Array.from(this.g.entities.values()),
      relationships: this.g.relationships,
    });
  }

  deserialize(data: string): void {
    try {
      const parsed = JSON.parse(data);
      this.g.entities.clear();
      this.g.relationships = [];
      if (Array.isArray(parsed.entities)) {
        for (const e of parsed.entities) this.addEntity(e);
      }
      if (Array.isArray(parsed.relationships)) {
        for (const r of parsed.relationships) this.addRelationship(r);
      }
    } catch (err) {
      console.error('[GraphEngine] Failed to deserialize data:', err);
    }
  }

  stats(): { nodes: number; edges: number; byKind: Record<string, number>; relsByKind: Record<string, number> } {
    const byKind: Record<string, number> = {};
    for (const e of this.g.entities.values()) {
      byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    }
    const relsByKind: Record<string, number> = {};
    for (const r of this.g.relationships) {
      relsByKind[r.kind] = (relsByKind[r.kind] ?? 0) + 1;
    }
    return {
      nodes: this.g.entities.size,
      edges: this.g.relationships.length,
      byKind,
      relsByKind,
    };
  }

  validate(): { valid: boolean; issues: string[] } {
    const issues: string[] = [];
    
    // Check for orphaned relationships (source or target missing)
    for (const r of this.g.relationships) {
      if (!this.g.entities.has(r.sourceId)) {
        issues.push(`Relationship ${r.id} (${r.kind}) references missing sourceId: ${r.sourceId}`);
      }
      if (!this.g.entities.has(r.targetId)) {
        issues.push(`Relationship ${r.id} (${r.kind}) references missing targetId: ${r.targetId}`);
      }
    }

    // Check for malformed entities
    for (const [id, e] of this.g.entities.entries()) {
      if (!e.kind) issues.push(`Entity ${id} is missing 'kind' property.`);
      if (!e.label) issues.push(`Entity ${id} is missing 'label' property.`);
    }

    return {
      valid: issues.length === 0,
      issues,
    };
  }
}
