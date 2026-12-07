/** Server adapter for the S3A inventory component. No API, cache or evaluation.
 * One RPC acquires ALL pages. Never compose pages from independent RPCs.
 * S2's historical catalog stays frozen: these are additive implementation
 * bindings, not a reclassification of the old privileged/application routes.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CANONICAL_OBJECT_KIND, GOVERNED_RELATIONSHIP_TYPE } from '../../canonical-contracts/src/contracts.ts';
import { validateHubAccessDenied, type HubAccessDenied, type HubProjection, type HubRef, type HubSubject } from './index.ts';
import { array, digest, enumeration, integer, literal, object, requireContract, text, timestamp, union, version, type Parsed } from './schema.ts';

export const TENANT_INVENTORY_RPC = 'hub_read_tenant_subject_inventory_v1';
export const TENANT_INVENTORY_READ_BINDINGS = Object.freeze([
  'R-SESSION', 'R-TENANT-SCOPE', 'R-IDENTITY', 'R-RELATIONSHIP', 'R-RECONCILIATION', 'R-ATOMIC',
] as const);
/** Structural counterpart of the existing five-value GovernanceWritePrincipal.
 * Supplied by verified server ingress only, never parsed from a Hub request.
 * PostgreSQL independently revalidates these values on every acquisition.
 */
export interface TenantInventoryPrincipal {
  readonly organisationId: string;
  readonly actorUserId: string;
  readonly issuedAtSeconds: number;
  readonly expiresAtSeconds: number;
  readonly credentialEpoch: string;
}
export interface TenantInventoryRequest {
  /** Explicit PostgreSQL precision, UTC with six fractional digits. */
  readonly effective_at: string;
  readonly recorded_cutoff: string;
  readonly page_size: number;
}
export interface TenantInventoryTransport {
  rpc(name: typeof TENANT_INVENTORY_RPC, args: Readonly<Record<string, string | number>>): Promise<{ data: unknown; error: unknown }>;
}
const ref = object({ id: text, version, digest });
const endpoint = object({ organisation_id: text, kind: enumeration(Object.values(CANONICAL_OBJECT_KIND)), canonical_object_id: text });
// Same closed S2 HubSubject union, validated at the new acquisition boundary.
const subject = union(
  object({ tag: literal('CANONICAL_OBJECT'), identity: endpoint, state_ref: ref, creating_decision_ref: ref }),
  object({ tag: literal('RELATIONSHIP_STATE'), organisation_id: text, relationship_id: text, relationship_state_id: text,
    relationship_type: enumeration(Object.values(GOVERNED_RELATIONSHIP_TYPE)), source: endpoint, target: endpoint,
    state_ref: ref, creating_decision_ref: ref }),
);
const member = object({ key: text, subject, effective_from: timestamp, recorded_at: timestamp });
export type TenantInventoryMember = Parsed<typeof member>;
const hashed = object({ payload: text, digest });
// Large inventories can exceed S2's generic short-metadata text bound.
const proofPayload = (v: unknown): string => { requireContract(typeof v === 'string' && v.length < 65536); return v; };
const wire = object({ type: literal('HUB_TENANT_INVENTORY_WIRE_V1'), proof: object({ payload: proofPayload, digest }),
  pages: array(object({ page: integer, members: array(hashed, 1) })), complete: literal(true), snapshot_state: literal('ATOMIC') });
const proofSchema = object({ organisation_id: text, acquisition_id: text, effective_at: timestamp, recorded_cutoff: timestamp,
  database_snapshot: text, resolver_version: enumeration(['TA003_S3A_V1', 'TA003_S3A_V2']), resolver_digest: digest, page_size: integer,
  membership_digest: digest, session_binding: digest });
const unknown = () => Object.freeze({ type: 'HUB_TENANT_INVENTORY_UNKNOWN_V1' as const,
  snapshot: Object.freeze({ state: 'UNKNOWN' as const, reason_codes: Object.freeze(['INVENTORY_ACQUISITION_UNPROVEN']) }) });
