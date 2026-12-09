import { requireContract } from './schema.ts';
import type { TenantFieldsMember } from './tenant-fields.ts';

/** Independently verify typed source/field/CAS lineage. No policy is re-evaluated. */
export function validateFieldLineage(members: readonly TenantFieldsMember[]) {
  const index = new Map(members.map(m => [m.key, m]));
  const frame = (xs: readonly string[]) => xs.map(x => `${Buffer.byteLength(x, 'utf8')}:${x}`).join('');
  const get = (tag: string, id: string | null | undefined) => {
    const row = id ? index.get(`${tag}:${id}`) : undefined;
    requireContract(row !== undefined); return row!;
  };
  const maps = members.filter(m => m.record_type === 'MAPPING');
  const fields = ['structuralKind','technicalName','qualifiedTechnicalLocator','technicalDescription','dataType.nativeType'];
  const execution = ['CAPABILITY','PRINCIPAL','DECLARED_CONNECTIVITY','REQUESTED_SCOPE'];
  const outcomes = ['ACCEPT_PROPOSED','KEEP_CURRENT','DEFER','REJECT_PROPOSED'];
  for (const m of members) {
    const d = m.metadata, tag = m.record_type;
    if (!tag.startsWith('TECH_') && !tag.startsWith('EXEC_')) continue;
    requireContract(m.temporal.state === 'UNKNOWN' && m.effective_from === null && m.recorded_at === null);
    if (tag.includes('POLICY')) {
      requireContract(d.policy_id !== null && d.version !== null);
      requireContract(m.record_id === (tag.endsWith('_HEAD') ? d.policy_id : frame([d.policy_id!,d.version!])));
      if (!tag.endsWith('_HEAD')) {
        requireContract(m.record_version === d.version && ['AUTHORITATIVE','CONTRIBUTING','NON_AUTHORITATIVE'].includes(d.disposition!));
      }
    }
    if (d.field_key) {
      if (tag.startsWith('TECH_')) {
        requireContract(fields.includes(d.field_key));
        if (d.object_kind) requireContract(d.object_kind === 'DATA_ASSET'
          ? d.field_key !== 'dataType.nativeType' : d.object_kind === 'DATA_ELEMENT' && ['technicalName','dataType.nativeType'].includes(d.field_key));
      } else requireContract(execution.includes(d.field_key));
    }
    if (tag === 'TECH_PROPOSAL') {
      const c = get('CANDIDATE',d.candidate_id).metadata;
      requireContract(c.candidate_kind === d.object_kind && c.source_connection_id === d.connection_id
        && c.source_external_type === d.external_type && c.source_external_id === d.external_id
        && ['DECLARED','IMPORTED'].includes(d.trust_state!));
      const cols = ['structural_kind','technical_name','qualified_technical_locator','technical_description','native_type'];
      requireContract(cols.filter(k => d[k] !== null).length === 1);
      const leaf = cols[fields.indexOf(d.field_key!)]!;
      requireContract(d[leaf] !== null && d[leaf]!.length > 0 && d[leaf]!.length <= 2048);
    }
    if (tag === 'TECH_OBSERVATION') {
      const p = get('TECH_PROPOSAL',d.proposal_id).metadata, c = get('CANDIDATE',d.candidate_id).metadata;
      requireContract(c.candidate_kind === p.object_kind && c.source_connection_id === p.connection_id
        && c.source_external_type === p.external_type && c.source_external_id === p.external_id);
    }
    if (tag === 'TECH_DECISION' || tag === 'EXEC_DECISION') {
      const technical = tag === 'TECH_DECISION', prefix = technical ? 'TECH' : 'EXEC';
      const obj = get('OBJECT',d.canonical_object_id);
      requireContract(obj.metadata.kind === d.object_kind && (technical ? ['DATA_ASSET','DATA_ELEMENT'].includes(d.object_kind!) : d.object_kind === 'AGENT_VERSION'));
      requireContract(outcomes.includes(d.outcome!) && (d.policy_id === null) === (d.policy_version === null));
      const source = technical ? get('TECH_PROPOSAL',d.proposal_id) : get('EXEC_SNAPSHOT',d.snapshot_id);
      const s = source.metadata;
      const exact = maps.filter(map => {
        const p = map.metadata;
        return p.canonical_object_id === d.canonical_object_id && p.canonical_object_kind === d.object_kind
          && p.candidate_id === s.candidate_id && p.source_connection_id === s.connection_id
          && p.source_external_type === s.external_type && p.source_external_id === s.external_id
          && p.normalized_object_identity === (technical ? s.normalized_object_identity : s.candidate_id);
      });
      requireContract(exact.length === 1);
      if (technical) {
        requireContract(s.field_key === d.field_key && s.object_kind === d.object_kind);
        const observation = get('TECH_OBSERVATION',d.expected_source_observation_id);
        requireContract(observation.metadata.proposal_id === d.proposal_id && observation.metadata.snapshot_id === d.expected_source_snapshot_id);
        requireContract(['HUMAN','DETERMINISTIC_RULE'].includes(d.actor_kind!));
      }
      if (d.policy_id) {
        const p = get(`${prefix}_POLICY`,frame([d.policy_id,d.policy_version!])).metadata;
        requireContract(p.field_key === d.field_key && p.source_system_id === s.source_system_id
          && (p.connection_id === null || p.connection_id === s.connection_id)
          && (technical ? p.object_kind === d.object_kind : p.provider_code === s.provider_code));
      }
    }
    if (tag === 'TECH_STATE' || tag === 'EXEC_STATE') {
      const prefix = tag === 'TECH_STATE' ? 'TECH' : 'EXEC', decision = get(`${prefix}_DECISION`,d.decision_id).metadata;
      requireContract(decision.canonical_object_id === d.canonical_object_id && decision.field_key === d.field_key
        && decision.outcome === 'ACCEPT_PROPOSED' && decision.expected_current_state_id === d.previous_state_id
        && decision.decided_at === d.recorded_at && (prefix === 'TECH' ? decision.proposal_id === d.proposal_id && decision.object_kind === d.object_kind : decision.snapshot_id === d.snapshot_id));
      const seen = new Set([m.record_id]); let prior = d.previous_state_id;
      while (prior) {
        requireContract(!seen.has(prior)); seen.add(prior);
        const p = get(tag,prior).metadata;
        requireContract(p.canonical_object_id === d.canonical_object_id && p.field_key === d.field_key);
        prior = p.previous_state_id;
      }
    }
    if (tag === 'TECH_REVIEW_OBSERVATION') {
      requireContract(m.record_id === frame([d.decision_id!,d.observation_id!]));
      requireContract(get('TECH_DECISION',d.decision_id).metadata.proposal_id === get('TECH_OBSERVATION',d.observation_id).metadata.proposal_id);
    }
    if (tag === 'TECH_OBSERVATION_ASSERTION' || tag === 'TECH_OBSERVATION_EVIDENCE') {
      requireContract(m.record_id === frame([d.observation_id!, (tag.endsWith('ASSERTION') ? d.assertion_id : d.evidence_id)!]));
    }
    if (tag === 'EXEC_SNAPSHOT') {
      requireContract(d.authorization_state === 'UNKNOWN');
      const exact = maps.filter(m => m.metadata.canonical_object_kind === 'AGENT_VERSION' && m.metadata.candidate_id === d.candidate_id
        && m.metadata.normalized_object_identity === d.candidate_id && m.metadata.source_connection_id === d.connection_id
        && m.metadata.source_external_type === d.external_type && m.metadata.source_external_id === d.external_id);
      requireContract(exact.length === 1);
      const facts = members.filter(f => f.record_type === 'EXEC_FACT' && f.metadata.snapshot_id === m.record_id)
        .map(f => Number(f.metadata.ordinal)).sort((a,b) => a-b);
      requireContract(facts.every((value,i) => value === i));
    }
    if (tag === 'EXEC_FACT') {
      requireContract(d.ordinal !== null && /^(0|[1-9]\d*)$/.test(d.ordinal!) && m.record_id === frame([d.snapshot_id!,d.ordinal!]));
      const s = get('EXEC_SNAPSHOT',d.snapshot_id).metadata, a = get('ASSERTION',d.assertion_id).metadata, e = get('EVIDENCE',d.evidence_id).metadata;
      requireContract(a.trust_state === 'DECLARED' && a.method_code === 'DIRECT_AGENT_EXECUTION_V1' && e.handling === 'HASH_ONLY'
        && a.snapshot_id === s.source_snapshot_id && a.source_connection_id === s.connection_id
        && a.source_external_type === s.external_type && a.source_external_id === s.external_id);
      if (d.tool_candidate_id) requireContract(get('CANDIDATE',d.tool_candidate_id).metadata.candidate_kind === 'TOOL');
    }
  }
}
