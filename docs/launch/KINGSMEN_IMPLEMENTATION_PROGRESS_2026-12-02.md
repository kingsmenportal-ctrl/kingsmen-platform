# Kingsmen Implementation Progress — 2 December 2026

## Change delivered in this branch

- Added `scripts/staging/kingsmen-read-only-launch-inventory.sql`, a SELECT-only inventory report for launch-critical counts, RLS tables lacking policies, and direct browser grants on finance/CAO tables.
- Added `scripts/staging/test-kingsmen-read-only-launch-inventory.mjs` to enforce the report's read-only shape and required metrics.
- Wired the validator into the root `npm test` script.

## Evidence boundaries

- The SELECT-only report was executed against Supabase staging project `euhubhhnumtibbyufghm` on 2026-12-02 at 14:19:00 UTC (expanded security metadata capture; first row-count capture at 14:16:56 UTC). Output was inspected; no writes were performed. The execution used the connected database role `postgres`, so the next run should use a dedicated read-only/auditor role if available.
- This change makes no database changes and does not close any live security finding by itself. The staging inventory is now executed read-only, but this evidence does not close the findings.
- It does not establish verified-open opportunities, candidate Auth identity linkage, candidate-to-application end-to-end completion, payment-provider verification, email delivery, backup/restore, or deployment.
- No migration was applied and no deployment was performed by this change.

## Read-only staging capture (2026-12-02 14:16:56 UTC)\n\n- Public base tables: 230\n- RLS-enabled public tables without policies: 17; follow-up grant inspection confirmed none of these 17 tables has direct `PUBLIC`, `anon`, or `authenticated` table grants, so they are currently service-only rather than browser-exposed\n- Direct browser privilege rows on the six finance/CAO tables: 84 in the initial capture; after staging hardening migration `20261202143936`, follow-up verification returned 0 direct grants to `anon`/`authenticated` on all six tables\n- Public-schema SECURITY DEFINER functions: 35 total; 6 executable by `authenticated` (the six reviewed CAO/application functions have auth/identity or reviewer checks in their current definitions)\n- Candidate-core policies: 20 across the seven inspected tables; 2 apply to the `public` role, including guarded backend/private-document policies; policies still require runtime role-isolation tests\n- Candidates 2 (both synthetic isolation fixtures); `candidate_profiles` rows 2 (both LOW-confidence, not operator-verified); canonical `candidate_master_profiles` rows 0; verified Auth-candidate links 0; applications 2; private documents 0\n- Route categories 10; providers 120; programmes 14 (not verified-open evidence)\n- Candidate communications 0; finance orders 0; finance payments 0; Airtable outbox 0\n\n
## Post-hardening security verification (2026-12-02)

- Applied staging migration `20261202143936` (`candidate_finance_cao_privilege_hardening_20261202`) to revoke direct browser grants from the six finance/CAO tables. Follow-up query of `information_schema.role_table_grants` returned no `anon` or `authenticated` grants on those six tables.
- Follow-up inspection of all 17 RLS-enabled tables without policies returned no direct grants to `PUBLIC`, `anon`, or `authenticated`. Do not add permissive policies merely to clear the advisor warning; first determine whether a table is intentionally service-only. Runtime role tests and owner/function checks remain required.
- The six authenticated-callable SECURITY DEFINER candidate/application functions were inspected: CAO read/write functions check the authenticated identity link and candidate ownership; application preparation functions resolve the current authenticated candidate; outcome recording requires an active application reviewer/admin role. This is definition-level evidence only, not a substitute for Candidate A/B runtime isolation tests.
- The security migration is being reconciled in PR #363 so the repository filename/version matches the applied staging migration. This staging change does not constitute a full release or production deployment.
- Supabase Auth leaked-password protection remains disabled in the current security-advisor capture. This is still a release blocker; it is an Auth project setting, not something the SQL privilege migration changes, and must be enabled and verified through the authorized Supabase Auth settings surface.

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