export type TenantInventoryUnknown = ReturnType<typeof unknown>;
export interface TenantInventoryComplete {
  readonly type: 'HUB_TENANT_INVENTORY_V1';
  readonly organisation_id: string;
  readonly effective_at: string;
  readonly recorded_cutoff: string;
  /** Complete only for this database_snapshot, never all eventual commits at cutoff. */
  readonly inventory_complete: true;
  readonly inventory_complete_for_database_snapshot: string;
  readonly acquisition: HubProjection['acquisition'];
  readonly evaluation: HubProjection['evaluation'];
  readonly exposure: HubProjection['exposure'];
  /** S2 state vocabulary; attests this inventory only, not a Hub composition. */
  readonly snapshot: {
    readonly state: Extract<HubProjection['snapshot']['state'], 'ATOMIC'>;
    readonly attestation_ref: HubRef;
    readonly completeness_proof_ref: HubRef;
    readonly resolver_ref: HubRef;
    readonly database_snapshot: string;
  };
  readonly members: readonly TenantInventoryMember[];
  readonly subjects: readonly HubSubject[];
}
export type TenantInventoryResult = TenantInventoryComplete | TenantInventoryUnknown | HubAccessDenied;
const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const utc = (s: string) => { timestamp(s); requireContract(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(s)); return s; };

/** PostgreSQL ISO/UTC timestamptz::text framing, with microseconds intact.
 * Normalize ingress ISO or PostgreSQL numeric offsets by calendar arithmetic;
 * no Date, floating timestamps or subsecond rounding.
 */
