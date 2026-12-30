# TA-003 Hub tenant read model V1 (write-time projection)

Status: **ACCEPTED** (architecture owner Carlos, 2026-12-14). Architecture:
**GOVIA-L0L16-CIA-v1.0** — unchanged. Milestone: **M17.5 / TA-003**. Supersedes the
*read-time recomputation* technique used by `hub_read_tenant_support_v1` (S3C), the S3D
technical/execution reader, the S3E M16 passport reader and the unmerged S3F M17 risk
reader. It does **not** change the Hub read contract
(`docs/trust-assurance/v1-hub-read-contract.md`), the wire envelopes, the security model
or any invariant.

## Unchanged

- Postgres is the only system of record. No graph database, no second store.
- Reader signatures, owner, SECURITY DEFINER, `search_path = pg_catalog, pg_temp`,
  REVOKE ALL / GRANT EXECUTE to `service_role` only, `l14_session_basis_v1`
  revalidation before and after, denial envelope, single statement under READ
  COMMITTED.
- UNKNOWN ≠ 0; NOT_EVIDENCED ≠ COMPLIANT; empty is never green; no percentages or
  scores; partial → UNKNOWN; certification NOT_ASSERTED.
- Temporal rule (DEC-TA-003-S3C-PROFILE-TEMPORAL + B1): PROVEN only with an own,
  immutable temporal proof; never borrowed timestamps.
- Historical migrations are never edited. Source governance tables keep their current
  shape and write paths.

## Defect this ADR closes

Measured (PG17, local, admitted fixtures):

| Reader | Volume | Result |
|---|---|---|
| S3F wrapper (main technique) | 4,000 keys | ~410 s median |
| S3F wrapper | 20,000 keys | > 1,700 s (aborted) |
| S3C reader after S3-PERF set-based rewrite | 250 keys (~7,400 nodes) | 11.5 s |
| S3C reader after S3-PERF | 500 keys | > 60 s (timeout) |

Root cause is structural, not a single node. Each reader is one ~700-line statement
that materializes dozens of CTEs and then evaluates ~100 correlated
`EXISTS(SELECT 1 FROM <cte> …)` predicates (≈300 across S3C/S3D/S3E). Materialized
CTEs have no indexes, so each predicate is a full scan per outer row: O(N²) in many
places. Fixing them one by one (S3F fix → S3-PERF) only moved the bottleneck
(`admitted_nodes` → `nodes target` / `admission_vertices` integrity checks). In
addition, referential/coherence integrity is **re-verified on every read**, work that
belongs to write time.

## Decision

1. **Project the bitemporal graph at write time.** Introduce an append-only, per-tenant
   **Hub read model** in `gov_repo`, maintained **in the same transaction** as each
   governed write that affects it, through **triggers on the source tables** so that no
   write path can skip it. Readers become indexed SELECTs filtered by tenant and
   temporal coordinates. Admission is computed by sets over that already filtered
   graph; integrity is not re-verified at read time.
2. **Integrity is enforced on write.** Node/edge existence is guaranteed by real
   foreign keys inside the read model; coherence violations raise and abort the
   governed write (fail closed). Readers no longer contain dangling-reference checks.
3. **Commit-ordered tenant ledger.** Each projection write takes the next
   `ledger_seq` from a per-organisation ledger head under a row lock, so `ledger_seq`
   order equals commit order within a tenant. This closes the `recorded_at`-visibility
   gap (a row with an earlier `recorded_at` becoming visible after a later one).
   Under **DEC-TA-003-RM1A-POPULATION** (architect decision approved by Carlos,
   2026-12-18; CONFLICT-TA003-RM1A-003 closed), **ledger_seq/hwm does not filter
   population in RM-1**. Sources without their own immutable temporal basis enter
   independently of ledger_seq, always UNKNOWN, exactly as the current reader.
   Sources with their own temporal basis use their own time columns, exactly as
   the current reader. The ledger retains commit order for the future temporal
   receipts ADR. Excluding rows by ledger_seq would use a receipt as temporal
   proof, which decision 4 postpones. INSERT population differences are forbidden;
   historical differences under obligation (e) concern source UPDATE only.
