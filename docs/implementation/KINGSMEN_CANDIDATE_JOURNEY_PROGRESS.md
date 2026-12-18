# Kingsmen Candidate Journey — Implementation Progress

**Last checked:** 2026-12-18  
**Repository:** `kingsmenportal-ctrl/kingsmen-platform`  
**Branch:** `codex/tinyfish-candidate-journey-first-pass`  
**Scope:** Candidate journey implementation and release evidence. This ledger is not a deployment claim.

## Current verified position

- [x] TinyFish read-only inspection of the public repository completed.
- [x] Confirmed Next.js candidate dashboard and six-pathway navigation exist.
- [x] Confirmed the candidate workbench page is currently a static placeholder.
- [x] Confirmed the candidate profile route directory contains only `.gitkeep`; no profile page exists at that route.
- [x] Confirmed candidate document status, upload-url, workbench readiness and CAO optimizer API routes return shell responses with `productionReady: false`; they are not operational persistence endpoints.
- [x] Confirmed the candidate opportunity Edge Function checks the authenticated Supabase user and a verified candidate identity link before showing approved matches.
- [x] Confirmed the web backend client requires `KINGSMEN_BACKEND_BASE_URL` and intentionally routes through the backend API boundary.
- [x] Confirmed the API runtime has an in-memory store and a Truth Vault repository abstraction; production startup is designed to block if PostgreSQL mode and a database URL are missing.
- [x] Confirmed `supabase/migrations/` currently contains a placeholder and one explicitly draft-only PayFast migration. Do not treat that directory as a reconciled, deployable candidate schema chain.
- [ ] No source code has been changed by this inspection.
- [ ] No migration has been applied to Supabase or Neon.
- [ ] No pull request has been merged and no deployment has been verified by this work.

## Progress accounting

| Workstream | Status | Evidence required to mark complete |
|---|---|---|
| Repository reconnaissance | Complete | TinyFish inspection result and repository file inspection |
| Candidate identity/profile | Blocked / not proven | Verified Supabase Auth-to-candidate link; profile save, reload and re-login tests |
| Unified applications | Not implemented / not proven | Durable application draft create/update/read; candidate isolation; status evidence; CAO parent-child behavior |
| Opportunities | Partial implementation exists | Official source, eligibility, deadline, freshness and open-state gates for all six pathways |
| Document Vault | API shells exist; not proven operational | Authenticated private upload/read, MIME and size validation, digest, expiring URLs, reviewer audit |
| Payments and entitlements | Partial implementation exists | Reconciled migration chain, PayFast sandbox/ITN proof, idempotency and entitlement tests |
| Security | Not proven by this run | RLS/grant audit, candidate A/B isolation, founder permissions, leaked-password protection |
| Release/deployment | Not verified | Passing CI, reviewed migration chain, backup/restore rehearsal, staging E2E, deployed commit and smoke-test evidence |

**Completion percentage:** not assigned yet. A numeric percentage would be misleading until the release-gate denominator and test evidence are collected from the current branch. Repository inspection completion is 100%; operational candidate-journey completion is **not verified**.

## Implementation sequence

1. **Reconcile persistence and identity first.** Select one authoritative candidate authentication/profile implementation. Inspect the actual Supabase schema and migration ledger before writing migrations. Do not create parallel candidate tables or apply draft migrations.
2. **Deliver profile persistence.** Link the authenticated Supabase user to one candidate using the verified identity-link contract. Implement profile save/read/reload and consent audit; prove two-candidate isolation.
3. **Deliver durable application drafts.** One Kingsmen application record per application; support save/resume and all six pathways. CAO is one parent application with child programme choices. Keep prepared, candidate-reported submitted, provider-confirmed receipt and provider decision as distinct states.
4. **Connect the UI through the backend boundary.** No direct database access from browser code, no service-role key in the browser, no client-supplied candidate ID accepted as proof of identity.
5. **Complete private document workflow.** Signed upload/read URLs only after server-side authentication and ownership checks; PDF/JPEG/PNG up to 10 MiB; SHA-256 and review evidence; no public file URLs.
6. **Enforce opportunity publication gates.** Require official source, explicit eligibility evidence, deadline evidence, freshness and current open status. Unknown means not verified open.
7. **Run tests and release gates.** Run relevant unit/contract tests, build, migration integrity, RLS/security proofs, isolated candidate A/B tests, Playwright E2E, backup/restore rehearsal and staging smoke tests.
8. **Review and release.** Open a focused PR, obtain the required independent review (including `ndabenhlemvelo-arch` where appropriate), merge only after required checks pass, then verify the deployed commit and smoke tests. Do not claim deployment before that evidence exists.

## Safety rules

- Prepared does not mean submitted.
- An official source anchor does not by itself prove an opportunity is open.
- Candidate-reported submission does not mean provider-confirmed receipt.
- No provider submission without candidate consent, provider authorization and required founder approval.
- Fail closed when identity, source, deadline, eligibility, storage, or provider state is uncertain.
- TinyFish is an execution/research layer, not the source of truth for candidate records, payments, entitlements, or application outcomes.
