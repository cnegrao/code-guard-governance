# TA-003-S3D — technical / execution field read evidence

Base `89f08856c5566a456222b87d6ad5338ce8bd0f66`, after PR #123. New clean worktree
`.worktrees/ta-003-s3d-technical-execution`, branch `ta-003-s3d-technical-execution`.
Preflight PASS: 138 historical migrations, baseline digest
`0a141480966fc2579a0afe1ec3b2fc5248a95e692af559061922ca3347767616`.
Session `e92674d2-5883-4ec0-a52b-cc5083112f93`, informative 90-minute active-work
target. Platform active-working time unavailable; waiting time is not substituted.

The initial scope STOP was resolved by Carlos: cover existing R-TECHNICAL
DATA_ASSET/DATA_ELEMENT and R-EXECUTION AGENT_VERSION, reusing S3C for profiles.
No implementation preceded that clarification. The original worktree's unrelated
changes remain untouched.

## Candidate and limitations

One new migration creates only `hub_read_tenant_fields_v1`; no historical
migration changes. The new trusted adapter is in assurance-hub-contracts, with a
separate typed field-lineage validator. The S3C V2 graph is reused in the same
SELECT, not by composing independent RPCs. All seven component axes and every
admission path are retained. The historical S3C review FAIL/B1 correction is not
reopened or erased. No M16/M17 routine/config/ACL, table/default privilege or role
membership changes are permitted or observed by the PG catalog comparison.

[Component → temporal proof and exact function/grant table](../../trust-assurance/ta003-s3d-tenant-fields-read-v1.md).
The new TECHNICAL and EXECUTION components remain UNKNOWN/complete=false because
their sources lack own immutable dual-time/member-history proof. Original scalar
dates are diagnostic metadata only. Empty never becomes green. No private receipt
access or new permission is used. Current execution source currency and a separate
execution review record remain unproven; neither is synthesized.

## Predicate → test

PG tests below are named subtests in
`apps/dashboard/tests/postgres-m16/ta003-s3d-technical-execution.test.ts`.

| Predicate | Test |
|---|---|
| One new routine, exact service_role EXECUTE; historical routines/relations/defaults/members unchanged | PG catalog comparison before/after; `exact ACL/catalog preservation…`; `ta003-s3d-contract.test.ts` |
| DATA_ASSET/DATA_ELEMENT technical fields; AGENT_VERSION execution; exact typed mapping and parent | `exact ACL/catalog preservation; both typed field domains and same snapshot closure…` |
| Forged, revoked, expired or foreign principal reveals no existence/count | `forged revoked expired and cross-organisation principals deny…` |
| READ COMMITTED; final principal revalidation | `READ COMMITTED only; current principal is revalidated after lock wait and session expiry` |
| Initial lock timeout denial differs from authorized-source failure UNKNOWN | `initial eligibility timeout denies; authorized source timeout is UNKNOWN without rows` |
| All dependency reads share a single instruction snapshot | `one statement race never tears field/support membership across internal pages`; static one-SELECT guard |
| Late technical record/junction or execution fact is UNKNOWN/null and component incomplete | `late technical junction and execution fact after cutoff cannot become complete or borrow parent timestamps` |
| Immutable old policy/decision/state versions stay explicit; post-cutoff new versions never become latest/as-of facts | `all immutable policy/decision/state versions remain exact; post-cutoff versions are diagnostics UNKNOWN, never latest` |
| A proved alternative admission cannot hide an UNKNOWN path | Late-junction test checks the candidate with a separate proved identity path remains admission UNKNOWN |
| Rehashed temporal/admission/component/source/policy tampering and partial pages release no records | `adapter rejects rehashed temporal/admission/component/policy/decision/source tampering and every partial page` |
| Every new tenant-bearing join rejects foreign references even if FKs/immutability are bypassed by hostile bootstrap fixtures | `every new tenant join rejects a valid foreign identity…`: 33 scenarios, injection existence asserted |
| Empty retains UNKNOWN/HOLD; transport/query/augmented-denial failure cannot become absence | Empty PG estate; `S3D: transport failure and augmented denial never disclose members or existence` |
| Only exact successor name/hash/order accepted; every frozen predecessor preserved | Three `S3D successor` cases in `m17-migration-chain-contract.test.ts`: edit, omit, duplicate, reorder, rename, unknown append, nonfile, missing bytes, regenerated fixture / extended horizon |

