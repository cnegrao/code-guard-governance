/** R-IDENTITY/R-LOOKUP component. One RPC, one statement, all internal pages.
 * No composition with S3A or other acquisitions is attested here.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CANONICAL_OBJECT_KIND, type CanonicalObjectKind } from '../../canonical-contracts/src/contracts.ts';
import { validateHubAccessDenied, type HubAccessDenied } from './index.ts';
import { array, digest, enumeration, integer, literal, nullable, object, requireContract, text, timestamp, version, type Parsed } from './schema.ts';
import { normalizeTenantPrincipal, tenantSessionBinding, type TenantInventoryPrincipal, type TenantInventoryRequest } from './tenant-inventory.ts';

export const TENANT_IDENTITY_RPC = 'hub_read_tenant_identity_lookup_v1';
export const TENANT_IDENTITY_READ_BINDINGS = Object.freeze(['R-SESSION', 'R-IDENTITY', 'R-LOOKUP', 'R-RECONCILIATION', 'R-ATOMIC'] as const);
export interface TenantIdentityRequest extends TenantInventoryRequest {
  /** null enumerates the organisation. Lookup is exact org + kind + canonical ID. */
  readonly lookup: { readonly kind: CanonicalObjectKind; readonly canonical_object_id: string } | null;
}
export interface TenantIdentityTransport {
  rpc(name: typeof TENANT_IDENTITY_RPC, args: Readonly<Record<string, string | number | null>>): Promise<{ data: unknown; error: unknown }>;
}
const ref = object({ id: text, version, digest });
const identity = object({ organisation_id: text, kind: enumeration(Object.values(CANONICAL_OBJECT_KIND)), canonical_object_id: text });
const subject = object({ tag: literal('CANONICAL_OBJECT'), identity, state_ref: ref, creating_decision_ref: ref });
const mapping = object({ mapping_id: text, mapping_ref: ref, mapping_decision_ref: ref, source_connection_id: text, source_external_type: text, source_external_id: text,
  normalized_object_identity: text, candidate_id: text, parent_canonical_object_id: nullable(text), materialization_operation_id: text,
  outbox_event_id: text, recorded_at_basis: literal('MATERIALIZATION_OPERATION_AND_EXACT_OUTBOX_EVENT') });
const member = object({ key: text, subject, effective_from: timestamp, recorded_at: timestamp, mapping: nullable(mapping) });
export type TenantIdentityMember = Parsed<typeof member>;
const hashed = object({ payload: text, digest });
const proofText = (v: unknown): string => { requireContract(typeof v === 'string' && v.length < 65536); return v; };
const wire = object({ type: literal('HUB_TENANT_IDENTITY_WIRE_V1'), proof: object({ payload: proofText, digest }),
  pages: array(object({ page: integer, members: array(hashed, 1) })), complete: literal(true), snapshot_state: literal('ATOMIC') });
const proofSchema = object({ organisation_id: text, acquisition_id: text, effective_at: timestamp, recorded_cutoff: timestamp,
  database_snapshot: text, lookup_kind: nullable(enumeration(Object.values(CANONICAL_OBJECT_KIND))), lookup_canonical_object_id: nullable(text),
  resolver_version: enumeration(['TA003_S3B_V1', 'TA003_S3B_V2']), resolver_digest: digest, page_size: integer, membership_digest: digest, session_binding: digest });
const unknown = () => Object.freeze({ type: 'HUB_TENANT_IDENTITY_UNKNOWN_V1' as const,
  snapshot: Object.freeze({ state: 'UNKNOWN' as const, reason_codes: Object.freeze(['IDENTITY_ACQUISITION_UNPROVEN']) }) });
const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const utc = (s: string) => { timestamp(s); requireContract(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(s)); return s; };

/** Digests bind exact bytes; the injected transport must invoke the named DB RPC.
 * Completeness means membership visible in database_snapshot. The versioned DB
 * resolver rejects cutoffs newer than its server safety margin (100 ms).
 * Old uncommitted transactions may commit later with backdated times; this is
 * never an assertion of completeness over those future commits.
 */
