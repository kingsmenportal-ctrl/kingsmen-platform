# Kingsmen Completion Tracker — 2026-12-02

## Executive status

**Release status: BLOCKED — not deployable to public candidates yet.** This tracker separates code foundations from runtime proof. It must be updated whenever a gate is verified; code presence alone never counts as a passed live gate.

**Backend doctrine:** minimize the backend. Keep one production system of record, one candidate-facing app, and only the smallest set of data domains needed to support it. Do not create another service, database, table, queue, or abstraction unless a named product capability or security boundary requires it. Supabase remains the production identity/RLS/storage/Edge Function authority for the existing staging project. Neon is authorized for isolated compatibility, integration tests, and—if it demonstrably reduces delivery risk—an explicitly designed alternative test deployment. Do not silently split candidate truth across Supabase and Neon. A second production database requires a documented decision, a single source-of-truth contract, migration/backup/restore proof, cost check, and founder approval of the final architecture.

**Safety constraints:** no paid resources; no live database writes unless separately authorized for the specific change; no fake candidate identities in real Auth; use synthetic candidates in isolated tests; no provider submissions or payments without required authorization; no claim of deploy/restore/approval without direct evidence.

## Progress scorecard

These percentages use explicit denominators and are not a claim that all feature work is complete.

| Measure | Current result | Meaning |
|---|---:|---|
| Launch-gate inventory documented | 13/13 = 100% | All launch gates listed in the current launch manifest are accounted for. |
| Launch gates fully closed | 0/13 = 0% | The launch manifest marks the API runtime as foundation-built, but none of the 13 gates has evidence sufficient to declare the overall release gate closed. |
| Runtime evidence gates pending | 12/13 = 92% | Twelve gates still need staging/provider/operational evidence or approval. |
| PR review evidence | PRs #361, #362, #363, #366 and #369 have scoped approvals from `ndabenhlemvelo-arch`; PRs #360, #364, #367 and #368 have changes requested | Approval, merge, staging proof and release closure are separate states. |
| Public candidate journey end-to-end verified | 0% verified in available live evidence | Signup/profile/application/document/payment journeys have not been demonstrated end-to-end against staging. |
| Public launch | BLOCKED | The repository launch manifest and live staging audit both contain unresolved gates. |

**Why this differs from a generic “implementation %”:** source code, isolated tests, runtime configuration, external-provider proof, and founder approval are different completion states. Combining them into one inflated number hides blockers. Until feature-level E2E is run, the product implementation percentage is **not yet reliably measurable**; do not report a guessed 60–90% as fact.

## Confirmed baseline and evidence

- The repository already contains a launch-readiness manifest, validator, API runtime, web-to-backend boundary, source-level security/payment/backup/communications/legal/observability proof commands, and final evidence collection workflow.
- The launch manifest contains 13 gates. Current statuses are:
  1. Branch protection — foundation exists; GitHub application/evidence pending.
  2. API runtime — foundation built; staging runtime proof still required.
  3. Truth Vault persistence — staging proof pending.
  4. Tenant security/RLS — staging role-isolation proof pending.
  5. Web/backend boundary — staging smoke proof pending.
  6. PayFast — real provider sandbox evidence pending.
  7. Backup/restore — real isolated restore drill pending.
  8. Secrets wiring — masked runtime proof pending.
  9. Communications — provider staging proof pending.
  10. Observability/incident handling — staging proof pending.
  11. Legal/privacy/consent/terms/refund — publication and review proof pending.
  12. Staging runtime proof pack — capture/review pending.
  13. Final assembly evidence — capture/review/founder approval pending.
