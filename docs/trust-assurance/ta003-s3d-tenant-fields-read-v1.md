# TA-003-S3D — tenant technical and execution fields

2026-12-08, America/Sao_Paulo. Local disposable PG17 / CI only.

Carlos clarified the scope after the preflight STOP: **R-TECHNICAL is the existing
DATA_ASSET/DATA_ELEMENT field domain; R-EXECUTION is AGENT_VERSION.** Agent-version
profiles remain the S3C domain. No new field domain or upstream authority is added.
The historical Hub contract, S2 vocabulary, 11/12/16 catalogs and M16/M17 rules
are unchanged.

`hub_read_tenant_fields_v1` / `readTenantFields` acquire exact persisted field
histories, proposals, observations, accepted policy versions, diagnostic current
policy heads, original decisions/actors and normalized reviewed-observation
membership. Execution fields carry their exact snapshot and ordinal, declaration,
source tuple, fingerprint, policy/decision/state and assertion/evidence lineage.
AGENT_VERSION mappings retain the exact AGENT parent; DATA_ELEMENT retains its
DATA_ASSET parent. All historical versions remain explicit. There is no latest,
name, coarse-map, legacy or independent-RPC fallback.

## Authorization and acquisition

The verified principal comes from trusted server ingress. The unchanged private
M16 session basis is called before acquisition and again before release, under
READ COMMITTED. The new RPC grants no access to the helper. service_role is only
transport. Denial has exactly the target-free S2 envelope, without existence,
organisation, subject or counts. Initial eligibility lock timeout denies;
timeout after eligibility returns UNKNOWN with no members. Expiry during the
acquisition is checked before release. Other query/transport/parser failures
discard the entire response in the adapter.

The S3C V2 source graph is reused as CTEs **inside the new RPC's one SELECT**;
the existing S3A/B/C routines and adapters are unchanged. Every field selector,
tenant-bearing join, dependency, admission path, internal page, component status
and digest is acquired in that SELECT's database_snapshot. There are no nested
table-reading RPCs. `pg_get_functiondef` binds only the new resolver definition.
An invalid tenant-bearing field root is detected before an inner join can hide
it. Foreign/missing dependencies invalidate the whole acquisition. The adapter
independently reconstructs typed field/source/policy/CAS lineage, the full
admission graph, UNKNOWN closure and all seven component statuses.

The proof binds organisation, exact principal framing, nonce, both explicit
microsecond coordinates, resolver TA003_S3D_V1/hash, database_snapshot, page size,
all ordered member digests and component statuses. All internal pages must arrive
and validate before any frozen member is released. `pages_complete` attests only
the returned database_snapshot. Independent S3A/B/C/D calls never establish a
shared atomic Hub projection; that remains S3G. The versioned 100 ms cutoff
safety margin is inherited unchanged. No unlimited capacity is promised.

## Temporal proof inventory

DEC-TA-003-S3C-PROFILE-TEMPORAL and the B1 correction apply to **every observed
admission path**. Own row time does not prove the row that admitted it. A proved
alternative path cannot erase an UNKNOWN one. Scalar source dates below are
diagnostic metadata; they are never substituted into the temporal proof.