4. **Prospective temporal receipts only.** A projection row's own `recorded_at` +
   `ledger_seq` is an immutable recording receipt **for that row**. Rows created by the
   one-time backfill of pre-existing history carry `receipt_basis = 'BACKFILL'` and
   **never** count as temporal proof: their components stay UNKNOWN exactly as today.
   Only rows projected live, in the same transaction as the source write, carry
   `receipt_basis = 'LIVE'`. Whether a LIVE receipt is sufficient proof for a specific
   component (profile/technical/execution) is decided per component in a later ADR
   (temporal receipts backlog), not here. Until then, components keep their current
   UNKNOWN outcomes.
5. **Admission is bitemporal and is not precomputed.** Under
   DEC-TA-003-RM1A-BITEMPORAL (architect decision approved by Carlos, 2026-12-16),
   admission depends on both recorded_cutoff (recording time) and effective_at
   (validity time). There is no HUB_RM_NODE_ADMISSION table. At read time, use
   WITH RECURSIVE over sets, equality joins only and no correlated subselects,
   after indexed filtering of the projected graph by both times. Visited sets
   terminate cycles; every UNKNOWN path participates even after a PROVEN path.
   Real foreign keys enforce integrity at write time, without integrity checks
   in the reader.
6. **Old readers remain the bitemporal oracle.** The current S3C/S3D/S3E
   implementations are preserved for differential verification of graph and
   admission over pairs of temporal coordinates. RM-1a leaves the installed S3C
   reader unchanged and compares only nodes/admission_edges; admission parity and
   the new reader belong to RM-1b. RM-1b must prove the hypothesis that a complete
   20,000-key read takes ≤2 s. If it does not fit, reevaluate option A (admission
   intervals) using measurements, rather than claiming the hypothesis is proven.
7. **Capacity guard (interim).** Until each reader is migrated, the current readers get
   a cheap indexed volume pre-check; above a measured node budget they return the
   existing UNKNOWN envelope with reason `CAPACITY_UNVERIFIED` in milliseconds instead
   of running unbounded. The budget is measured (≤ 2 s at the budget), never guessed.

## Logical model (3NF)

```
HUB_RM_LEDGER_HEAD                           -- control table — monotonic counter, UPDATE of last_seq only by the projection function; never evidence
  organisation_id  PK, FK → organisations
  last_seq         bigint not null

HUB_RM_NODE                                  -- one row per projected source record version
  organisation_id  PK1, FK → organisations
  node_key         PK2  text  ('<TYPE>:<record_id>[:<version>]', canonical, collate "C")
  record_type      text not null  (closed set: OBJECT, RELATIONSHIP, MAPPING, CANDIDATE,
                                   DECISION, JUNCTION, RUN, ASSERTION, EVIDENCE, PROFILE,
                                   PROPOSAL, APPLICATION, INVOCATION, AUTHORIZATION, REVIEW,
                                   TECH_*, EXEC_*, M16_*, M17_* …)
  source_table     regclass not null
  source_pk        jsonb not null           -- exact source primary key
  record_version   bigint
  component        text not null            -- IDENTITY, EVIDENCE, RUNS, RECONCILIATION, PROFILE, …
  effective_from   timestamptz              -- copied only when the source owns it
  source_recorded_at timestamptz            -- copied only when the source owns it
  valid_from       timestamptz              -- own validity start, NULL if absent
  valid_to         timestamptz              -- own exclusive validity end, NULL if absent
  decided_at       timestamptz              -- own decision time, NULL if absent
  source_created_at timestamptz             -- own creation time, NULL if absent
  source_updated_at timestamptz             -- own update time, NULL if absent
  source_observed_at timestamptz            -- own observation time, NULL if absent
  source_captured_at timestamptz            -- own capture time, NULL if absent
  source_started_at timestamptz             -- own run start, NULL if absent
  source_completed_at timestamptz           -- own run completion, NULL if absent
  source_requested_at timestamptz           -- own invocation request, NULL if absent
  source_evaluated_at timestamptz           -- own authorization evaluation, NULL if absent
  source_applied_at timestamptz             -- own application time, NULL if absent
  state_digest     text not null
  ledger_seq       bigint not null
  recorded_at      timestamptz not null     -- projection receipt (own)
  receipt_basis    text not null check in ('LIVE','BACKFILL')
  UNIQUE (organisation_id, ledger_seq)
  INDEX (organisation_id, source_table, source_pk, ledger_seq DESC)
  INDEX (organisation_id, valid_from, valid_to)
  INDEX (organisation_id, decided_at)

HUB_RM_EDGE                                  -- admission membership (parent admits child)
  organisation_id  PK1
  parent_key       PK2, FK (organisation_id, parent_key) → HUB_RM_NODE
  child_key        PK3, FK (organisation_id, child_key)  → HUB_RM_NODE
  edge_kind        PK4  text (closed set, mirrors today's admission_edges branches)
  ledger_seq       bigint not null
  recorded_at      timestamptz not null
  receipt_basis    text not null
  valid_from, valid_to, decided_at           -- own coordinates of the source establishing the edge; NULL if absent
  source_recorded_at, source_created_at, source_updated_at
  source_observed_at, source_captured_at, source_started_at, source_completed_at
  source_requested_at, source_evaluated_at, source_applied_at
  INDEX (organisation_id, child_key)
  INDEX (organisation_id, ledger_seq)
  INDEX (organisation_id, valid_from, valid_to)

HUB_RM_SUBJECT_MEMBER                        -- which nodes belong to which Hub subject
  organisation_id  PK1
  subject_key      PK2  (canonical object / relationship / agent version)
  node_key         PK3, FK → HUB_RM_NODE
  ledger_seq       bigint not null
  INDEX (organisation_id, node_key)
```

