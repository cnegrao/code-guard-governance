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

1. **Compute at write time, read precomputed.** Introduce an append-only, per-tenant
   **Hub read model** in `gov_repo`, maintained **in the same transaction** as each
   governed write that affects it, through **triggers on the source tables** so that no
   write path can skip it. Readers become indexed SELECTs filtered by tenant and
   temporal coordinates; no recursive traversal and no integrity re-verification at
   read time.
2. **Integrity is enforced on write.** Node/edge existence is guaranteed by real
   foreign keys inside the read model; coherence violations raise and abort the
   governed write (fail closed). Readers no longer contain dangling-reference checks.
3. **Commit-ordered tenant ledger.** Each projection write takes the next
   `ledger_seq` from a per-organisation ledger head under a row lock, so `ledger_seq`
   order equals commit order within a tenant. This closes the `recorded_at`-visibility
   gap (a row with an earlier `recorded_at` becoming visible after a later one).
   Readers resolve the caller's `recorded_cutoff` to a ledger high-water mark and read
   only `ledger_seq ≤ hwm`.
4. **Prospective temporal receipts only.** A projection row's own `recorded_at` +
   `ledger_seq` is an immutable recording receipt **for that row**. Rows created by the
   one-time backfill of pre-existing history carry `receipt_basis = 'BACKFILL'` and
   **never** count as temporal proof: their components stay UNKNOWN exactly as today.
   Only rows projected live, in the same transaction as the source write, carry
   `receipt_basis = 'LIVE'`. Whether a LIVE receipt is sufficient proof for a specific
   component (profile/technical/execution) is decided per component in a later ADR
   (temporal receipts backlog), not here. Until then, components keep their current
   UNKNOWN outcomes.
5. **Admission is maintained incrementally.** Admission state per node is appended as
   a new version whenever an edge insert changes it; propagation is bounded to the
   affected descendants and is cycle-safe (visited set by key). The set-based recursive
   computation from S3-PERF is used **once**, for the backfill and for the offline
   verifier, never on the hot read path.
6. **Old readers become the oracle.** The current S3C/S3D/S3E implementations are kept
   (renamed, private, no grants) as the reference oracle for differential tests at
   small N, then removed after TA-004 closes.
7. **Capacity guard (interim).** Until each reader is migrated, the current readers get
   a cheap indexed volume pre-check; above a measured node budget they return the
   existing UNKNOWN envelope with reason `CAPACITY_UNVERIFIED` in milliseconds instead
   of running unbounded. The budget is measured (≤ 2 s at the budget), never guessed.

## Logical model (3NF)

```
HUB_RM_LEDGER_HEAD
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
  state_digest     text not null
  ledger_seq       bigint not null
  recorded_at      timestamptz not null     -- projection receipt (own)
  receipt_basis    text not null check in ('LIVE','BACKFILL')
  UNIQUE (organisation_id, ledger_seq)

HUB_RM_EDGE                                  -- admission membership (parent admits child)
  organisation_id  PK1
  parent_key       PK2, FK (organisation_id, parent_key) → HUB_RM_NODE
  child_key        PK3, FK (organisation_id, child_key)  → HUB_RM_NODE
  edge_kind        PK4  text (closed set, mirrors today's admission_edges branches)
  ledger_seq       bigint not null
  recorded_at      timestamptz not null
  receipt_basis    text not null
  INDEX (organisation_id, child_key)

HUB_RM_NODE_ADMISSION                        -- versioned admission state (append-only)
  organisation_id  PK1
  node_key         PK2, FK → HUB_RM_NODE
  ledger_seq       PK3
  admission_state  text not null check in ('PROVEN','UNKNOWN')
  reason_code      text
  INDEX (organisation_id, node_key, ledger_seq DESC)

HUB_RM_SUBJECT_MEMBER                        -- which nodes belong to which Hub subject
  organisation_id  PK1
  subject_key      PK2  (canonical object / relationship / agent version)
  node_key         PK3, FK → HUB_RM_NODE
  ledger_seq       bigint not null
  INDEX (organisation_id, node_key)
```

Every table: append-only (UPDATE/DELETE revoked from every role and blocked by
trigger), RLS enabled with no policies (reachable only through the SECURITY DEFINER
readers and the projection functions), owner postgres, no grants to anon /
authenticated / service_role.

Read path (per reader): resolve `hwm` from `recorded_cutoff` → select members of the
requested subjects with `ledger_seq ≤ hwm` → latest admission per node with
`ledger_seq ≤ hwm` (index-only) → assemble the unchanged payload and digests. Cost:
O(rows returned · log N).

## Consequences

- Read latency becomes proportional to the answer size, not to tenant size.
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
- **RM-1** Ledger head, NODE, EDGE, NODE_ADMISSION, SUBJECT_MEMBER; projection triggers
  for the S3C sources; backfill; S3C reader on the read model; differential vs oracle;
  volume acceptance.
- **RM-2** S3D sources and reader. **RM-3** S3E sources and reader.
- **S3F (redo)** M17 risk reader directly on the read model.

Acceptance for RM-1..RM-3 (local PG17, admitted fixtures, median of 3, full wrapper):
20,000 keys ≤ 2 s; 4,000 keys ≤ 0.5 s; T(20k)/T(4k) ≤ 6; byte-identical payloads vs the
oracle on all existing fixtures (except resolver-derived digests, listed explicitly);
static guard forbidding correlated `EXISTS`/`ARRAY(SELECT …)` over CTEs in any reader.

## Resolved points

1. Projection mechanism: **triggers on the source tables** (owner decision, 2026-12-14).
2. Node budget for the RM-0 capacity guard: measured in RM-0 (≤ 2 s at the budget).