| Component / records | Own legible immutable temporal basis | Result / limitation |
|---|---|---|
| TECHNICAL: proposals and immutable policy versions | No own recording coordinate | UNKNOWN / TEMPORAL_PROOF_UNAVAILABLE |
| TECHNICAL: observations | observed_at only; no own recorded_at | UNKNOWN; observation time never dates support junctions |
| TECHNICAL: field decisions / reviewed-observation junctions | decided_at only for decision; junction has no own recording coordinate or legible immutable declared-set receipt | UNKNOWN; no decision timestamp inheritance |
| TECHNICAL: states | recorded_at is copied from the original decision's decided_at by the writer; no independent persisted ingestion coordinate | UNKNOWN; previous-state chain is exact diagnostic lineage |
| TECHNICAL: observation assertion/evidence junctions | No own temporal coordinate / accessible immutable membership receipt | UNKNOWN; late membership cannot be PROVEN |
| TECHNICAL: policy heads | Mutable pointer, no reconstructed history | UNKNOWN; accepted policy version is retained separately |
| EXECUTION: source snapshots | Immutable caller-supplied recorded_at but no independent effective/ingestion history proof | UNKNOWN; declared source snapshot/fingerprint is metadata |
| EXECUTION: facts and snapshot-to-fact membership | No own recording coordinate or admitted immutable set receipt | UNKNOWN; parent snapshot time is never substituted |
| EXECUTION: policies / policy heads | Version rows have no temporal coordinate; head is mutable | UNKNOWN; no policy re-evaluation or authority inferred |
| EXECUTION: decisions / states | Decision has decided_at only; state's recorded_at copies it | UNKNOWN; no synthesized historical execution review |
| IDENTITY: original objects/mappings/candidates | S3C V2 own immutable creation coordinates; mapping requires exact APPLIED operation and immutable outbox event | Own PROVEN only within supported revisions/times; any new UNKNOWN admitting field path makes admission UNKNOWN and component incomplete |
| EVIDENCE: original assertions/evidence | Own immutable observation/capture + recording coordinates, S3C declared support-set rules | Own proof preserved; field/junction admission UNKNOWN propagates, as does the required mutable run limitation |
| RECONCILIATION: original decision/invocation/authorization/review | Immutable original decision/invocation/authorization coordinates and exact declared support/merge set; mutable review has no historical proof | S3C V2 rules unchanged; unknown review or admission path prevents completeness |
| PROFILE | Current profile/junction membership has no own immutable historical proof; immutable proposal/application own dates do not cure their admission path | UNKNOWN / complete=false, including empty |
| RUNS | Mutable current projection; private receipts remain unread | UNKNOWN / complete=false, including empty |

TECHNICAL and EXECUTION are always `complete=false`, including empty sets. Every
new field member has null effective_from/recorded_at and UNKNOWN temporal and
admission axes. The response always has global complete=false, temporal UNKNOWN,
PARTIAL_ACQUISITION, evaluation UNKNOWN and exposure HOLD. It is an authorized
diagnostic component, not a tenant assurance verdict or complete historical read.
No new permissions or canonical-table columns are introduced to cure these gaps.

S3E clarification (2026-12-09): TECH/EXEC members **never represent the value
as-of effective_at**. The adapter marks each as DATABASE_SNAPSHOT_ONLY and marks
decision rows with decided_at > effective_at using decided_after_effective_at=true
(full microsecond precision). This is diagnostic labeling, not temporal proof.
S3E adversarial follow-up adds recorded_at as the fallback diagnostic instant for
TECH_STATE/EXEC_STATE when decided_at is absent. It never fills a temporal proof
coordinate or turns a component complete.
The new S3E migration replaces only the Hub field RPC to reject self-reference,
cycles and previous_state_id chains without a root directly in SQL.

Execution review has no separate persisted review record in these sources. The
read retains the original execution decision/actor and exact policy/snapshot
context, plus the original identity's reconciliation review lineage. It does not
invent a review result, assert present source currency, or resolve current
execution source heads as a historical version. Technical review support is the
explicit persisted decision/observation junction, independently UNKNOWN.

## Exact function / grant

| New function in gov_repo | Owner / configuration | Exact ACL |
|---|---|---|
| hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | postgres; VOLATILE SECURITY DEFINER; search_path=pg_catalog,pg_temp; UTC; ISO,YMD; lock_timeout=5s | `{postgres=X/postgres,service_role=X/postgres}` |

REVOKE ALL from PUBLIC, anon, authenticated and service_role, then GRANT EXECUTE
only to service_role. No other grants, tables, roles, kinds, relations, families,
policies or helper changes. The single additive migration is admitted by exact
name and LF SHA-256 after the frozen S3C B1 successor. Historical receipts and
validators remain frozen; only the current closed-chain entry advances.

No TEST/PRD/hosted, deploy, merge, API/UI, S5 execution or M18 release. One
independent adversarial PASS/FAIL remains mandatory before merge.