The three evidence tables (NODE, EDGE, SUBJECT_MEMBER) are strictly
append-only: UPDATE/DELETE revoked from application roles and blocked by trigger.
LEDGER_HEAD is a control table, never evidence. Under DEC-TA-003-RM1A-LEDGER-HEAD
(architect decision approved by Carlos, 2026-12-16), only the private postgres-owned
SECURITY DEFINER projection function may UPDATE its last_seq. Its guard rejects
changes to any other column, non-increasing last_seq (the increment k must be at
least one), and every DELETE. The projection function initializes each organisation
with INSERT ... ON CONFLICT DO NOTHING before advancing the counter.
Every table has RLS enabled with no policies, owner postgres and no grants to
anon / authenticated / service_role; only private projection functions and the
SECURITY DEFINER readers reach them. No application role has UPDATE on the head.

Each projected time is copied only from the source establishing that node or edge;
an absent source column stays NULL. In particular a junction does not acquire its
owner's time. Related entities retain their own coordinates in their own nodes;
equality joins along projected references apply the same visibility rules as the
oracle. An edge's projection recorded_at remains a receipt, never a validity date.

Read path (per reader): select source versions and graph population using the
source-owned indexed coordinates for recorded_cutoff and effective_at, preserving
the current UNKNOWN population without filtering by ledger_seq/hwm or promoting
LIVE/BACKFILL receipts to proof → compute admission with set-based WITH RECURSIVE,
equality joins only and no correlated subselects → assemble the unchanged payload
and digests. No referential integrity re-verification is allowed in the read path.
The 20,000-key ≤2 s target is a hypothesis to prove in RM-1b, not an established cost.

## Consequences

- Read cost includes set-based admission over the bitemporally filtered graph;
  RM-1b must measure the complete wrapper before accepting its latency hypothesis.
- The affected source tables get projection triggers; each governed write does slightly
  more work, bounded by the descendants it affects. Write-path tests must cover
  rollback (projection rolls back with the source write) and measure write overhead.
- `resolver_digest` values of the readers change once; no S4 pin may depend on them
  (verified in RM-1).
- Applying to hosted TEST requires explicit authorization and includes the one-time
  backfill; BACKFILL rows never become temporal proof.

## Rejected alternatives