The hostile fixture bypasses are confined to disposable test clusters. No
production routine is replaced or stubbed. Normal RPC calls use real service_role;
the migration runs as the non-superuser postgres owner. Existing PG17/pgvector
binaries and repository harness are reused; no dependencies added.

## Attempts and verification

Focused tests first exposed fixture defects (separate implicit transactions gave
different now() coordinates; an all-row hostile update collided with an unrelated
unique constraint). Fixtures now group decision/state writes in one transaction
and inject one row. A subsequent valid-wire contraproof exposed a real orphan-root
omission: a foreign target could disappear at an inner join. The new RPC explicitly
rejects invalid tenant-bearing roots before release. Its focused PG suite then
passed, including all 20 hostile join cases.

Integration initially passed all six global typechecks and the new static contract.
The chain's in-memory S3D counterexamples passed; its real-directory test caught
the current suffix entry still directly selecting the historical B1 validator.
That entry now selects only the exact S3D successor, keeping all frozen historical
validators unchanged. Remaining integration and final results are recorded below.

No repeated full-regression or independent review-of-review loop. Independent
adversarial review is PENDING; this implementation's verification is not that
review. PR is authorized open only, without merge. S3 OPEN/NOT_READY, S3E–H not
started, S3G composition pending; M17.5 OPEN, TA-004 blocked, readiness/M18 HOLD,
A4 BLOCKED and external exposure NO-GO remain. No TEST/PRD/hosted or deployment.


## Final local verification — 2026-12-08

Final run `90346203-123f-46ab-b95e-eeb50b94af90`: all eight commands PASS. **195 distinct selected tests PASS**, zero failures/skips: Hub 33; contratos S3A–D 12; cadeia 55; PG17 S3A–D 47; elegibilidade M16 33; ACL 4; probes legados 11. The PG17 S3D parent plus nine subtests reports 10 tests and contains 33 hostile foreign owner/target scenarios. Temporary PG clusters stopped/removed.

- packages/assurance-hub-contracts:test: 33 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-1.log`.
- apps/dashboard/tests/ta003-s3a-contract.test.ts, apps/dashboard/tests/ta003-s3b-contract.test.ts, apps/dashboard/tests/ta003-s3c-b1-contract.test.ts, apps/dashboard/tests/ta003-s3c-contract.test.ts, apps/dashboard/tests/ta003-s3d-contract.test.ts: 12 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-2.log`.
- apps/dashboard/tests/m17-migration-chain-contract.test.ts: 55 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-3.log`.
- apps/dashboard/tests/postgres-m16/ta003-s3a-tenant-inventory.test.ts, apps/dashboard/tests/postgres-m16/ta003-s3b-identity-lookup.test.ts, apps/dashboard/tests/postgres-m16/ta003-s3c-evidence-profiles.test.ts, apps/dashboard/tests/postgres-m16/ta003-s3d-technical-execution.test.ts: 47 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-4.log`.
- apps/dashboard/tests/postgres-m16/transactional-eligibility.test.ts: 33 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-5.log`.
- apps/dashboard/tests/postgres-m16/l14-read-projection-acl.test.ts: 4 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-6.log`.
- apps/dashboard/tests/postgres-m16/ta-002a-2-legacy-rpc-static.test.ts: 11 PASS; `.artifacts/agent/90346203-123f-46ab-b95e-eeb50b94af90-7.log`.

All six global typechecks passed in integration; final dashboard typecheck passed. Isolated synthetic build PASS in 50.315 s, exit 0; inherited application credentials excluded. The first final attempt stopped at typecheck before PG (TS7022 in the newly added version test); an explicit TenantFieldsMember annotation corrected inference without a runtime change. No repeated full regression was executed. Final source migration/static/chain evidence includes the staged successor.

Four CI checks on the final published HEAD will be recorded in PR/handoff without a later commit moving that HEAD. Independent adversarial review remains PENDING; no merge/hosted/deploy.