- Read-only Supabase staging audit previously found: 230 public tables, 17 RLS-enabled tables without policies, six SECURITY DEFINER functions executable by authenticated users, direct browser grants on finance/CAO-related tables, zero verified candidate/Auth identity links, zero candidate profile rows, zero private-document rows, and zero qualifying verified/open opportunities in the checked read model. These are historical audit findings, not a claim that a fresh audit ran on this commit.
- Supabase-specific Auth, RLS, Storage policies, Edge Function deployment/configuration, and provider webhook checks must remain in Supabase. A Neon PostgreSQL test passing does not prove Supabase runtime correctness.
- The Neon project is an isolated test surface, not a verified restoration of the source database. A temporary test-role membership was previously granted to run an integration test; cleanup remains unresolved because managed-role privileges blocked revocation. Do not use this Neon branch for production candidate data until an administrator verifies/removes that grant and records evidence.
- PRs: [#360 Phase 5](https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/360), [#361 Phase 6](https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/361), [#362 Phase 7 outbox](https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/362), [#363 finance/CAO direct-grant hardening](https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/363). At the latest check, all remained open/unmerged. #363 has a scoped approval and its finance/CAO direct-grant migration was separately applied and verified on staging; this does not mean the PR is merged or the overall release gate is closed.

## Product finish line

The candidate-facing product is complete only when a real test candidate can:

1. Register/sign in using Supabase Auth, with verified and recoverable identity.
2. Save, reload, and re-open their profile across sessions; complete consent and required profile fields.
3. Browse all six pathways in Kingsmen: Higher Education, TVET, SETA programmes/learnerships, Internships, Apprenticeships, and Employment. Only opportunities with official source evidence, eligibility, deadline/freshness, and verified open status may be labelled open.
4. Start and save one unified Kingsmen application, with pathway-specific fields and CAO programme choices represented as child records under the parent application.
5. Upload PDF/JPEG/PNG documents up to 10 MiB to private storage; verify ownership, checksum, reviewer workflow, and expiring private access links.
6. Track application status, reminders, messages, and updates without confusing prepared, candidate-reported submitted, provider-confirmed receipt, and provider decision.
7. Use the plan/catalogue and sandbox payment flow with server-authoritative prices and idempotent verified settlement; live payments remain disabled until provider proof and approval.
8. Be isolated from every other candidate's profile, applications, documents, communications, and finance records.
9. See honest failures when a required adapter, verified data, provider authorization, or service is unavailable. No fabricated “ready”, “submitted”, “paid”, or “delivered” states.

## Minimal backend target

Keep the following domains only where existing schema and code cannot safely cover the requirement:

- **Identity and candidate profile:** Supabase Auth plus verified Auth-to-candidate link and one canonical profile model.
- **Verified opportunity read model:** source authority/evidence, provider/programme/opportunity status, deadline, eligibility, freshness. Seeded/unverified data must not appear as verified-open.
- **Unified application engine:** one parent application model with pathway-specific structured details and CAO child choices; strict ownership and status history.
- **Private document vault:** private Storage bucket, metadata/checksum, identity/review decisions, short-lived signed URLs.
- **Finance and entitlement:** canonical plan catalog, orders/invoices/payment intents/payments, audited refunds; browser access only through ownership-enforcing RPCs.
- **Communication outbox/inbox:** only if required for reliable email-first candidate notifications; WhatsApp urgent-only and SMS backup-only. One durable queue, not parallel queues.
- **Operational evidence/audit:** bounded jobs/outbox, audit/evidence ledger, health and dead-letter reporting where needed to make outcomes traceable.

**Do not add a new database just because Neon is available.** Reuse the existing Supabase project for production candidate truth. Keep Neon as a disposable test target unless a documented architecture comparison proves a concrete advantage and founder approval explicitly selects it.

## Build order and exit criteria

### P0 — Establish a trustworthy baseline
- Re-run read-only schema, grants, RLS-policy, function-privilege, Storage bucket/policy, Edge Function, Auth-link, profile, opportunity, and payment audit.
- Produce one machine-readable inventory: tables/views, ownership, data classification, RLS, policies, grants, function callers, frontend consumers, migration owner, and live/staging status.
- Reconcile proposed migrations against actual staging objects before applying anything. No blind `CREATE TABLE IF NOT EXISTS` assumption for incompatible existing schemas.
- Resolve the Neon temporary role membership with an authorized Neon administrator; do not conceal it.

**Exit:** baseline report committed, all blockers assigned, no unexplained schema assumptions.

### P1 — Close the smallest critical security gaps
- PR #363 has a recorded scoped approval from `ndabenhlemvelo-arch`; its direct-grant hardening migration was applied and verified on staging with focused regression CI passing. Keep unrelated migrations gated on their own preflight, approval and restore evidence.
- Reduce direct grants on finance/CAO and other sensitive tables; verify SECURITY DEFINER ownership, search_path, EXECUTE grants, and candidate ownership.
- Resolve the 17 policyless RLS tables by either justified deny-by-default policies or restricted grants; do not add broad permissive policies just to clear the count.
- Enable leaked-password protection after verifying supported Supabase project configuration and documenting the change.
- Reconcile duplicate Storage policies and bucket MIME rules; preserve the active private-document function and its verified identity helper.

**Exit:** Candidate A/B isolation tests pass in PostgreSQL test and Supabase staging; anonymous, authenticated, operator, founder and service contexts are tested separately.

### P2 — Finish candidate identity and core frontend
- Implement and verify signup/sign-in/recovery through existing Supabase Auth; create synthetic Candidate A/B only in isolated tests.
- Implement verified identity-linking and profile save/reload/re-login.
- Replace any memory-only API persistence on candidate-critical paths with the canonical Supabase/PostgreSQL Truth Vault; do not permit split-brain writes.
- Connect the existing frontend to real, typed API/read-model contracts and meaningful loading/empty/error states.

**Exit:** Playwright E2E demonstrates signup, session persistence, profile persistence, logout/login and cross-candidate denial on staging.

### P3 — Complete the opportunity and application engine
- Populate/validate the opportunity catalogue from official evidence sources, with source timestamps, eligibility, deadlines, and explicit verified/provisional/cancelled/lapsed/unresolved statuses.
- Make all six pathway pages use one reusable catalogue and application engine.
- Add autosave/resume, parent/child CAO choices, status transitions and audited timeline. Enforce “prepared is not submitted”; never claim provider submission without authorized integration and evidence.
- Keep plan entitlements limited to application volume/managed-service capacity, not access to the full opportunity catalogue.

**Exit:** automated tests cover all six pathways, eligibility and expiry, draft/resume, CAO child choices, status history, and honest unavailable states.

### P4 — Documents, finance and notifications
- Test private PDF/JPEG/PNG upload up to 10 MiB, SHA-256, signed-link expiry, reviewer decisions, ownership, and denial across candidates.
- Complete finance RPC and sandbox ITN replay/amount/currency/reference/signature tests; live payments remain off.
- Complete email outbox retries, opt-out and bounce/complaint suppression; provider sends require configuration and explicit approval.

**Exit:** staging evidence pack includes security, document, payment and communications proofs; no external real-world action is implied by simulated tests.

### P5 — Runtime proof and deployable release
- Build and run API/web from clean install; verify required env vars by masked health checks.
- Apply only approved migrations to staging after preflight and backup/restore evidence.
- Run Playwright end-to-end and smoke checks on the actual staging URL.
- Verify main branch protection and required checks; get the requested `ndabenhlemvelo-arch` review recorded.
- Capture backup/restore, observability, legal/privacy, provider sandbox, staging runtime and final assembly evidence. Founder sign-off remains required.

**Exit:** every launch gate has accepted evidence; launch validator passes; the actual deployment URL and build commit are recorded and verified. Until then public launch stays blocked.

## Required reporting cadence

Every continuation should update this tracker (or a dated progress entry) with:
- date and exact branch/commit/PR;
- completed actions and links to CI/test evidence;
- separate source-test, isolated database, live staging and provider-test results;
- current percentage with a stated denominator;
- remaining P0/P1/P2 blockers, owner and next concrete action;
- approvals requested versus approvals recorded;
- any access/authorization needed from the founder.

Do not count a reviewer request as approval, a Neon test as Supabase proof, a synthetic candidate as a real candidate, a source validator as runtime E2E, or a successful build as a deployment.


## Fresh read-only recheck — 2026-12-02

Read-only queries were run against Supabase staging project `euhubhhnumtibbyufghm` after this tracker was drafted. No schema, data, Auth settings, Storage policy, Edge Function or deployment was changed.

| Live staging measurement | Observed result |
|---|---:|
| Public base tables | 230 |
| RLS-enabled tables with no policies | 17 |
| Candidate records | 2 |
| Candidate profile records | 0 |
| Verified Auth-to-candidate identity links | 0 |
| Application records | 2 |
| Route categories | 10 |
| Route providers | 120 |
| Route programmes | 14 |
| Candidate private-document records | 0 |
| Candidate communications | 0 |
| Finance orders / payments | 0 / 0 |
| Airtable outbox rows | 0 |

The 14 route programme rows are **not** evidence that 14 opportunities are verified and open. Eligibility, official-source evidence, deadlines, freshness and status still need to be checked by the candidate opportunity read model. An initial query used the wrong relation name `public.programmes` and failed without changing data; the correct existing table is `public.route_programmes`.

The current Supabase security advisor still reports leaked-password protection disabled and six authenticated-callable SECURITY DEFINER functions, including CAO/application preparation/outcome functions. These are unresolved review items, not proof of exploitability; inspect function definitions, grants, ownership, search_path and ownership checks before changing them.

The current Edge Function inventory contains active candidate identity/profile/document/application-related functions and `n15-candidate-opportunities`. It does not list `n06-candidate-workbench-read`. `payfast-sandbox` is active with JWT verification disabled, so safety depends on verified provider signature/replay/amount/reference checks inside the webhook and must be inspected before treating it as safe. No communications live send or payment was performed.

## Current repository actions

- [PR #364 — completion tracker](https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/364): documentation-only change on branch `docs/kingsmen-completion-tracker-2026-12-02`. Latest head `47544b9b93b5f87d5fc9a6045626d3ef09af1fa9` passed Kingsmen CI run `46916411993`; branch-protection evidence run `46916412028` failed. The recorded approval applies to an earlier head, so the latest documentation update needs a fresh scoped review.
- [Issue #365 — candidate E2E and deployability gates](https://github.com/kingsmenportal-ctrl/kingsmen-platform/issues/365): actionable P0–P3 checklist created.
- Reviewer requests are not approvals. Current observed review records: #361 and #362 APPROVED (scoped; stack/migration gates remain); #363 APPROVED (scoped to finance/CAO direct-grant hardening); #366 APPROVED (read-only inventory); #369 APPROVED (application planning contract only, depends on #368); #368 CHANGES_REQUESTED (live Auth journey E2E remains unproven); #364 has a prior scoped approval on an earlier head plus a changes-requested review for stale evidence, and its latest head needs re-review. PR #360 has changes requested due branch divergence; #367 has changes requested as superseded by #368.
- PR #364 latest-head Kingsmen CI passed (run `46916411993`), but branch-protection evidence failed (run `46916412028`) because the configured read token cannot verify the repository ruleset. The current scorecard distinguishes scoped approval from merge, live staging proof and release closure.

## Revised progress interpretation

- **13/13 launch gates inventoried (100%)** is a documentation-completeness metric only.
- **0/13 launch gates fully closed (0%)** remains the conservative release metric until accepted runtime evidence and required approvals exist.
- **Candidate end-to-end journey: 0% verified in staging evidence available to this audit.** This does not mean no code exists; it means no complete authenticated candidate journey has yet been evidenced end-to-end here.
- **Deployability: blocked.** There is no verified current public deployment URL/commit in this audit.

Next action: implement/run the read-only schema/function/policy inventory and isolated Candidate A/B contract first, then wire and verify the candidate profile E2E. Do not apply migrations or make production data writes as part of that first pass.


## Review and implementation update — 2026-12-02 (afternoon)

- PR #363: `ndabenhlemvelo-arch` recorded a scoped approval after review of the migration and direct-grant regression workflow. No merge was performed.
- PR #366: scoped approval recorded after review of the read-only inventory query and validator. CI and Jarvis runtime were green on the observed head; branch-protection evidence failed.
- PR #369: scoped approval recorded for candidate-scoped application planning and fail-closed verified-open opportunity checks. This is not live E2E evidence and the PR depends on #368.
- PR #368: changes requested. The candidate login page now has an implementation update for PKCE code exchange, verifier/challenge handling for signup and recovery, session expiry persistence and refresh-token refresh when resetting a password. The updated code still needs exact-head CI and review; do not mark auth E2E passed based on source changes.
- PR #364: changes requested because the review-state scorecard was stale. Update and rerun validation after this commit.
- PR #360 and #361 are stacked: #361 targets the Phase 5 branch supplied by #360; #360 itself reports mergeability conflict against its candidate-journey base. Resolve that stack and verify its complete ancestor diff before merge. PR #362 targets main and changes the Airtable outbox schema; its migration was tested only in an isolated disposable database and has not been applied to Supabase staging.
- Branch-protection evidence remains blocked by the underprivileged `KINGSMEN_BRANCH_PROTECTION_READ_TOKEN`. A repository-scoped fine-grained token with Administration: read and metadata read is needed to verify ruleset state; no bypass or ruleset weakening is authorized.
- Staging Auth leaked-password protection, real candidate signup/verified identity linkage, Candidate A/B runtime isolation, profile save/reload/re-login, application save/resume, private Document Vault, verified-open opportunity data across six pathways, PayFast sandbox callback/replay/amount checks, durable outbox recovery on Supabase, and backup/restore remain unproven. Do not convert isolated tests or source validators into live staging evidence.
- No PR was merged and no frontend deployment occurred in this continuation.


## Session refresh and stack reconciliation update — 2026-12-02

- Candidate session handling now includes a shared `getFreshCandidateSession` helper on the #368 and #369 branches. It checks expiry, refreshes through Supabase Auth with the stored refresh token, persists rotated tokens and expiry, clears invalid sessions, disables caching, and rejects redirects. Profile, application/CAO and opportunity feed/save requests now call the helper. This is source implementation only until exact-head CI and staging E2E pass.
- Candidate Auth PR #368 current head: `d9498c1e4db9475330b3969a5a82be702c909c06`. PKCE callback/challenge, session helper and validator changes are committed. Kingsmen CI was in progress at the last check; Jarvis runtime passed; branch-protection evidence failed with HTTP 404 `BLOCKED_PROTECTION_NOT_FOUND_OR_NOT_VISIBLE`.
- Candidate application PR #369 current head: `37f1e4d9814c7956a61f15cc323b53a6d20b044a`. Shared session refresh was added to applications, CAO choice operations and opportunity feed/save; contract validator covers refresh use. Kingsmen CI and Jarvis runtime were pending/in progress at last check; no result is inferred before completion.
- PR #361 and #362 have scoped approvals from `ndabenhlemvelo-arch`. #361 remains stacked on unresolved #360. #362 is approved for code only; migration 0087 remains isolated-test-only and must not be applied to live Supabase until backup/restore and schema compatibility evidence are accepted.
- PR #360 remains changes-requested and unmergeable. Comparing its Phase 5 branch against `feat/candidate-application-journey-batch-2026-11-26` shows 52 commits ahead and 39 behind with divergence; resolve through an actual rebase/conflict-resolution workflow, not by retargeting it to main or discarding ancestors.
- PR #367 has a changes-requested review because its profile implementation is bundled into #368; do not merge it separately.
- Branch protection remains unresolved. Latest observed evidence job returns HTTP 404, meaning the workflow cannot see/verify the repository protection configuration using its current token. The `KINGSMEN_BRANCH_PROTECTION_READ_TOKEN` secret must be updated by an authorized repository admin with a repository-scoped fine-grained token that has Administration: read and metadata read. The available connector cannot edit repository secrets.
- No real candidate account, staging E2E, live Document Vault upload/download, PayFast sandbox callback/replay test, live N07 migration, backup/restore test or frontend deployment was performed in this pass.


Review scorecard correction: #361 and #362 are now recorded as scoped approvals; approval does not waive their dependency, migration, backup/restore, or branch-protection gates.


## Latest exact-head verification — 2026-12-02

- PR #368 head `fb83195b2ca964e00a695f7cef6e50c2d008289d`: Kingsmen CI passed (run `46916067395`) and Jarvis Live Runtime passed (run `46916067297`). The candidate-session runtime test exercises valid-token reuse, refresh-token rotation, concurrent refresh serialization, and stale-session cleanup. Main-branch-protection evidence failed (run `46916067540`). PR #368 remains unmerged and changes requested because signup-confirmation/recovery/reset/re-login browser E2E against staging is still not evidenced.
- PR #369 head `54591a454d5f034213be163448584cc316d40e7e`: Kingsmen CI passed (run `46916085615`) and Jarvis Live Runtime passed (run `46916085662`). The application branch includes the shared expiry-aware session helper and its runtime contract checks. The PR remains unmerged and depends on #368; no live candidate application E2E is claimed.
- PR #364 latest head `47544b9b93b5f87d5fc9a6045626d3ef09af1fa9`: Kingsmen CI passed (run `46916411993`); branch-protection evidence failed (run `46916412028`). The scoped documentation approval is on an earlier head and must not be represented as approval of this latest commit.
- Review summary after the latest actions: #361, #362, #363, #366 and #369 have scoped approvals; #360, #367 and #368 have changes requested. #364 has a scoped approval on an earlier head but its latest head has not been re-reviewed. #360 is diverged from its candidate-journey base (52 commits ahead / 39 behind) and requires conflict resolution with a real Git rebase/merge workflow. Do not force merge or retarget to main to hide the divergence.
- The session-refresh runtime test is not a substitute for browser-based Auth flow tests. Live candidate account creation, verified identity linking, Candidate A/B isolation, profile save/reload/re-login, application save/resume, private document upload/download, PayFast callback/replay/amount checks, live N07 recovery, backup/restore, Auth leaked-password protection and verified-open source evidence remain outstanding.
