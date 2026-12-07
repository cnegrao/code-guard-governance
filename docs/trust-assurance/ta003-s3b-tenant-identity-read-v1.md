# TA-003-S3B — tenant identity component contract

Date: 2026-12-04 (America/Sao_Paulo). Local/CI PG17 implementation only.
The historical [Hub contract](v1-hub-read-contract.md) and S2 vocabulary stay frozen.

`readTenantIdentity` invokes only `hub_read_tenant_identity_lookup_v1` through
a trusted server transport. Verified ingress supplies organisation/actor/iat/exp/
credential epoch separately from request coordinates. The unchanged private M16
session basis revalidates the principal before and after acquisition in READ COMMITTED.
service_role is transport, never authority.

Requests require explicit effective_at/recorded_cutoff (UTC, six fractional digits),
page_size 1–1000 and lookup. Null lookup enumerates canonical objects and normalized
mappings in the principal organisation. Exact lookup contains one frozen canonical
kind and canonical_object_id. Comparisons are binary; organisation comes only from
the principal. There is no name/case/legacy agents/ai_systems/coarse-mapping/latest fallback.
Authorized lookup returns FOUND/ABSENT within that organisation, both coordinates
and database snapshot. A valid foreign ID and a nonexistent ID both yield ABSENT.
Denied responses never contain lookup_state, organisation, identity, existence or counts.

R-IDENTITY returns persisted connection/type/external-ID/kind/normalized-identity
source tuples with exact canonical target, candidate, parent ID where applicable,
mapping ref/digest, mapping decision ref, materialization operation and outbox event.
Mapping decisions remain separate from the object's original creating decision,
including MATCH_EXISTING. Mapping is provenance, not new authority.

The normalized store has no recorded_at column. The read requires the existing
APPLIED operation and immutable GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED event
naming **that exact mapping ID**, operation, canonical object and reconciliation
decision in the same organisation. It verifies event payload hash, candidate
source tuple, decision outcome/typed target, operation outcome/applied_at and typed
parent. Missing/conflicting/incoherent provenance invalidates the whole acquisition.
There is no backfill or inference from a name or a decision timestamp alone.

Mapping effective_from is the maximum of persisted mapping valid_from, mapping
decision decided_at and object-creation decided_at. Recorded_at is the maximum of
operation/event created_at, mapping-decision recorded_at and object/creating-decision
recorded times. The explicit basis is MATERIALIZATION_OPERATION_AND_EXACT_OUTBOX_EVENT.
Future records are excluded using those coordinates. Unsupported revisions or
unresolved parents invalidate the acquisition. M16/M17 semantics are unchanged.

All object/mapping/candidate/decision/operation/event/parent reads, ordering, internal
pages, membership digest and proof are produced by **one plain SELECT** with
materialized CTEs, without table-reading resolvers inside it. Its pg_current_snapshot()
attests database_snapshot, not a token for another RPC. Independent S3A/S3B calls
cannot be composed into a shared atomic result; cross-component composition is S3G.

**A:** inventory_complete=true means complete only for the database_snapshot named
by inventory_complete_for_database_snapshot and snapshot.database_snapshot, which
are identical by construction. This explicit type/field contract also applies to
the S3A adapter. It never covers later commits with backdated coordinates. Both SQL
RPCs return UNKNOWN for recorded_cutoff newer than clock_timestamp() minus 100 ms.
That positive margin is versioned server configuration in the resolver, never a
caller-controlled setting; changing it requires another reviewed additive migration.
It does not attest future commits of an older uncommitted writer.

**B:** both adapters recompute byte-length framing and SHA-256 of organisation/
actor/iat/exp/credential_epoch and require equality with session_binding. Epoch
offsets are normalized to PostgreSQL ISO UTC text by calendar arithmetic, preserving
microseconds without Date or fractional rounding. SQL fixes UTC and ISO/YMD.
The adapters also validate fresh nonce, organisation, times, lookup coordinates,
page size, snapshot format, proof/membership digests, canonical/mapping pins, ordering
and complete paging. Rehashed tampering with a different binding is rejected.
Digests do not authenticate arbitrary transports; the injected transport must call
the named database function with the verified server principal.

Every source/transport/parse/digest/page failure, truncation or exceeded field bound
discards all members and returns UNKNOWN. Pages are blocks inside one JSON response;
there is no cross-request continuation or unlimited estate-capacity claim. Empty
complete inventory keeps evaluation UNKNOWN, global acquisition PARTIAL_ACQUISITION
and exposure HOLD.

**C:** both Hub RPCs catch GV001–GV005/55P03 during session validation, and their
outer handlers catch GV005/55P03 during acquisition, returning only:
`{"type":"HUB_ACCESS_DENIED_V1","mode":"TENANT_ASSURANCE","state":"ACCESS_DENIED"}`.
Other unexpected failures become UNKNOWN in the adapters. Historical M16 RPCs
retain their raw GV005/55P03 behavior as an explicit debt, unchanged here.

| Function | Delta | Exact ACL |
|---|---|---|
| `gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)` | S3A replacement only through the new migration, A/C fixes | `{postgres=X/postgres,service_role=X/postgres}` |
| `gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text)` | New S3B sibling | `{postgres=X/postgres,service_role=X/postgres}` |

Both are postgres-owned VOLATILE SECURITY DEFINER, search_path=pg_catalog,pg_temp,
UTC, ISO/YMD and lock_timeout=5s. ALL is revoked from PUBLIC/anon/authenticated/
service_role, then EXECUTE granted only to service_role. No new table, role, policy,
permission, kind, relationship, family, default privilege or internal-helper grant.
No TEST/PRD/hosted/deployment, S5/UI/API/exposure/M18 gate release. Independent
adversarial PASS/FAIL remains required before merge under DEC-ADV-REVIEW.
