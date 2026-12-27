# Real Supabase Auth foundation and launch blockers — 27 December 2026

**Release decision: HOLD.** This record distinguishes source changes from live runtime proof. No Supabase schema, Auth settings, secrets, Netlify settings, production deployments or founder approvals were changed by this implementation slice.

## Repository and evidence baseline

- Repository: https://github.com/kingsmenportal-ctrl/kingsmen-platform
- Primary PR: https://github.com/kingsmenportal-ctrl/kingsmen-platform/pull/376
- Feature branch: `feat/candidate-persistence-core`
- Baseline PR head inspected before these edits: `9e8960ef676dfc71b77042436115b689cc30ea8c`
- Supabase staging project: `euhubhhnumtibbyufghm` (PostgreSQL 17, project reported active).
- Read-only SQL snapshot from 27 December 2026: 230/230 public tables have RLS enabled; 287 policies exist; 2 rows in `candidates`, 2 in `candidate_profiles`, 3 Auth users, 0 `candidate_auth_identity_links`, 0 `candidate_identity_review_requests`, 0 `candidate_applications`, 0 `candidate_application_events`, 0 `candidate_application_submission_jobs`, 0 `candidate_application_evidence`, 0 `candidate_master_application_targets`, 0 `cao_choice_items`, 0 `candidate_private_documents`, 0 `candidate_private_document_events`, 0 `candidate_opportunity_matches`, 0 `candidate_messages`, 0 `finance_orders` and 0 `payfast_payment_intents`. The separate `public.applications` table has 2 rows; these are not proof of candidate-facing application records.
- RLS-enabled counts do not prove every policy is correct. Targeted inspection found candidate-own policies constrained through `private.current_verified_candidate_id()` and separate read-only policies for selected verified public catalogue data; keep these distinctions when auditing, do not grant broad access to silence lint.
- The Notion implementation status snapshot and the live Netlify project listing both report no deploys for `kingsmen-portal-staging` (site id `fb27d0db-b116-4890-8f7f-14e654c27dbc`). The Netlify deployment connector returned `deploys: []`. No deployment or public runtime claim is made here.

## Source changes in this slice

1. Added `apps/web/src/lib/supabase-auth.ts`: browser-safe Supabase Auth REST client for password sign-in, registration, access-token refresh, sign-out, email/recovery callback verification, password recovery and authenticated password update. It uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`; it does not reference a service-role key.
2. Added real App Router UI routes: `/login`, `/register`, `/auth/callback`, `/auth/reset-password` and `/logout`.
3. Updated the homepage so sign-in and account creation are reachable from the real web application.
4. Removed hard-coded `sb-euhubhhnumtibbyufghm-auth-token` parsing from the profile, identity-review, opportunity-matches, operator ingestion, document, application, messages, finance, workspace, support and outcomes pages. These routes now request a refreshed token from the shared Auth client before invoking their existing Supabase functions.
5. Added `scripts/validators/validate-web-supabase-auth-client.mjs` and included it in the root test suite.

These are code and repository changes only. A green source validator is not evidence that live credentials, allowed redirect URLs, email delivery or cross-account isolation work.

## Candidate identity boundary (must remain fail-closed)

The deployed `candidate-master-profile` function validates the Supabase user session, looks up `candidate_auth_identity_links` by `supabase_user_id`, and refuses to infer ownership from email. Where appropriate it creates a new self-service profile with identity status `PENDING_REVIEW`; its response explicitly says that legacy linking and protected services still require authorised human review. Authentication must not create a verified link or elevate a candidate to VERIFIED automatically.

## P0 blockers and next sequence

### P0. Configure and deploy the real web runtime

Required deployment environment variables:
- `NEXT_PUBLIC_SUPABASE_URL`: `https://euhubhhnumtibbyufghm.supabase.co`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the public anon/publishable key from the authorised staging project's API settings.

The key is public client configuration, not a service-role key. Never put `SUPABASE_SERVICE_ROLE_KEY`, a Postgres connection string or PayFast merchant secrets in any `NEXT_PUBLIC_*` variable. Add `https://kingsmen-portal-staging.netlify.app/auth/callback` to the Supabase Auth allowed redirect URLs and set the intended Site URL. Then restore the authorised GitHub↔Netlify repository linkage, configure the Next.js build and deploy a preview of the exact reviewed commit. This requires explicit owner approval before any live account/settings change.

