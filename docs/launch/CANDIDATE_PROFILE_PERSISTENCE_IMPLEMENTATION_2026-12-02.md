# Candidate profile persistence implementation — 2 December 2026

## Implemented in this branch

- Added Edge Function source at `supabase/functions/candidate-profile-self-service/index.ts`.
- Added candidate profile UI at `apps/web/src/app/candidate/profile/page.tsx`.
- Added static security/contract validator at `scripts/validators/validate-candidate-profile-persistence.mjs` and wired it into root `npm test`.

## Contract

- All profile reads and writes require a valid Supabase Auth bearer token.
- The service resolves the candidate exclusively through `candidate_auth_identity_links.supabase_user_id` and requires `link_status = VERIFIED`. A request cannot supply or override candidate_id.
- Candidate base identity fields are read-only in this UI. The editable allowlist is province, city, highest grade, qualification summary and work summary.
- The endpoint preserves date of birth and identity-number hash from the existing row; it does not return the identity-number hash.
- Profile saves upsert on the canonical `candidate_id`, support reload, bound request bodies, reject invalid JSON and unsupported fields, and do not elevate profile confidence or mark operator review complete.
- The UI explicitly distinguishes saving a profile from submitting an application or verifying qualifications.

## Verification and limits

- The new validator is included in root `npm test`, but GitHub Actions has not yet provided a verified result for this branch's head.
- The Edge Function has not been deployed to Supabase. No live database writes, Auth account creation, or schema changes were made.
- Staging currently has zero verified Auth-candidate links and zero profile rows, so live candidate E2E cannot pass until authorized identity-link review is completed.
- The communication-preference table's current staging schema does not expose the consent-source fields present in the proposed Phase 5 compatibility branch. Do not represent a profile save as consent; reconcile that schema and implement explicit consent capture separately.
- This slice does not complete the unified application engine, verified-open opportunity ingestion, document vault route shells, finance, email delivery, backup/restore, or deployment proof.

## Progress accounting

| Gate | Status |
|---|---|
| Candidate profile read/save UI and API source | Implemented; review/CI pending |
| Candidate profile persistence contract test | Implemented; CI pending |
| Verified identity linkage in live staging | Blocked: 0 verified links |
| Candidate A/B row-isolation E2E | Not yet run |
| Explicit consent evidence | Not implemented in this slice; schema reconciliation required |
| Live staging deployment of this function | Not deployed |

No overall completion percentage is claimed from source code alone.