- **Rewrite the ~300 correlated predicates (keep read-time recomputation):** fragile,
  regresses with every new slice, keeps integrity re-verification on the hot path.
- **Materialized view with full refresh:** refresh recomputes every tenant, needs a
  watermark to keep snapshot semantics, no RLS, stale between refreshes.
- **Graph database (Neo4j / Apache AGE / Cypher):** second system of record; breaks the
  Postgres-SoR invariant, tenant isolation, SECURITY DEFINER model and single snapshot;
  unnecessary at the target volumes.

## Implementation slices (each its own PR, adversarial review on each)

- **RM-0** Capacity guard on the merged S3C/S3D/S3E readers (decision 7).
- **RM-1a** Control ledger head, NODE, EDGE, SUBJECT_MEMBER; S3C source projection
  triggers and backfill; bitemporal graph differential, arrival-order invariance,
  rollback, concurrency, historical UPDATE differences and write overhead (STOP
  above +50%). Installed S3C reader remains unchanged.
- **RM-1b** S3C reader on the bitemporal graph; read-time set-based admission parity
  versus the oracle and the complete-read 20,000-key ≤2 s hypothesis.
- **RM-2** S3D sources and reader. **RM-3** S3E sources and reader.
- **S3F (redo)** M17 risk reader directly on the read model.

Read acceptance for RM-1b/RM-2/RM-3 (hypotheses until measured; local PG17,
admitted fixtures, median of 3, full wrapper):
20,000 keys ≤ 2 s; 4,000 keys ≤ 0.5 s; T(20k)/T(4k) ≤ 6; byte-identical payloads vs the
oracle on all existing fixtures (except resolver-derived digests, listed explicitly);
static guard forbidding correlated `EXISTS`/`ARRAY(SELECT …)` over CTEs in any reader.

## Resolved points

1. Projection mechanism: **triggers on the source tables** (owner decision, 2026-12-14).
2. Node budget for the RM-0 capacity guard: measured in RM-0 (≤ 2 s at the budget).

## Directed adversarial corrections — 2026-12-21

**DEC-TA-003-RM1A-SOURCE-DELETE** (Carlos): keep DELETE blocked on all 24 S3C
sources. Governance never silently deletes. This is an explicit retention/write
decision, not an inference from the original absence of a product DELETE workflow.

**Mandatory before the first real customer:** "procedimento governado de eliminação
(LGPD / desligamento de tenant): pseudonimização ou crypto-shredding de dados
pessoais, tombstone no read model, trilha de auditoria". This procedure is not
implemented or authorized by RM-1a; it is a mandatory operational dependency.

Logical restore is also an operational dependency: source projection/DELETE guards
are ENABLE ALWAYS, therefore replica mode does not bypass them. Restore order,
references, source events and reconciliation of restored sources with the read
model require an explicit governed runbook. Replica mode is not an erasure or
projection-bypass mechanism; no restore/deletion procedure is improvised here.

**DEC-TA-003-RM1A-ALLOCATOR** (architect decision approved by Carlos, 2026-12-22):
revert the I1 event collection, projection buffers, staging/views, copying and
flush implementation. LIVE projection uses the per-row allocator of 9fd7d9f:
hub_rm_next_v1 for each appended node, edge or subject membership, inside the
deferred source trigger. PostgreSQL retains the exact NEW row events. Only the
organisation IDs and head-lock state are noted in a private temporary control
table, so all touched heads are initialized/locked in ascending organisation_id
order before the first append. This control contains no source tuples or projected
rows; its owner/ACL are checked before qualified access. It is never evidence.

The per-row allocator is accepted because existing product writes are short:
discovery uses 14–158 RPCs in autocommit and the human decision writes four source
rows. The architect's accepted sizing reference is approximately **42 ms per
1,000 allocations in one transaction**, with quadratic growth above that range.
This is not an unlimited bulk-write guarantee. **Every future bulk-write path must
use set-based projection, as the backfill does.** A test probe measures total ledger
positions per transaction, including multiple organisations, for each covered
product/fixture flow and fails above 1,000. The probe is outside timed acceptance.