export async function readTenantIdentity(transport: TenantIdentityTransport, principal: TenantInventoryPrincipal, request: TenantIdentityRequest) {
  try {
    principal = normalizeTenantPrincipal(principal);
    utc(request.effective_at); utc(request.recorded_cutoff);
    requireContract(Number.isSafeInteger(request.page_size) && request.page_size >= 1 && request.page_size <= 1000);
    if (request.lookup !== null) { enumeration(Object.values(CANONICAL_OBJECT_KIND))(request.lookup.kind); text(request.lookup.canonical_object_id); }
    const acquisitionId = randomUUID();
    const result = await transport.rpc(TENANT_IDENTITY_RPC, {
      p_verified_organisation_id: principal.organisationId, p_verified_actor_user_id: principal.actorUserId,
      p_verified_session_iat: principal.issuedAtSeconds, p_verified_session_exp: principal.expiresAtSeconds,
      p_verified_credential_epoch: principal.credentialEpoch, p_effective_at: request.effective_at, p_recorded_cutoff: request.recorded_cutoff,
      p_page_size: request.page_size, p_acquisition_id: acquisitionId,
      p_lookup_kind: request.lookup?.kind ?? null, p_lookup_canonical_object_id: request.lookup?.canonical_object_id ?? null,
    });
    if (result.error) return unknown();
    if (result.data && typeof result.data === 'object' && 'type' in result.data && result.data.type === 'HUB_ACCESS_DENIED_V1')
      return validateHubAccessDenied(result.data);
    const value = wire(result.data);
    requireContract(hash(value.proof.payload) === value.proof.digest);
    const proof = proofSchema(JSON.parse(value.proof.payload));
    requireContract(proof.organisation_id === principal.organisationId && proof.acquisition_id === acquisitionId
      && proof.effective_at === request.effective_at && proof.recorded_cutoff === request.recorded_cutoff && proof.page_size === request.page_size
      && proof.lookup_kind === (request.lookup?.kind ?? null) && proof.lookup_canonical_object_id === (request.lookup?.canonical_object_id ?? null)
      && proof.session_binding === tenantSessionBinding(principal) && /^\d+:\d+:(?:\d+(?:,\d+)*)?$/.test(proof.database_snapshot));
    const members: TenantIdentityMember[] = [], digests: string[] = [];
    let previous: string | null = null;
    for (const [i, page] of value.pages.entries()) {
      requireContract(page.page === i && page.members.length <= request.page_size);
      if (i < value.pages.length - 1) requireContract(page.members.length === request.page_size);
      for (const row of page.members) {
        requireContract(hash(row.payload) === row.digest);
        const m = member(JSON.parse(row.payload)), s = m.subject;
        const key = m.mapping ? `M:${m.mapping.mapping_id}` : `C:${s.identity.canonical_object_id}`;
        requireContract(m.key === key && (previous === null || Buffer.compare(Buffer.from(previous), Buffer.from(key)) < 0)
          && s.identity.organisation_id === principal.organisationId && s.state_ref.id === s.identity.canonical_object_id && s.state_ref.version === '0'
          && utc(m.effective_from) <= request.effective_at && utc(m.recorded_at) <= request.recorded_cutoff);
        if (request.lookup) requireContract(s.identity.kind === request.lookup.kind && s.identity.canonical_object_id === request.lookup.canonical_object_id);
        previous = key; members.push(m); digests.push(row.digest);
      }
    }
    requireContract(hash(digests.join('')) === proof.membership_digest);
    const canonical = members.filter(m => m.mapping === null);
    const byId = new Map(canonical.map(m => [m.subject.identity.canonical_object_id, m.subject.identity.kind]));
    for (const m of members) if (m.mapping) {
      const canonicalMember = canonical.find(o => o.subject.identity.canonical_object_id === m.subject.identity.canonical_object_id);
      requireContract(byId.get(m.subject.identity.canonical_object_id) === m.subject.identity.kind
        && JSON.stringify(canonicalMember?.subject) === JSON.stringify(m.subject)
        && m.mapping.mapping_ref.id === m.mapping.mapping_id && m.mapping.mapping_ref.version === '0');
    }
    if (request.lookup) requireContract(canonical.length <= 1);
    return Object.freeze({ type: 'HUB_TENANT_IDENTITY_V1' as const, organisation_id: proof.organisation_id,
      effective_at: proof.effective_at, recorded_cutoff: proof.recorded_cutoff,
      inventory_complete: true as const, inventory_complete_for_database_snapshot: proof.database_snapshot,
      lookup_state: request.lookup === null ? 'NOT_REQUESTED' as const : canonical.length ? 'FOUND' as const : 'ABSENT' as const,
      snapshot: Object.freeze({ state: 'ATOMIC' as const, database_snapshot: proof.database_snapshot,
        attestation_ref: Object.freeze({ id: acquisitionId, version: '1', digest: value.proof.digest }),
        completeness_proof_ref: Object.freeze({ id: acquisitionId, version: '1', digest: proof.membership_digest }),
        resolver_ref: Object.freeze({ id: TENANT_IDENTITY_RPC, version: proof.resolver_version, digest: proof.resolver_digest }) }),
      acquisition: Object.freeze({ state: 'PARTIAL_ACQUISITION' as const, reason_codes: Object.freeze(['IDENTITY_COMPONENT_ONLY_NOT_FULL_SCOPE_MANIFEST']) }),
      evaluation: Object.freeze({ state: 'UNKNOWN' as const, reason_codes: Object.freeze(['IDENTITY_COMPONENT_ONLY_NOT_ASSURANCE']) }),
      exposure: Object.freeze({ level: 'INTERNAL_REVIEW' as const, state: 'HOLD' as const, reason_codes: Object.freeze(['S3_AND_ADVERSARIAL_REVIEW_PENDING']) }),
      members: Object.freeze(members), subjects: Object.freeze(canonical.map(m => m.subject)),
      mappings: Object.freeze(members.filter(m => m.mapping !== null)) });
  } catch { return unknown(); }
}
export type TenantIdentityResult = Awaited<ReturnType<typeof readTenantIdentity>> | HubAccessDenied;
