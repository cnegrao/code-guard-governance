# RM-1b-dep — S3C dependency inventory V1

DEC-TA-003-RM1B-DEPENDENCY-PROJECTION, approved by Carlos, 2026-12-29.
This disposable read-model relation is separate from canonical governed
relationships and from temporal admission. It adds no fact/assurance authority.
No organisation reader, source schema or temporal contract is replaced.

## Closed dependency vocabulary

The sixteen `SUPPORT_*` kinds reproduce the corresponding original S3C
population/support membership branches, **forward**, in the separate dependency
relation. They ensure that a referenced subject's complete evidence/coherence
support participates in its closure. Upward traversal of the unchanged admission
edges supplies inverse owner references. The six additional kinds close missing
explicit references and exact auxiliary hydration. There are **22 kinds**:

| dependency_kind | Dependent → required | Oracle reason |
|---|---|---|
| SUPPORT_OBJECT_MAPPING | Object → mapping | Identity/source/materialisation coherence |
| SUPPORT_CREATING_DECISION | Object/relationship/mapping → creating decision | Typed creation and decision proof |
| SUPPORT_MERGE_DECISION | Decision → referenced merge decision | Merge population and unique decision binding |
| SUPPORT_DECISION_CANDIDATE | Decision → subject/relationship candidate | Typed source/decision lineage |
| SUPPORT_PROPOSAL_CANDIDATE | Profile proposal → version candidate | AGENT_VERSION proposal eligibility |
| SUPPORT_DECISION_INVOCATION | Decision → invocation | Missing invocation makes oracle UNKNOWN |
| SUPPORT_INVOCATION_AUTHORIZATION | Invocation → authorization | Exact actor/action/subject ALLOW coherence |
| SUPPORT_INVOCATION_REVIEW | Invocation → review | Review/finding/candidate coherence |
| SUPPORT_OBJECT_PROFILE | Object → current technical profile | Referenced subject coherence includes profile |
| SUPPORT_PROFILE_PROPOSAL | Profile → source proposal | Materialised profile/fingerprint/reference basis |
| SUPPORT_PROFILE_APPLICATION | Profile → materialisation application | Exact origin and applied proposal set |
| SUPPORT_APPLICATION_PROPOSAL | Application → proposal | Proposal/application eligibility |
| SUPPORT_CANDIDATE_RUN | Candidate → acquisition run | Exact source and current run success |
| SUPPORT_ASSERTION_RUN | Assertion → acquisition run | Source/run coherence and temporal UNKNOWN |
| SUPPORT_OWNER_JUNCTION | Owner → each normalised support junction | Immutable declared set vs actual membership |
| SUPPORT_JUNCTION_TARGET | Junction → assertion/evidence/merge candidate | Same-tenant support member |
| MAPPING_PARENT_OBJECT | Version/element mapping → parent object | Required parent kind, proof and closure |
| RELATIONSHIP_SOURCE_OBJECT | Relationship → source object | Typed source endpoint and support closure |
| RELATIONSHIP_TARGET_OBJECT | Relationship → target object | Typed target endpoint and support closure |
| MERGE_DECLARED_CANDIDATE | Merge decision → declared candidate | Explicit `dependencies` from contributingCandidateIds |
| MAPPING_OPERATION | Mapping → exact materialisation operation | Temporal proof, result/status and decision binding |
| MAPPING_EVENT | Mapping → referenced materialisation event | Immutable event, payload/hash and recording basis |

## Exhaustive wire-reference coverage

| S3C wire type | Every explicit wire dependency and how reached |
|---|---|
| OBJECT | Creating decision: SUPPORT_CREATING_DECISION |
| RELATIONSHIP | Source/target object: the two endpoint kinds; creating decision: SUPPORT_CREATING_DECISION |
| MAPPING | Own object: upward OBJECT_MAPPING; candidate: creating decision's candidate; creating decision: SUPPORT_CREATING_DECISION; parent object: MAPPING_PARENT_OBJECT |
| DECISION | Subject/relationship candidate: SUPPORT_DECISION_CANDIDATE; canonical object: upward creating-decision/mapping admission path; declared merge candidates: MERGE_DECLARED_CANDIDATE; referenced merge decision: SUPPORT_MERGE_DECISION |
| CANDIDATE | Run: SUPPORT_CANDIDATE_RUN |
| ASSERTION | Run: SUPPORT_ASSERTION_RUN |
| INVOCATION | Decision: upward DECISION_INVOCATION; authorization/review: SUPPORT_INVOCATION_AUTHORIZATION/REVIEW |
| PROFILE | Own object: upward OBJECT_PROFILE; source proposal: SUPPORT_PROFILE_PROPOSAL |
| PROPOSAL | Version candidate: SUPPORT_PROPOSAL_CANDIDATE |
| APPLICATION | Profile: upward PROFILE_APPLICATION; proposal: SUPPORT_APPLICATION_PROPOSAL |
| JUNCTION | Owner: upward OWNER_JUNCTION; target: SUPPORT_JUNCTION_TARGET, for every closed junction kind |
| EVIDENCE, RUN, AUTHORIZATION, REVIEW | No explicit wire dependency arrays; their existing scalar coherence checks remain in the reader |

Semantic checks are not replaced by a graph flag. In particular unsupported
build_reference, fingerprint/field mismatch, wrong current run status, review
binding, declared-set mismatch, source-owned temporal filtering, duplicate wire
keys and finite/proven coordinate checks remain S3C reader concerns. An absent
invocation/application/event is not fabricated as a node or positive proof.
The projection only stores references to actual same-tenant source nodes.

## Version, population and completeness units

Each dependency names **physical immutable source versions** with composite
organisation/node FKs. UPDATE rebinds incoming references to the current dependent
version and the new required version, while regenerating owned outgoing refs.
Earlier rows remain immutable. No-op digest changes nothing. BACKFILL uses current
source values and a set loader; LIVE uses the original ordered allocator and
deferred transaction. Neither receipt nor HWM becomes population/time proof.

Closure comparison uses **current populated wire member identities**, after
scope restriction and the original two-time population rules. This is the same
unit as the oracle's `members` (e.g. 29=29). Historical versions and auxiliary
MATERIALIZATION_OPERATION/OUTBOX_EVENT nodes are reported separately; auxiliary
nodes hydrate exact PKs but are not S3C wire members and do not acquire admission.
The test does not tolerate an extra/missing wire member. It independently rebuilds
the oracle's admission/dependency closure and the model closure, then compares
the sorted exact sets. It does not reuse candidate dependency rows to choose the
reference set.

Admission continues to use only hub_rm_edge. SUPPORT dependency copies do not
grant population, prove time, alter admitted_by or propagate admission UNKNOWN.
The original RM-1a graph/population tests remain in place and the installed S3C
reader is unchanged. New dependency rows never feed its admission calculations.