I2 legacy validation, DEC-TA-003-RM1A-SOURCE-DELETE and all MINOR corrections remain.
Unchanged state_digest on source UPDATE does not create a node version. Relationship
node identity uses relationship_id, the source PK; the unchanged wire oracle still
uses relationship_state_id. Cost acceptance uses the same diagnostic workload and
server-clock boundary, alternating baseline/candidate order and median of three:
human decision **≤+50 ms absolute**; under **DEC-TA-003-RM1A-COST-CRITERION**
(architect decision approved by Carlos, 2026-12-22), discovery 4/52 keys accepts
an increase **≤+10% OR ≤+250 ms absolute**, using the larger ceiling:
delta_ms ≤ max(0.10 × baseline_ms, 250 ms). This prevents a percentage-only ceiling
from penalizing small scenarios. The existing three medians are reclassified;
no measurement is repeated. A failed criterion
stops publication for Carlos's decision; old cost receipts do not qualify this SQL.

The normal governed path uses initially deferred constraints. READ COMMITTED
observes the preceding head holder after waiting and appends atomically. Under
REPEATABLE READ or SERIALIZABLE, an intervening head commit can produce SQLSTATE
40001. The caller must retry the entire governed source transaction with a fresh
snapshot; source and projection roll back together. No partial projection or
silent isolation downgrade is allowed. Administrative early constraint drains
must retain ascending head-lock order across the whole
transaction; a later previously-unlocked lower organisation requires a fresh
transaction rather than acquiring locks in reverse order.

Before BACKFILL, with the 24 source DDL locks held, set-based equality anti-joins
apply the same reference binding, typed relationship-decision and review-finding
rules as the LIVE guard. Any violation aborts the migration atomically and reports
only counts by rule, without row identities or source data.

## Addendum — 2026-12-29 — subject shape and dependency projection

The following architect decisions approved by Carlos supersede the original
RM-1b whole-organisation synchronous-read hypothesis. Historical text above is
retained. Prior local STOPs and implementations remain preserved in the separate
reference worktrees/commits; they are not the new dependency candidate.

**DEC-TA-003-HUB-READ-SHAPE:** synchronous TENANT reads are subject-only for
Passport/drill-down. Start at that subject's membership, traverse indexed stored
references, then apply both times and coherence. The main organisation reader
`hub_read_tenant_support_v1` stays exactly unchanged with its RM-0 guard until
RM-1c. Organisation-wide totals, conservation and audit move to immutable
asynchronous snapshots with explicit effective_at, recorded_cutoff and ledger_hwm,
partition totals, set_digest and stable-cursor pages. RUNNING/FAILED means UNKNOWN,
never zero. Incremental admission intervals (option A) remain discarded for now.

RM-1c logical 3NF MER, **not implemented here**: HUB_SNAPSHOT(snapshot_id PK,
organisation_id FK, effective_at, recorded_cutoff, ledger_hwm, state, generated_at,
resolver_digest, set_digest); HUB_SNAPSHOT_PARTITION(snapshot_id + partition_key
PK/FK, member_count, set_digest); HUB_SNAPSHOT_MEMBER(snapshot_id, partition_key
and member_key as composite PK, composite partition FK, immutable payload_utf8,
payload_digest).
All three are append-only; no header attributes copied into children, no live
hydration of a sealed member. Status/publication uses immutable receipts rather
than updating RUNNING into COMPLETE. RM-1c must specify atomic sealing and cursor
framing. COMMENT ON every future object. No snapshot table/job is created in RM-1b.

**DEC-TA-003-RM1B-CURRENT-VALUE:** mutable runs, reviews and technical profiles use
the latest source/node values, with the same own-source population filters.
ledger/HWM does not filter population and receipts do not supply missing temporal
proof. Historical-value semantics belong to the later temporal receipts ADR.

