# TA-003-S3F — TENANT M17 risk components

2026-12-09, America/Sao_Paulo. Local disposable PostgreSQL 17 / CI only.

`hub_read_tenant_risk_v1` / `readTenantRisk` acquire the exact S3A–E graph and
seven M17 components in one SELECT under READ COMMITTED. The original verified
principal is revalidated before acquisition and before release. Service role is
transport only. No L15/M16 RPC, resolver, table, history or authority rule changes.

The seven new **private STABLE SECURITY INVOKER** functions preserve the original
L15 read bodies. Eligibility moves to the surrounding authorized composition;
nullable DB-clock defaults are replaced by the caller's mandatory explicit
coordinates. The overlay calls the private STABLE lifecycle copy. No VOLATILE
L15 or Hub RPC is nested. A closed preflight pins 42 original transitive functions
to their STABLE/IMMUTABLE volatility, private ACL and postgres ownership. A runtime
guard also rejects VOLATILE drift across those dependencies and seven copies.

The sole transport function embeds the S3E query, rather than calling S3E. Its
wire includes the unchanged S3D and S3E algorithm formats. Their parsers run in
memory using the same fresh acquisition nonce and principal; exactly one DB
request occurs. Outer proof binds the inner proof, database snapshot, ordered
membership, outer routine digest and seven private routine digests. The adapter
reconstructs page order/digests, same-tenant object and relationship **state**
keys and cross-component risk/state/overlay lineage. Unsupported columns,
partial pages, changed binding, keys, snapshots or proof reject the whole result.

Risk keys come only from exact admitted object/relationship-state tuples and
original state recorded_at / proposal-envelope submitted_at cutoffs. The original
risk resolver selects a state at **both** coordinates once per logical key.
Assessment v1 always reads INHERENT; v2 explicitly reads INHERENT and RESIDUAL.
No version is selected from latest/head, no replacement dependency is invented.
Treatment retains option + ordinal key; acceptance retains the exact resolved
residual state. Original resolution/revocation/expiry/dependency reasons and
categorical bands are preserved. Reading creates no assessment or other history.

## Component → temporal proof

DEC-TA-003-S3C-PROFILE-TEMPORAL governs **every** admission path. An MVCC snapshot,
hash, parent date or alternate proved path cannot date unproved membership.

| Component | Own legible proof / missing path | S3F disposition |
|---|---|---|
| R-M17-RISK | Original immutable risk state has effective_from/recorded_at, exact scenario version/hash/validated state, decision/auth/policy pins and original dual-time resolver. Support/admission declared-set proof for every traversed path is not acquired by this wrapper. | Preserve upstream diagnostic resolution and lineage; temporal/admission UNKNOWN, complete=false. |
| R-M17-ASSESSMENT-V1 | Explicit INHERENT and immutable assessment state with validity interval, methodology version/hash/validated-state and risk-state pins; original as-of resolver. Complete admission/support-set proof is unavailable. | UNKNOWN/complete=false; categorical upstream assessment is diagnostic. Never v2/latest fallback. |
| R-M17-ASSESSMENT-V2 | Explicit INHERENT and RESIDUAL, original residual failure/cause and exact inherent/methodology/treatment/control-assessment dependency tuples. Own proof for every normalized admission/pin path is not established. | UNKNOWN/complete=false; preserve original current_state or exact failure/cause, never repin. |
| R-M17-TREATMENT | Exact risk state + option + ordinal, immutable state interval, party/control-version/decision/auth/policy pins and original validity resolver. Complete support/pin membership proof is unavailable. | UNKNOWN/complete=false. |
| R-M17-ACCEPTANCE | Exact resolved residual state, immutable acceptance interval and original acceptance/dependency resolver. Full admission-path proof is unavailable. | UNKNOWN/complete=false, including upstream ACCEPTED. No assurance approval inferred. |
| R-M17-LIFECYCLE | Unchanged deterministic original lifecycle, conflict, accountable-party and control projection at both times. Discovery/support/dependent membership does not prove a complete assurance universe. | UNKNOWN/complete=false. Lifecycle is never an assurance verdict. |
| R-M17-OVERLAY | Original exact subject/scenario/risk/assessment/acceptance/M16 projection, preserved 16-family mapping and lineage. All dependent admission paths are not temporally proved. | UNKNOWN/complete=false; never changes Passport family conclusions. |
| R-M17-SIGNALS | Original reader lacks sufficient explicit dual-time contract for this Hub admission. | available=false, UNKNOWN/AS_OF_CONTRACT_UNAVAILABLE, authoritative=false; no signal rows acquired. |
| R-M17-HYPOTHESES | Same gap in original disposition reader, including its S7D correction. | available=false, UNKNOWN/AS_OF_CONTRACT_UNAVAILABLE, authoritative=false; no hypothesis rows acquired. |
| S3A–E support | Original independently validated statuses and every S3C admission-path UNKNOWN propagate intact. | No new completeness claim; TECH/EXEC remain DATABASE_SNAPSHOT_ONLY. |

