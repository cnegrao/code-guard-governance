# TA-003-S3C — tenant evidence/profile/reconciliation component

Date: 2026-12-07 (America/Sao_Paulo). Local/CI PG17 only.
Decision: [DEC-TA-003-S3C-PROFILE-TEMPORAL](../../GOVIA_MASTER.md#dec-ta-003-s3c-profile-temporal--07122026).
The historical Hub §§3–7/14/15, S2 schema and 11/12/16 catalogs are unchanged.

`hub_read_tenant_support_v1` and the trusted `readTenantSupport` adapter replace
the application-filtered R-EVIDENCE/R-PROFILE/R-RECONCILIATION component hops.
They return bounded metadata and exact typed lineage, no raw source envelopes,
evidence locations/excerpts, credentials or scan counters. This is neither a
generic source reader nor a permission/authority expansion. Original source
trust, decision outcome/actor/policy references, exact state digest and original
envelope digest pins are distinct; availability is not evidence sufficiency or
payload-truth verification. No authority is inferred from the transport or digest.

## Principal, graph and snapshot

Verified server ingress supplies organisation, actor, iat/exp and credential
epoch. The unchanged private M16 session helper authorizes before acquisition
and revalidates before release; READ COMMITTED is required. Principal failures
have only the S2 target-free ACCESS_DENIED envelope, without existence/counts.
Initial eligibility lock timeout also denies. A 55P03 after successful initial
eligibility yields UNKNOWN and no records. Expiry/revocation is never absence.

Canonical objects, typed relationship states/endpoints, exact normalized
mappings, creating/mapping/merge decisions, candidates, invocations,
authorizations, optional review subjects, profile origin/proposals/applications,
all field-support and decision/assertion junctions, assertions/evidence and runs
are enumerated from the principal organisation in **one SELECT** with materialized
CTEs. Every join is organisation-bound and every emitted dependency must resolve
in the same graph. Missing, conflicting, wrong-kind or foreign dependencies
invalidate acquisition. No legacy/name/coarse-map fallback or implicit latest.

All mutable table reads, graph closure, order, pages and proof share that SELECT's
database_snapshot. Principal revalidation occurs separately by design. There is
no table-reading resolver inside acquisition. `pg_get_functiondef` binds the
resolver digest, not another data acquisition. Independent S3A/S3B/S3C calls are
never composable as a shared atomic Hub result; that remains S3G.

Proof binds request nonce, principal framing, explicit microsecond coordinates,
resolver version/hash, snapshot, ordered member digest and all five component
states. Internal pages have no continuation between RPCs. The adapter checks the
entire response before releasing frozen data. Truncation/error/bound failure,
mixed/replayed coordinates, invalid metadata and unresolved dependencies return
UNKNOWN without partial rows. A succeeded run with zero item failures is still
only source metadata; a failed/partial/in-progress acquisition cannot become a
successful complete source. No unlimited-capacity claim is made.

## Temporal proof inventory

`pages_complete` means all wire members visible in database_snapshot were
acquired. It is **not** temporal completeness. Component `complete=true` can only
be interpreted for that database_snapshot, the selected component, and both
coordinates. No assertion covers later commits with backdated coordinates.
The server rejects cutoffs newer than its versioned 100 ms safety margin.

| Component/records | Legible own immutable proof | Output / dependency limitation |
|---|---|---|
| IDENTITY: canonical object/relationship/candidate | Persisted creation state, creating decision and own created/recorded/valid_from coordinates; exact typed endpoints | PROVEN only in supported persisted revisions and coherent same-tenant graph. This does not promote acquisition-run lineage to authority. |
| IDENTITY: normalized mapping | APPLIED materialization operation + exact immutable event naming mapping/operation/object/decision, original source tuple and typed parent | PROVEN; origin uniqueness counted per mapping before temporal filtering |
| EVIDENCE: discovery_evidence | Immutable captured_at + created_at, contract/original content/envelope digest pins | Own temporal PROVEN within coordinates; no content sufficiency or external authenticity verdict |
| EVIDENCE: source_assertions | Immutable observed_at + greatest(recorded_at,created_at), original snapshot/method/trust/version and effectivePeriod metadata | Own observation-time PROVEN; no inferred validity/sufficiency. With runs as required dependencies, the EVIDENCE component is UNKNOWN/complete=false. |
| RUNS: acquisition_runs | **Unavailable**: mutable current projection; private discovery_run_bindings/admissions excluded | UNKNOWN/TEMPORAL_PROOF_UNAVAILABLE, complete=false even empty. Declared start/completion are metadata, not substituted temporal proof. |
| RECONCILIATION: decisions/invocations/authorization | Immutable decided/requested/evaluated + recorded_at; exact candidate/subject, actor, action, authorization and source joins | Own temporal PROVEN; preserves original decision and policy references without re-evaluating authority |
| RECONCILIATION/EVIDENCE: normalized decision/assertion support | Exact equality with support IDs declared in immutable owner envelope and its recorded coordinates | PROVEN only for that declared set; absent/mismatched declaration gives UNKNOWN/null times, not inferred absence. Unresolved source still invalidates acquisition. |
| RECONCILIATION: merge support | No admitted immutable declared-set proof in this component | UNKNOWN/null times; original merge decision/member identities retained |
| RECONCILIATION: review_subjects | **Unavailable**: mutable current-state projection without reconstructed historical state | UNKNOWN/null times; no historical certification inferred; RECONCILIATION component incomplete when required |
| PROFILE: profile/current and proposal/profile field junctions | **Unavailable** for current values and junction membership | Always temporal UNKNOWN, null effective_from/recorded_at and null proof_basis. PROFILE component complete=false even empty. |
| PROFILE: immutable proposal/application rows | Own created_at / applied_at + created_at | Their own scalar record times may be PROVEN; they never date or prove the field junctions. PROFILE remains incomplete. |

All UNKNOWN temporal rows contain exactly TEMPORAL_PROOF_UNAVAILABLE. Original
scalar row metadata and state/version pins remain available only as current
database_snapshot diagnostics. The overall response is always `complete=false`,
temporal UNKNOWN, global PARTIAL_ACQUISITION, evaluation UNKNOWN and exposure
HOLD, including empty results. No assurance zero/green or historical absence is
derived from these diagnostics. A proved row does not cure an unproved dependency.

The late-junction PG17 counterexample is a required regression: insert support
after a fixed cutoff into an already materialized proposal using the existing
service_role privilege. The graph may show the authorized junction, but its
temporal axis must be UNKNOWN, both times null, PROFILE complete=false and overall
complete=false. It must never inherit the old proposal timestamp. Correctly
rehashed attempts to claim completeness are rejected by the adapter.

**Debt (owner decision):** “Prova temporal das junções de perfil exige
recibo/coluna de gravação própria; requer ADR e migration em tabela canônica;
linhas históricas permanecem UNKNOWN.” No such change is made in S3C.

## Functions and exact grants

| Function signature in gov_repo | Change | Exact ACL |
|---|---|---|
| hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | New S3C metadata graph, TA003_S3C_V1 | `{postgres=X/postgres,service_role=X/postgres}` |
| hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | Additive replacement; S3A resolver now TA003_S3A_V2, lock handling corrected | same |
| hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) | Additive replacement; mapping uniqueness before time filtering, TA003_S3B_V2, lock handling corrected | same |