**DEC-TA-003-RM1B-INTEGRITY-BOUNDARY:** only referential rechecks backed by named
write constraints may leave the reader, with rejecting-write tests. Semantic
checks changing UNKNOWN/denial/exclusion remain, including materialised proposal,
build_reference and decision coherence, expressed by sets/equality or anti-joins.
No correlated SELECT/EXISTS/ARRAY over CTEs. The removal/retention inventory must
be explicit; dependency presence is not a coherence or temporal verdict.

**DEC-TA-003-RM1B-SUBJECT-COHERENCE** resolves CONFLICT-TA003-RM1B-002: coherence
is local to the complete subject closure. Incoherence outside it must not disable
all subject reads, an availability risk growing with tenant size. Whole-tenant
UNKNOWN is RM-1c's responsibility. Equivalence is against the unchanged oracle on
an isolated dataset containing only the closure. Independent A stays valid when
B's build_reference becomes incoherent; B and A depending on B become UNKNOWN.
The closure includes all transitive reference/admission and semantic support
members, not merely the immediate root/dependency IDs.

**DEC-TA-003-RM1B-DEPENDENCY-PROJECTION** resolves CONFLICT-TA003-RM1B-003: add
`gov_repo.hub_rm_dependency`, separate from admission `hub_rm_edge`:

```text
HUB_RM_DEPENDENCY
  organisation_id  PK1
  dependent_key    PK2, composite FK (organisation_id, dependent_key) -> HUB_RM_NODE
  required_key     PK3, composite FK (organisation_id, required_key)  -> HUB_RM_NODE
  dependency_kind  PK4, closed oracle-derived vocabulary
  ledger_seq       unique per organisation, same ordered-head allocator
  recorded_at      projection receipt, never source proof
  receipt_basis    LIVE | BACKFILL
  INDEX (organisation_id, required_key)
```

Append-only, UPDATE/DELETE/TRUNCATE guards including owner/replica, postgres owner,
RLS enabled with no policies, no app grants, COMMENT ON all objects. Extend the
existing projection functions by a new successor, never edit RM-1a. LIVE appends
in the same deferred transaction and sorted-head order; changed target versions
rebind incoming current references. No-op digest remains no-op. A locked-source
I2 anti-join checks legacy references before a set-based BACKFILL, with count-only
failure and atomic rollback. Future bulk writes still need set-based projection.

The [closed inventory](../trust-assurance/ta003-rm1b-dependency-inventory-v1.md)
contains every S3C wire-reference path, semantic support branch and auxiliary
hydration reference, with 22 dependency kinds. Admission NEVER queries this new
relation: its independent edges, admitted_by and UNKNOWN propagation stay exactly
the original S3C/RM-1a computation. Tests must demonstrate this separation.

Mandatory completeness gate: for every S3C fixture subject and volume samples
(typical, largest, relationships and mappings), compare exact current populated
wire-member sets to the independent oracle closure, e.g. **29=29**. Retained
physical versions and non-wire operation/event hydration nodes are reported
separately, not counted as additional wire members. Any extra/missing member
fails. The physical traversal restricts scope before time filtering; diagnostic
population verification is not production-reader SQL.

Write-cost acceptance uses the same existing workloads, alternating order and
median of three: human decision extra ≤50 ms; discovery extra
≤max(10% of baseline, 250 ms). A criterion failure stops without tuning/repeating.
RM-1b-dep may be reviewed in its own PR before the subject-reader PR.

After those gates, the one new subject implementation seeds exclusively from
`hub_rm_subject_member (organisation_id, subject_key)` and joins stored admission
and dependency edges by equal keys/organisation. No tenant adjacency or
source-derived UNION ALL branches, no pre-scope time filtering, and no new source
index/schema change. Additive hub_rm_* indexes need COMMENT justification. Before
timing, EXPLAIN ANALYZE/BUFFERS must show touched rows proportional to the closure;
a node touching ≥1,000 rows for a closure around 30 stops. Then full secured
typical/largest at 4k/20k, median3 ≤300 ms and T(20k)/T(4k)≤1.5, equivalence,
forgery-rejecting adapter, exact successor SHA and four CI checks. One new
implementation and measurement; failure stops without a third implementation.
No hosted mutation or deployment is authorised by this addendum.
