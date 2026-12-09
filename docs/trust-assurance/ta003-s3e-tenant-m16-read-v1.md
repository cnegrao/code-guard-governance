# TA-003-S3E — TENANT M16 composition

2026-12-09, America/Sao_Paulo. Disposable PG17 local/CI only.

`hub_read_tenant_m16_v1` / `readTenantM16` compose R-M16-PASSPORT and
R-M16-CONFLICT with the exact S3A/B object, mapping and relationship-state keys
in the S3C/D dependency graph. No legacy/name fallback or parent inheritance.
Passport admits AGENT and AGENT_VERSION only; the latter requires its exact
S3B mapping to an admitted AGENT parent. Conflict preserves all five M16 families
and each original typed key, including relationship ID **and state ID** and
the exact control-applicability state used by CONTROL_ASSESSMENT.

Conflict enumerates the observed typed proposal/state key universe, filtered
by the original immutable envelope cutoff and admitted exact subjects. It does
not claim that an absent logical key is absent from an assurance manifest.
The original M16 outcomes RESOLVED / CONFLICT / INSUFFICIENT_EVIDENCE retain
their original meaning, counts, typed content digest and lineage. They are not
assurance verdicts. Returned upstream rows retain the original authority/source,
state, proposal, decision, authorization, policy/version/hash, pinned dependency
and normalized evidence references. No content body is exposed.

## Authorization and snapshot

The unchanged private M16 session helper validates the trusted server principal
before acquisition and before release. Transport service_role is not authority.
READ COMMITTED is required by M16; the graph, M16 queries, closed-key discovery,
pages and proof all execute in **one SELECT**. The two existing VOLATILE M16
RPCs are not nested. Their original SELECT queries are incorporated with the
same exact private STABLE resolvers, arguments and semantics. Original M16 RPC
definitions/configuration/ACL and every relation/default grant remain unchanged.

The S3D graph wire is embedded in the same instruction's S3E wire. Its parser
is reused in memory: the adapter makes exactly one database request, using the
field parser's fresh acquisition nonce, binding, both microsecond coordinates,
ordered page digests and snapshot. The outer proof binds the base proof digest,
M16 ordered membership digest, component statuses and S3E resolver version/hash.
The embedded TA003_S3D_V1 identifies the unchanged graph algorithm; its function
digest pins the actual enclosing S3E routine. It is not a second S3D RPC call.
Partial/corrupt pages, mismatched binding/snapshot, foreign subject, unsupported
row columns or invalid lineage discard the entire result, including support.

Denial is exactly the target-free S2 envelope. Initial eligibility timeout denies;
authorized-source timeout returns UNKNOWN without members. Expiry is checked
before release. The original M16 eligibility lock/authority semantics are preserved. Query/transport/parser failures release no records. No cache or hosted
surface is added. The 100 ms cutoff margin and bounded page size are inherited.

## Component → temporal proof

DEC-TA-003-S3C-PROFILE-TEMPORAL applies to every admission path. A parent timestamp,
MVCC snapshot, digest or alternate proved path never dates an unproved membership.

| Component | Legible proof / gap | Output |
|---|---|---|
| R-M16-PASSPORT | Original M16 exact bitemporal current/valid-state resolvers preserve state validity, revocation, expiry, exact dependency pins and original envelope times. Normalized support-link membership has no own recording coordinate or admitted immutable declared-set proof in this composition. | Upstream result preserved as diagnostic; temporal/admission UNKNOWN, complete=false, including empty. Late support is never promoted to as-of evidence. |
| R-M16-CONFLICT | Original key-specific resolver and proposal submitted_at/terminal decided_at cutoff; original typed digest and closed outcomes preserved. Typed key discovery/support membership do not establish own dual-time proof for every admission path. | UNKNOWN/complete=false for the component and its members; no key-universe or manifest completeness claim. |
| R-M16-POLICY | Existing descriptor RPC has no explicit effective_at/recorded_cutoff and evaluates current condition at clock time. Its mutable descriptor/current-state contract is insufficient. | available=false, UNKNOWN/AS_OF_CONTRACT_UNAVAILABLE; **no descriptor rows and no latest substitution**. |
| IDENTITY / EVIDENCE / RECONCILIATION / PROFILE / RUNS | S3C V2 own immutable times and declared support/merge-set rules retained. Every S3D field admission path without proof still propagates UNKNOWN even with another proved path. | Original independently validated statuses retained; no new permission/receipt read. PROFILE/RUNS remain incomplete, including empty. |
| TECHNICAL / EXECUTION | S3D sources have no own immutable dual-time proof for fields/memberships. | Always UNKNOWN/complete=false. All TECH/EXEC rows are diagnostics of database_snapshot, **never the value as-of**. |