All are postgres-owned VOLATILE SECURITY DEFINER with fixed pg_catalog/pg_temp,
UTC, ISO/YMD and 5 s lock timeout. ALL is revoked from PUBLIC, anon, authenticated
and service_role, then EXECUTE granted only to service_role. No helper/table/
role/default/policy grant, ownership or M16/M17 routine changes. The existing
adapters accept their explicitly enumerated historical V1 and current V2 resolver
versions for historical harness compatibility; the final catalog tests require
V2 for both replacements. UUID normalization precedes transport, framing and
response comparison, with epoch microseconds preserved.

The single new migration is registered by exact name and LF-normalized SHA-256
after the exact S3B successor. Historical migrations, receipts, checkpoint and
pure historical validators remain unchanged. Unknown append, edited prefix,
missing/reordered/duplicated successor or regenerated historical fixture fails.
No TEST/PRD/hosted, db push/link, deploy, API/UI, S5 execution or M18 release.
One independent adversarial PASS/FAIL is required before merge.

## Additive B1 correction — review FAIL at eba32ab

The previous member-local completeness rule was insufficient. The independent
review identified candidates admitted by unproved merge junctions in an IDENTITY
component claiming complete, and proposal/profile-only evidence in an EVIDENCE
component claiming complete when no assertions were acquired. The passing CI of
that HEAD did not establish independent acceptance.

