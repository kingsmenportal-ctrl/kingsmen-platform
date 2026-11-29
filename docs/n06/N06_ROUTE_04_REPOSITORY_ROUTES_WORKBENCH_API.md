# N06-ROUTE-04 — Repository / Routes / Workbench API

## Delivered in the isolated Phase 6 branch

The workbench now has a separate read-only Route Universe panel on `/candidate/workbench`, leaving the existing parent-application preparation workflow unchanged.

### Request path

1. The browser sends only the signed-in bearer session to the same-origin readiness API. It does not submit candidate IDs, route IDs, payment status, or provider status.
2. The Next.js API route verifies the session with Supabase Auth and sends a fixed `{ "action": "readiness" }` request to `n06-candidate-workbench-read` using only the public anon key plus the bearer token.
3. The Edge Function verifies the token again, then uses its server-only service-role credential to resolve `candidate_auth_identity_links` by `supabase_user_id`.
4. A candidate is accepted only when the link is `VERIFIED`, has a non-future `verified_at`, has a recorded reviewer, and the linked `candidates` row is active.
5. Candidate-owned tables are queried with the linked `candidate_id`. No candidate identifier is accepted from the request body.
6. Route records are returned only when the programme/provider rows are currently updated, provider and route verification are approved, availability is `OPEN`, confidence band is `A`, and a matching official source observation has non-empty evidence, a recent `last_checked_at`, an active freshness window, and a valid expiry.
7. The UI independently rejects payloads that do not assert the fixed read-only safety contract or contain a programme not explicitly marked verified and open.

### Read-only contract

The API rejects unknown actions and extra body properties, bounds request bodies at 8 KiB, rejects malformed UTF-8, rejects non-HTTPS URLs and embedded URL credentials, disables caching, restricts CORS to the configured staging web origin, and returns explicit authentication/identity/unavailable failures.

The response declares and the web proxy enforces:
- `productionReady: false`
- candidate identity resolved from a reviewer-verified server-side link
- client-supplied candidate identifiers are not accepted
- candidates cannot verify sources, mark payments, mark applications submitted, or trigger provider submissions
- no payment or external write is performed
- CAO preference order is not changed; a CAO parent is one Kingsmen application and child choices are not additional applications

Official fee amounts, deadlines, requirements, provider links, and readiness data are displayed only when their rows also pass freshness and confidence checks. Empty results mean no records passed the current publication gates; they do not mean no opportunities exist.

## Regression and CI coverage

- `scripts/staging/test-n06-candidate-workbench-adapter-contract.mjs` checks the server-side identity/source gates, the bounded web proxy, and the UI presentation gate.
- `scripts/staging/test-n06-workbench-edge-proxy-runtime.mjs` covers missing credentials, request routing, public-key-only browser boundary, response size limits, schema validation, safe error mapping, and rejection of privileged-action claims.
- `supabase/functions/n06-candidate-workbench-read/index_test.ts` covers request bounds, UTF-8 validity, URL validation, freshness/evidence checks, row timestamp checks, verified candidate scoping, refusal of pending identity links, and rejection of caller-supplied candidate IDs.
- The Phase 6 workflow compiles the workbench, runs the ordered N06 proof/validation chain, type-checks and tests the Edge Function, compiles and tests the API readiness policy, and applies the Route Universe RLS-hardening migration to a disposable PostgreSQL fixture.

## Release gates still in force

This branch has not been merged or deployed. Do not apply migrations to a live database or deploy the Edge Function before the verified source-backup artifact, isolated source restore, schema/provenance reconciliation, and approved change-control gates pass. The connected staging project has not been demonstrated to contain the new identity/source/schema contract. No live payment, provider submission, or message sending is enabled by this work.

The feature is intentionally not called production-ready. Authenticated runtime E2E against the actual restored source schema, independent review, full latest-head CI success, and explicit deployment/change approval remain required.
