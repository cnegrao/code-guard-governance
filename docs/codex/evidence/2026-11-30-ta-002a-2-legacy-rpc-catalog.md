# TA-002a-2 — LX03 canonical database containment

Date: 2026-11-30, America/Sao_Paulo. Executor: Codex. Decision: Carlos/Claude authorization supplied by Carlos on 2026-11-30.
Repository: `cnegrao/code-guard-governance`. Branch/worktree: `ta-002a-2-revoke-legacy-rpcs` / `.worktrees/ta-002a-2-revoke-legacy-rpcs`.
Base: `main@6bfbc570826190d77e38ca705f1fc9c4652f8cb9`, after merged [PR #104](https://github.com/cnegrao/code-guard-governance/pull/104). Existing checkout/worktrees preserved.

## Authorized contract and inventory

The initial repository-only inventory stopped: the original two-existing-functions premise does not match the canonical catalog. Carlos explicitly resolved that STOP: **no migration**, preserve the M16 service-role capability, test denial for the agent RPC and absence/quarantine for the coding RPC. Tests, additive evidence/status, commit, push and an open PR are authorized; no merge, hosted/TEST operation or deploy.

| Identity | Creation and historical privileges | Canonical M16 disposition |
| --- | --- | --- |
| `gov_repo.agent_semantic_search(vector,uuid,character varying,integer,numeric)` | `20260818004146_agent_registry_graph_part_4_fixed_total_gaps_order.sql:1`: SQL SECURITY DEFINER, vector(1536). `20260818004156_agent_registry_graph_part_5.sql:4`: EXECUTE to service_role/authenticated; no PUBLIC revoke in the creation. `20260818013113_grant_service_role_gov_repo_access.sql:4,7` also supplies broad service-role routine privileges/defaults at its historical horizon. | `20260930160000_m16_s1b2r1_definer_capability_surface_v1.sql:324–326,343`: revoke ALL from PUBLIC/anon/authenticated/service_role, grant EXECUTE only to service_role, pin search_path and transfer ownership to NOLOGIN `govia_legacy_read_executor`. Postflight requires the exact identity/body/owner/config and service_role-only application EXECUTE. |
| `gov_repo.coding_memory_search(uuid,vector,integer,double precision)` | **No canonical migration creates it.** Only tracked SQL definition: noncanonical `apps/dashboard/supabase-setup-8.2.sql:113`, PL/pgSQL SECURITY DEFINER at line 129. That script has no explicit routine GRANT/REVOKE; no effective hosted ACL is inferred. | M16 preflight `20260930160000_m16_s1b2r1_definer_capability_surface_v1.sql:62–65` rejects any overload as NONCANONICAL_TARGET_DRIFT; postflight lines 509–514 rejects presence as NONCANONICAL_GOVERNANCE_ROOT_CONFLICT. Zero overloads in the canonical catalog. |

Symbol search across tracked canonical SQL and runtime sources found no function, view, trigger or job invoking either RPC. Other references are definitions/ACLs, catalog guards, fixtures, tests and documentary evidence. PR #104 removed both application call sites and their three transitive paths. The noncanonical setup script remains quarantined and unchanged. Repository search does not certify out-of-repository/dynamically constructed hosted dependencies. The technical owner and service_role are preserved; arbitrary privileged use of the legacy agent body is not certified safe.

Preflight PASS: **134 historical migration paths** unchanged across repository roots, tree digest `1c4e42d4dfb1a1c121b50a5606bf8c13631dfbc2384537d3b0db64be9ab57d83`. **112 files** belong to the canonical `supabase/migrations` replay; quarantined roots are never applied. The immutable 109-file M3 checkpoint and its three exact admitted successors are reused, not regenerated. Operational target: 90 active minutes, informative; measured active time unavailable. Earlier STOP handoff remains in ignored artifacts, superseded only by Carlos's revised contract.

## Verification

New tests: `apps/dashboard/tests/postgres-m16/ta-002a-2-legacy-rpc-{catalog,static}.test.ts`. The existing `.github/workflows/m16-postgres17-security.yml` wildcard discovers both; no workflow/configuration change.

| Check | Result |
| --- | --- |
| Pristine replay of all 112 canonical migrations, original bytes and exact timestamp order, as NOSUPERUSER postgres; real PostgreSQL 17.11 / pgvector 0.8.7, HNSW present | PASS |
| Final catalog: exactly one agent RPC, original SECURITY DEFINER/technical owner, no PUBLIC EXECUTE; effective anon/authenticated false, service_role true | PASS |
| Real anon/authenticated sessions call agent RPC and receive SQLSTATE 42501, permission denied for that function | PASS |
| Real service_role call returns a seeded agent/embedding result | PASS |
| Coding RPC: zero overloads; calls as postgres/service_role/anon/authenticated receive SQLSTATE 42883, undefined_function | PASS |
| Unchanged full M16 R1 postflight passes at its historical horizon; injected coding invoker/definer rejected, rollback removes them, baseline passes again | PASS |
| Static authority contract preserves the hash-pinned chain and rejects ten hostile new-migration examples, each appended and backdated | PASS |

Focused: **15 tests PASS** (4 PG17 including nested cases, 11 static), logs `.artifacts/agent/eba63252-5c7e-4d4b-a8ea-374e992fd6c7-{0,1}.log`. The static check uses existing closed migration admission rather than parsing arbitrary SQL: no unapproved successor can enter the chain. Negatives cover coding direct/quoted/dynamic creation; grants to each exposed role; schema-wide function/routine grants; PUBLIC defaults; service-role membership inheritance. Future legitimate migrations still require explicit owner admission under the existing contract; no exception is added here.

Negative M16 DDL uses a **separate historical disposable cluster**: rolled-back CREATE still consumes OIDs, and later machine attestations embed them in a frozen routine body. Mixing negative DDL into pristine replay caused SR1 fingerprint rejection. Isolating it preserves historical checks and the pristine fingerprint; no guard, migration, role policy or catalog fixture was weakened.

Attempt history: first focused run exposed a too-narrow rejection matcher (CLOSED_SURFACE precedes noncanonical rejection for a definer) and historical-only `migrate()` allowlist. Second run exposed OID contamination. A clean diagnostic replay matched all 424 pre-SR1 records; adding negative DDL isolated the sole changed body to `machine_role_safe_v1`. Corrected focused run passed. An ignored diagnostic `.ts` initially failed CommonJS loading before starting PostgreSQL; `.mts` resolved it. Failed attempts remain in append-only logs and are not final acceptance results.

Integration: **54 existing tests PASS**: 13 M16 definer postflight controls, 4 noncanonical-root/ledger authority contracts, 37 migration-chain contracts. Logs `.artifacts/agent/05785ab4-a6b0-4dbe-ba78-8eddcfc384e5-{0,1,2}.log`. This is the single selected integration run, not a repeated full regression. New-test inputs have not changed since focused PASS; the subsequent delta is documentation only. No application source changed; dashboard typecheck/build and full application regression are not applicable. CI is independently evaluated on the published PR HEAD; local success is not CI success.

Final closure: exact seven-file scope, all 134 historical migration paths intact, no SQL/configuration/runtime delta, TS syntax and local evidence links/status verified. The final runner's evidence/status case passed; its scope reporter incorrectly used trim() on porcelain Git output, dropping the first filename character. The ignored reporter was corrected to trimEnd(); only that scope case was then executed externally and passed. The final profile and passing evidence case were not rerun; database/static regression was not repeated. Original final attempt log `.artifacts/agent/c52054c6-d891-4e6f-b958-53bfc22fdfd5-0.log` is preserved. `git diff --check` PASS. Single local delta inspection completed without a production-scope finding. GitHub connector initialization failed; publication uses the authenticated CLI fallback.

## Scope and handoff

[Additive status v3](../../trust-assurance/lx03-graph-search-talk-containment-status-v3.json) succeeds v2 without changing it. B1/B2 application containment is from PR #104. This slice verifies the existing canonical database boundary locally and supplies its CI gate: exposed-role agent denial and coding absence/quarantine. **Hosted TEST: NOT_EVIDENCED**, pending separately authorized read-only verification. No hosted database was accessed or changed.

Migration/database production delta **0**; no new production grants, DROP, provider/Voyage, SR2/A4, migration application to TEST, deployment or merge. Original graph/search/answer-authority and remaining C3 gates stay open; LX03 overall NEEDS_CONTAINMENT, S1B/TA-002/M17.5 OPEN, A4 BLOCKED, Talk semantic parity NOT_ACHIEVED, TA-002b NOT_STARTED; readiness and M18 HOLD remain. No service_role retirement or semantic cutover is claimed.

Next action: review the published test/evidence PR and its CI; no merge by Codex. TEST verification remains a separate read-only authorization.