### P0. Real Auth and candidate identity A/B proof

After configuration, provision two separate authorised staging Auth test users with the Commander’s approval. Verify sign-up, email confirmation, sign-in, token refresh, sign-out and password recovery. Use the existing identity-review workflow to resolve candidate links; do not invent candidate records or insert identity links directly. Capture masked user ids, identity-link status, API responses and audit evidence. Run two-account denial checks across profile, application, CAO, documents, messages and support.

### P0. Truth Vault / API boundary

`apps/api/src/db/truth-vault-repository.ts` already supports durable PostgreSQL via `KINGSMEN_TRUTH_VAULT_MODE=postgres` and `KINGSMEN_DATABASE_URL` (or `DATABASE_URL`); production startup throws if the configured mode is still memory-only. It must be deployed with a private database URL, TLS/appropriate SSL configuration, least-privilege DB access, and verified migrations. Never expose this URL to the browser. Obtain health evidence showing `postgres_truth_vault` and a successful database query.

The Node API's `POST /api/commands` and workflow-result routes currently dispatch into their handlers without a visible route-level bearer verification check; handler policy checks require command envelope/idempotency/correlation fields but do not authenticate the caller. CORS is `*` unless `KINGSMEN_API_CORS_ORIGIN` is set. Before exposing these routes publicly, confirm any enforced network boundary or implement and test a server-side service/user authentication contract. Do not infer actor authority solely from caller-supplied `actor.type` or `actor.id`.

### P0. Document Vault

The deployed `candidate-private-documents` Edge Function validates the Supabase user and requires a VERIFIED candidate identity link before candidate document operations. The database currently has zero private-document and document-event rows. Prove a real PDF/JPEG/PNG upload (maximum 10 MiB), content signature/hash validation, finalisation, recorded SHA-256, short-lived signed-read URL, expiry failure, audit events and cross-account 403 using the two authorised test users. Do not lower identity or RLS boundaries to make the first upload pass.

### P0. Applications, opportunities and payments

- Candidate-facing `candidate_applications`, event, evidence and CAO-choice tables are empty in the inspected snapshot; prepare/save/resume/history and CAO-parent/child choice flows need real authenticated E2E proof.
- Candidate opportunity matches are empty. Only source-backed opportunities that satisfy source authority, eligibility, deadline and freshness policy can be presented as verified/open.
- `payfast-sandbox` is active in source inventory but requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY` and `PAYFAST_NOTIFY_URL` server-side. The last recorded staging health result was unconfigured/503; recheck on the deployed commit after owner-managed secret configuration. Keep sandbox until valid ITN signature, IP, idempotency, amount/currency, one-payment settlement and negative tests pass. No live mode change is authorised.

### P0. Evidence and release

- The live PR head changed after the baseline report; approvals or checks on earlier SHA values cannot be carried forward without checking exact head.
- Re-run root test/validators on the final PR head, including the new Auth source contract validator.
- Reconcile the branch-protection evidence workflow using an owner-managed read-only `KINGSMEN_GITHUB_ADMIN_READ_TOKEN`; do not paste it into issues or code.
- Capture deployed SHA, deploy id/logs, HTTPS critical route results, Auth A/B isolation, Vault evidence, API Truth Vault health, verified opportunity freshness, PayFast sandbox results, backup/restore and security-advisor findings. Release remains HOLD until required gates pass and founder approval is recorded.

## Owner actions required before live changes

1. Explicitly authorise configuring the existing Netlify staging site (id above) with the two public Supabase build variables and allowed Auth callback URL, and authorise a preview deploy only (not production promotion).
2. Approve two dedicated staging candidate test accounts for Auth/identity-isolation proof. No real candidate's account should be used as a test identity.
3. Arrange a server-side Postgres connection string and PayFast sandbox credentials through the appropriate secret manager/dashboard. Do not provide service-role keys, database URLs or merchant secrets in chat or commit them to GitHub.

## Not claimed

No live Auth sign-in has been proven; no candidate identity link was created; no live document was uploaded; no application was submitted; no PayFast payment was processed; no Netlify deployment exists in this evidence snapshot; and no migration or secret change was applied by this work.