export function tenantSessionBinding(principal: TenantInventoryPrincipal): string {
  principal = normalizeTenantPrincipal(principal);
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d{1,6}))?(Z|([+-])(\d\d)(?::(\d\d))?)$/.exec(principal.credentialEpoch);
  requireContract(m && Number.isSafeInteger(principal.issuedAtSeconds) && Number.isSafeInteger(principal.expiresAtSeconds));
  const offset = m[8] === 'Z' ? 'Z' : `${m[9]}${m[10]}:${m[11] ?? '00'}`;
  timestamp(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${(m[7] ?? '').padEnd(6, '0')}${offset}`);
  let year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  const days = (y: number, mo: number) => [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31,30,31,30,31,31,30,31,30,31][mo-1]!;
  let minutes = Number(m[4])*60 + Number(m[5]) - (m[8] === 'Z' ? 0 : (m[9] === '+' ? 1 : -1)*(Number(m[10])*60 + Number(m[11] ?? 0)));
  if (minutes < 0) {
    minutes += 1440; day--;
    if (day === 0) { if (--month === 0) { month = 12; year--; } day = days(year, month); }
  } else if (minutes >= 1440) {
    minutes -= 1440; day++;
    if (day > days(year, month)) { day = 1; if (++month === 13) { month = 1; year++; } }
  }
  requireContract(year > 0 && year <= 9999);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fraction = (m[7] ?? '').replace(/0+$/, '');
  const epoch = `${String(year).padStart(4,'0')}-${pad(month)}-${pad(day)} ${pad(Math.floor(minutes/60))}:${pad(minutes%60)}:${m[6]}${fraction ? `.${fraction}` : ''}+00`;
  return hash([principal.organisationId, principal.actorUserId, String(principal.issuedAtSeconds),
    String(principal.expiresAtSeconds), epoch].map(s => `${Buffer.byteLength(s, 'utf8')}:${s}`).join(''));
}

/** Every failure discards the whole population, including already read pages.
 * Fresh acquisition nonce prevents accepting a cached/replayed wire result.
 * Digests detect truncation/mixing; they do NOT authenticate an arbitrary
 * transport. The injected transport must call the named DB RPC as service_role.
 */
export function normalizeTenantPrincipal(principal: TenantInventoryPrincipal): TenantInventoryPrincipal {
  const uuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : s;
  return Object.freeze({ ...principal, organisationId: uuid(principal.organisationId), actorUserId: uuid(principal.actorUserId) });
}

export async function readTenantSubjectInventory(transport: TenantInventoryTransport,
  principal: TenantInventoryPrincipal, request: TenantInventoryRequest): Promise<TenantInventoryResult> {
  try {
    principal = normalizeTenantPrincipal(principal);
    utc(request.effective_at); utc(request.recorded_cutoff);
    requireContract(Number.isSafeInteger(request.page_size) && request.page_size >= 1 && request.page_size <= 1000);
    const acquisitionId = randomUUID();
    const result = await transport.rpc(TENANT_INVENTORY_RPC, {
      p_verified_organisation_id: principal.organisationId, p_verified_actor_user_id: principal.actorUserId,
      p_verified_session_iat: principal.issuedAtSeconds, p_verified_session_exp: principal.expiresAtSeconds,
      p_verified_credential_epoch: principal.credentialEpoch,
      p_effective_at: request.effective_at, p_recorded_cutoff: request.recorded_cutoff,
      p_page_size: request.page_size, p_acquisition_id: acquisitionId,
    });
    if (result.error) return unknown();
    if (result.data && typeof result.data === 'object' && 'type' in result.data && result.data.type === 'HUB_ACCESS_DENIED_V1')
      return validateHubAccessDenied(result.data);
    const value = wire(result.data);
    requireContract(hash(value.proof.payload) === value.proof.digest);
    const proof = proofSchema(JSON.parse(value.proof.payload));
    requireContract(proof.organisation_id === principal.organisationId && proof.acquisition_id === acquisitionId
      && proof.effective_at === request.effective_at && proof.recorded_cutoff === request.recorded_cutoff
      && proof.page_size === request.page_size && proof.session_binding === tenantSessionBinding(principal));
    requireContract(/^\d+:\d+:(?:\d+(?:,\d+)*)?$/.test(proof.database_snapshot));
    const members: TenantInventoryMember[] = [], digests: string[] = [];
    let previous: string | null = null;
    for (const [i, page] of value.pages.entries()) {
      requireContract(page.page === i && page.members.length <= request.page_size);
      if (i < value.pages.length - 1) requireContract(page.members.length === request.page_size);
      for (const row of page.members) {
        requireContract(hash(row.payload) === row.digest);
        const entry = member(JSON.parse(row.payload)), s = entry.subject;
        const key = s.tag === 'CANONICAL_OBJECT' ? `C:${s.identity.canonical_object_id}` : `R:${s.relationship_id}`;
        requireContract(entry.key === key && (previous === null || Buffer.compare(Buffer.from(previous), Buffer.from(key)) < 0));
        requireContract(s.state_ref.version === '0'); // persisted creation revision; no invented latest selection
        if (s.tag === 'CANONICAL_OBJECT') requireContract(s.identity.organisation_id === principal.organisationId && s.state_ref.id === s.identity.canonical_object_id);
        else requireContract(s.organisation_id === principal.organisationId && s.source.organisation_id === principal.organisationId
          && s.target.organisation_id === principal.organisationId && s.state_ref.id === s.relationship_state_id);
        requireContract(utc(entry.effective_from) <= request.effective_at && utc(entry.recorded_at) <= request.recorded_cutoff);
        previous = key; members.push(entry); digests.push(row.digest);
      }
    }
    requireContract(hash(digests.join('')) === proof.membership_digest);
    const knownObjects = new Map(members.filter(m => m.subject.tag === 'CANONICAL_OBJECT').map(m => {
      const s = m.subject as Extract<HubSubject, { tag: 'CANONICAL_OBJECT' }>;
      return [s.identity.canonical_object_id, s.identity.kind];
    }));
    for (const { subject: s } of members) if (s.tag === 'RELATIONSHIP_STATE') {
      requireContract(knownObjects.get(s.source.canonical_object_id) === s.source.kind
        && knownObjects.get(s.target.canonical_object_id) === s.target.kind);
    }
    return Object.freeze({ type: 'HUB_TENANT_INVENTORY_V1', organisation_id: proof.organisation_id,
      effective_at: proof.effective_at, recorded_cutoff: proof.recorded_cutoff,
      inventory_complete: true, inventory_complete_for_database_snapshot: proof.database_snapshot,
      acquisition: Object.freeze({ state: 'PARTIAL_ACQUISITION', reason_codes: Object.freeze(['IDENTITY_INVENTORY_ONLY_NOT_FULL_SCOPE_MANIFEST']) }),
      evaluation: Object.freeze({ state: 'UNKNOWN', reason_codes: Object.freeze(['IDENTITY_INVENTORY_ONLY_NOT_ASSURANCE']) }),
      exposure: Object.freeze({ level: 'INTERNAL_REVIEW', state: 'HOLD', reason_codes: Object.freeze(['S3_AND_ADVERSARIAL_REVIEW_PENDING']) }),
      snapshot: Object.freeze({ state: 'ATOMIC', database_snapshot: proof.database_snapshot,
        attestation_ref: Object.freeze({ id: acquisitionId, version: '1', digest: value.proof.digest }),
        completeness_proof_ref: Object.freeze({ id: acquisitionId, version: '1', digest: proof.membership_digest }),
        resolver_ref: Object.freeze({ id: TENANT_INVENTORY_RPC, version: proof.resolver_version, digest: proof.resolver_digest }) }),
      members: Object.freeze(members), subjects: Object.freeze(members.map(m => m.subject)) });
  } catch { return unknown(); }
}
