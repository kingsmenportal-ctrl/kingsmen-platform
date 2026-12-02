# Kingsmen Implementation Progress — 2 December 2026

## Change delivered in this branch

- Added `scripts/staging/kingsmen-read-only-launch-inventory.sql`, a SELECT-only inventory report for launch-critical counts, RLS tables lacking policies, and direct browser grants on finance/CAO tables.
- Added `scripts/staging/test-kingsmen-read-only-launch-inventory.mjs` to enforce the report's read-only shape and required metrics.
- Wired the validator into the root `npm test` script.

## Evidence boundaries

- The SQL report has not been executed by this branch's CI against the live Supabase project. Run it only against the intended project with an auditor/read-only role and attach its JSON result to the release evidence.
- This change makes no database changes and does not close any live security finding by itself.
- It does not establish verified-open opportunities, candidate Auth identity linkage, candidate-to-application end-to-end completion, payment-provider verification, email delivery, backup/restore, or deployment.
- No migration was applied and no deployment was performed by this change.

## Progress accounting

| Measure | Current value | Meaning |
|---|---:|---|
| Inventory query and contract validator added | 100% of this PR scope | Code written; CI and review still required |
| Live launch gates closed | 0/13 (0%) | No gate is marked closed without fresh evidence |
| Candidate signup-to-application E2E verified | 0% evidenced | Still blocked pending isolated A/B test and real staging proof |
| Production/staging deployment verified by this change | 0% | No deployment attempted |

## Next required sequence

1. Run CI and obtain independent review from `ndabenhlemvelo-arch`.
2. Execute the SELECT-only inventory against staging and reconcile every result with the launch tracker.
3. Build isolated Candidate A/B profile, document, application and CAO authorization tests.
4. Fix and test security gaps in reviewed migrations; apply only after explicit staging-change authorization and rollback planning.
5. Prove six-path verified-open catalogue, unified application lifecycle, document vault, payment sandbox, email outbox, and role isolation end to end.
6. Complete backup/restore and deployable build checks, then deploy only with verified deployment evidence.

The overall completion percentage remains unassigned until a weighted, evidence-backed denominator is approved. A code artifact or passing unit test is not equivalent to a working platform.
