# N21 Candidate Weekly Plan — Progress Report

**Report date:** 2026-12-18  
**GitHub issue:** https://github.com/kingsmenportal-ctrl/kingsmen-platform/issues/370  
**Pull request:** https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/371  
**Implementation branch:** `feat/n21-candidate-weekly-plan`  
**Current source head:** `46e965fd45ac9873a7f032f669f98513a39053dc`

## Status summary

- **Feature source implementation:** approximately 80% — route, candidate dashboard link, weekly fallback task list, progress UI, Supabase REST persistence flow, RLS migration, contract validator and docs are present in the PR.
- **Release completion:** approximately 35% — source changes are submitted; final CI, migration application, authenticated runtime and deployment evidence are not complete.
- **Overall feature readiness:** approximately 55% — weighted estimate, not a claim of deployment or verified runtime behavior.

## Completed and recorded

1. Opened issue #370 to track scope, trust rules and blockers.
2. Created branch `feat/n21-candidate-weekly-plan`.
3. Added `/candidate/weekly-plan` with seven fallback weekly actions and completion progress.
4. Added dashboard navigation to Weekly Plan.
5. Added migration `db/migrations/0054_n21_candidate_weekly_plan.sql` with authenticated-owner RLS policies and grants.
6. Added `scripts/validators/validate-n21-candidate-weekly-plan.mjs` to the root test command.
7. Added implementation/release documentation.
8. Opened PR #371 and recorded source-level evidence in the Notion Kingsmen Test & Evidence Register.

## Verification observed so far

- Focused repository tests: **passed** in GitHub Actions run 1008 at the time checked.
- API build: **passed** in that run.
- Web build: **in progress** at the last check; final result not yet verified.
- Jarvis Live Runtime workflow: **passed** for its validation job; this is not proof of Weekly Plan runtime.
- Main branch-protection evidence workflow: **failed** because the existing dedicated read-only token could not verify branch protection. This is an existing repository release gate, not evidence that the Weekly Plan code itself failed.
- Supabase SQL/migration access: **blocked** by PostgreSQL authentication error `28P01`. The migration has not been applied.

## Remaining work

1. Confirm final CI on the latest PR head, including web build.
2. Reconcile the migration filename/version against the actual deployed migration ledger after Supabase access is restored.
3. Apply the migration only after review and confirm table, grants and RLS policies in the target staging project.
4. Run authenticated Candidate A/B isolation tests.
5. Verify plan creation, check-off persistence, refresh/reload and re-login for the same candidate.
6. Verify failed/expired sessions and denied cross-candidate access.
7. Implement and verify proactive Sunday scheduling/reminders using the existing supported scheduler and notification route. The current implementation creates the plan lazily on first visit during the week; it does not yet send a Sunday reminder.
8. Merge only after required reviews and checks pass.
9. Deploy to staging, smoke-test the deployed commit, and capture runtime evidence before describing it as released.

## Trust boundary

A checked task records candidate-reported progress only. It does not prove application submission, provider receipt or provider decision. No admission, funding, placement, employment or success is guaranteed. No staging or production deployment is claimed in this report.