`20261207190000_ta003_s3c_admission_paths_v2.sql` replaces only the support RPC,
with unchanged exact owner/config/ACL and resolver **TA003_S3C_V2**. The published
S3C migration/receipt remains byte-exact. The adapter now rejects V1. The rule
below supersedes the earlier component-local temporal rule and the earlier
blanket UNKNOWN for merge support when an exact declared-set proof is available.

`temporal` attests only own row coordinates. New `admitted_by` enumerates all
immediate membership-admitting record keys; `admission.state` is the admission
dependency state. Both are bound into each member payload/digest. All admitting
paths must have immutable temporal proof. UNKNOWN on any path propagates to its
descendants and forces their components complete=false, including when a proved
alternative path exists. Unrooted members cannot self-prove admission. These
edges are disposable read metadata, not new canonical relationships or authority.

| Member class | Exhaustive immediate membership selectors |
|---|---|
| OBJECT / RELATIONSHIP | Only explicit exact inventory roots, with own supported temporal state |
| MAPPING | Canonical object root |
| DECISION | Object/relationship/mapping creating decision; immutable subject-merge reference to its original merge decision |
| CANDIDATE | Exact decision subject/relationship candidate, exact proposal candidate, every normalized MERGE_CANDIDATE junction |
| INVOCATION / AUTHORIZATION / REVIEW | Exact decision → invocation → authorization / optional review |
| PROFILE / APPLICATION / PROPOSAL | Object → current profile → application/origin proposal; application → exact proposal |
| JUNCTION | Exact typed owner, then junction → exact typed target |
| ASSERTION / EVIDENCE | Every corresponding decision/assertion/profile/proposal support junction |
| RUN | Every candidate/assertion naming that run |

The graph is independently rebuilt in SQL and TypeScript. Neither claimed
`admitted_by`, claimed admission state nor claimed component state is accepted
without comparison to the reconstructed graph and UNKNOWN closure. Semantic
`dependencies` remain a separate exact lineage graph; they do not define the
direction that admitted population members. Missing/foreign dependencies still
discard the entire acquisition.

For a merge, contributingCandidateIds is extracted from the **immutable original
decision envelope**, disclosed as a JSON-text metadata pin and compared with the
normalized member set. All IDs must be strings, unique and at least two; the
comparison is order-independent with binary sorting. A valid exact merge set
uses IMMUTABLE_MERGE_DECLARED_SET. An added member outside it makes merge
junction temporal state UNKNOWN/null dates and candidate admission UNKNOWN;
IDENTITY and RECONCILIATION cannot claim completeness. Missing declared
candidate dependencies fail acquisition rather than disappearing from scope.

| Component sweep | Result under an unproved admitting path |
|---|---|
| IDENTITY | Merge-only candidate or proposal-admitted candidate: admission UNKNOWN and complete=false, even with a separate proved decision path |
| EVIDENCE | PROFILE_/PROPOSAL_-only evidence or assertion: admission UNKNOWN and complete=false, including evidence-only graphs with zero assertions |
| RECONCILIATION | Unproved owned junction / mutable review is UNKNOWN and prevents completeness; a correctly declared merge set may be proved |
| PROFILE | Current profile is UNKNOWN; propagation also marks immutable application/proposal admission UNKNOWN. Component remains incomplete. |
| RUNS | Mutable own state remains UNKNOWN; admission through an unproved candidate/assertion is also UNKNOWN. Component remains incomplete. |

The PG17 B1(a) and B1(b) regressions use pre-existing rows and the existing
service_role INSERT privilege to add only a junction after a fixed cutoff. They
prove the prior false complete cases now become incomplete. The five-component
sweep also attempts rehashed false completeness flags in the adapter. Rewriting
candidate admission and component flags together, or omitting its UNKNOWN parent,
does not bypass TypeScript reconstruction. Global UNKNOWN/HOLD, same-snapshot
page completeness and all previous scope/permission boundaries remain unchanged.