The adapter marks every TECH/EXEC member `diagnostic.basis=DATABASE_SNAPSHOT_ONLY`.
`diagnostic.decided_after_effective_at` uses decided_at when present, and uses
the original diagnostic recorded_at for TECH_STATE/EXEC_STATE when decided_at is
absent. It compares the source instant with full microsecond precision and is
true after effective_at. Other rows without either applicable instant retain null.
These dates stay diagnostic;
effective_from/recorded_at of unproved temporal axes remain null.

The additive S3D replacement walks **forward only from previous_state_id IS NULL
roots**, carrying only object/field/state identities. Counts reached are compared
with total states per (canonical_object_id, field_key). Any unreached state
(self-reference, cycle or orphan) returns v_unknown. Existing unique
(organisation_id, previous_state_id) indexes prevent branching. The recursive
successor lookup uses those indexes and OFFSET 0 to preserve parameterization;
it never carries a path array or rescans a materialized history at every depth.
Each reachable state is emitted once; state/count storage is linear. The
independent adapter cycle guard remains.
No upstream writer, field semantics or historical migration changes.

The SQL preflight pins all ten direct STABLE current/valid-state helpers and
five transitive STABLE dependencies: l14_governance_party_valid_state_v1,
l14_domain_valid_state_v1, l14_policy_version_valid_state_v1,
l14_control_definition_valid_state_v1 and l14_resolve_relationship_state_target_v1.
frame_identity(text[]) must remain IMMUTABLE. Changing any of these to VOLATILE
fails the migration/build; six rollback-only PG counterexamples prove the guard.

## Exact functions and grants

Both use postgres owner, VOLATILE SECURITY DEFINER, search_path=pg_catalog,pg_temp,
UTC, ISO/YMD, lock_timeout=5s. Signatures use the original five principal arguments,
effective_at, recorded_cutoff, page_size and acquisition UUID.

| Function / signature | Change | Exact ACL |
|---|---|---|
| gov_repo.hub_read_tenant_m16_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | New authorized composition | `{postgres=X/postgres,service_role=X/postgres}` |
| gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | Additive replacement for cycle/root detection | `{postgres=X/postgres,service_role=X/postgres}` |

REVOKE ALL FROM PUBLIC,anon,authenticated,service_role, then GRANT EXECUTE only to
service_role, for those two functions. Zero table/helper/default/role grants.
All internal M16 resolvers stay private. No authority, permission, kind, relation,
fact family, policy rule, table or canonical column is added.

The sole new migration is `20261209023402_ta003_s3e_m16_passport_v1.sql`, admitted
only by its exact name/LF SHA-256 after S3D. All historical validators/receipts,
the 109-file checkpoint and V4 fixture remain unchanged. Compatibility callers
select the exact closed successor; arbitrary append and fixture regeneration fail.

Global complete=false, acquisition PARTIAL_ACQUISITION, evaluation UNKNOWN and
exposure HOLD, including an empty tenant. S3G remains responsible for the complete
Hub manifest/composition; independent S3A–E calls cannot establish that proof.
S3 OPEN/NOT_READY, all readiness/M18 HOLDs, A4 BLOCKED and external exposure NO-GO
remain. No hosted/TEST/PRD/deploy/merge; independent adversarial review required.