All M17 members have explicit DATABASE_SNAPSHOT_ONLY diagnostic basis, null proof
coordinates and UNKNOWN admission. The original upstream dates remain upstream
metadata. Empty components remain incomplete; global acquisition is
PARTIAL_ACQUISITION, evaluation UNKNOWN and exposure HOLD. Signals/hypotheses
never participate as conclusions or substitute for governed-risk state.

## Exact functions and grants

All functions have postgres owner and search_path=pg_catalog,pg_temp. The transport
also pins UTC / ISO,YMD and lock_timeout=5s. Private copies inherit their original
read configuration and execute under that transport's UTC context.

| Function identity | Exact ACL |
|---|---|
| gov_repo.hub_read_tenant_risk_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | `{postgres=X/postgres,service_role=X/postgres}` |
| gov_repo.hub_m17_governed_risk_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,text,text,text,text,text,uuid,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_risk_assessment_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,uuid,text,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_risk_assessment_v2_snapshot(uuid,uuid,bigint,bigint,timestamptz,uuid,text,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_risk_treatment_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,uuid,text,text,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_risk_acceptance_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,uuid,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_risk_projections_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,text,text,text,text,text,uuid,timestamptz,timestamptz) | `{postgres=X/postgres}` |
| gov_repo.hub_m17_passport_risk_overlay_v1_snapshot(uuid,uuid,bigint,bigint,timestamptz,text,text,timestamptz,timestamptz) | `{postgres=X/postgres}` |

Every new function first REVOKEs ALL FROM PUBLIC,anon,authenticated,service_role.
Exactly one subsequent GRANT EXECUTE, on the outer transport, goes to service_role.
No table/helper/default privilege, role membership, policy, authority, kind,
relationship or family is added. Original private resolvers remain private.

One new migration: `20261209202949_ta003_s3f_m17_risk_v1.sql`. The new closed chain
validator admits precisely its name and LF SHA-256 after S3E; historical receipts,
validator bodies and frozen fixtures retain their original horizons. The current
physical-chain entry point advances to that exact successor. Arbitrary appends,
renames, reordering, fixture regeneration and historical edits still fail closed.

The S3E forward-root cycle detector is copied unchanged. New discovery materializes
keys and risk results once, with one resolver invocation per key rather than per
revision. The 1,000/5,000-revision PG17 test extracts the actual production discovery
and as-of kernel, updates fixture statistics and verifies bounded execution and
linear spill under 4 MB work_mem. Generated history is rollback-only and explicitly
does not claim governance acceptance. This measures that kernel, not full-Hub
throughput or a universal bound on every existing L15 resolver/query planner.

S3 remains OPEN/NOT_READY. S3G owns the future complete manifest/composition;
S3H, tenant assurance/API/UI and the destructive-agent detector are not implemented
here. All HOLD/NO-GO states remain. No hosted/TEST/PRD/deployment/merge; independent
adversarial review remains required before merge.
