# Kingsmen RLS and SECURITY DEFINER audit

**Evidence date:** 25 December 2026. **Environment:** read-only staging PostgreSQL catalog inspection. **Mutation status:** no grant, RLS policy, function, or production change was applied for this audit. **Release decision: HOLD.**

## Evidence interpretation

RLS is enabled on all high-risk tables enumerated in this scoped catalog check, but RLS is not a substitute for least-privilege SQL grants. Multiple tables with only a `service_role` policy still give `anon` and/or `authenticated` table-level privileges. Candidate-facing tables also have unnecessary direct mutation or `TRUNCATE` privileges. These are P0 access-control findings to close with reviewed SQL and staging proof; this audit does not claim that an RLS bypass was exploited.

Observed policy details:
- `applications`: overlapping own-row SELECT policies (`current_authenticated_candidate_id()` and `current_candidate_id()`), founder/operator read, two service-role policies; authenticated also has TRUNCATE.
- `candidate_profiles`: overlapping own-row SELECT policies, owner UPDATE with matching `USING`/`WITH CHECK`, founder/operator and service-role policies.
- `candidates`: overlapping own-row SELECT policies plus founder/operator/backend policies.
- `candidate_master_application_targets`: own-row SELECT/INSERT/UPDATE. INSERT check requires correct candidate ID, `created_by_auth_user_id = auth.uid()`, `PLANNING`, `UNVERIFIED`, and null application ID. UPDATE check preserves candidate/creator, unverified state, allowed planning state and null application ID.
- `candidate_private_documents` and `candidate_private_document_events`: own-row SELECT policy uses `private.current_verified_candidate_id()`, but authenticated role also has INSERT/UPDATE/DELETE/TRUNCATE privileges.
- `candidate_identity_review_audit`, `candidate_identity_review_requests`, and `candidate_private_document_reviews`: RLS on, no policies and no anon/auth grants; intended service-only, so do not add candidate policies.
- The catalog confirmed excess anon/auth grants on `approval_requests`, `audit_events`, `candidate_application_evidence`, `candidate_application_submission_jobs`, `candidate_messages`, `candidate_opportunity_matches`, `candidate_outcomes`, `command_log`, `evidence_ledger`, `finance_ledger_entries`, `idempotency_keys`, `payfast_itn_receipts`, `payment_evidence_ledger`, and `workflow_runs`; selected other candidate tables have excess DML/TRUNCATE.
- `candidate_threads` was not returned in this scoped inventory; do not infer its existence.

## High-risk table inventory, expected policy and proof

"Auth SELECT only" means revoke all current `anon` and `authenticated` grants, then grant back only SELECT after RLS/policy review. "Backend-only" means revoke all client grants and use the existing service-backed API/RPC path. Preserve service-role access throughout. Do not apply these prepared changes until the API usage and exact policy predicates are independently reviewed.

| Table | Current state | Required `USING` / `WITH CHECK` and grant posture | Exact proof |
|---|---|---|---|
| `candidates` | RLS on; duplicate owner SELECT plus founder/operator/backend policies | Auth SELECT only; one verified-owner predicate; anon all revoked | A reads A (200); A→B direct ID denied; anon SELECT denied |
| `candidate_profiles` | RLS on; duplicate owner SELECT; owner UPDATE with matching check | Auth SELECT/UPDATE only; keep `candidate_id = current_authenticated_candidate_id()` on USING and WITH CHECK | A can update A only; forged B ID fails |
| `applications` | RLS on; duplicate owner SELECT; founder/operator/backend policies; auth TRUNCATE | Auth SELECT only; owner candidate predicate and explicit founder/operator predicate | A sees own records; A→B 403/empty; TRUNCATE denied |
| `candidate_auth_identity_links` | RLS on; service-role policy only | Backend-only; no anon/auth grants | Candidate cannot self-link or verify an identity |
| `candidate_applications` | RLS on; service-role policy only | Backend-only; no client grants | Direct PostgREST access denied; API enforces row owner |
| `candidate_master_application_targets` | RLS on; own SELECT/INSERT/UPDATE policies; excess DELETE/TRUNCATE | Auth SELECT/INSERT/UPDATE only; preserve exact candidate, creator, status, and null-application checks; no anon grants | Owned planning target works; foreign insert/update and direct delete denied |
| `candidate_opportunity_matches` | RLS on; service-role-only policy; anon/auth grants | Backend-only | Direct client read/write denied; verified opportunities only via scoped API |
| `candidate_application_events` | RLS on; service-role-only policy | Backend-only | Client DML denied; lifecycle event creation is transactional |
| `candidate_application_submission_jobs` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Direct writes denied; submission jobs require verified owner and idempotency |
| `candidate_application_evidence` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Client reads/writes denied; evidence stays owner/application scoped |
| `candidate_outcomes` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Client cannot set provider decision; inactive reviewer rejected |
| `command_log` | RLS on; founder/operator SELECT; backend policy; excess anon/auth grants | Auth SELECT only under founder/operator; no anon; all writes backend-only | Candidate direct access denied; approval must pass founder workflow |
| `approval_requests` | RLS on; founder/operator SELECT and service writes; anon/auth currently SELECT/INSERT/UPDATE/DELETE/TRUNCATE | Auth SELECT only under founder/operator; no anon; no direct writes | Non-founder read denied; direct mutation and truncate denied |
| `workflow_runs` | RLS on; owner SELECT and founder/operator/backend; excess anon/auth grants | Auth SELECT only under owner predicate; no anon writes | A sees only A's runs; A→B denied |
| `idempotency_keys` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Client cannot read or forge keys |
| `evidence_ledger` | RLS on; own safe-row SELECT, founder/operator and backend; excess anon/auth grants | Auth SELECT only; own predicate must require `protected_data = false` | A sees safe A evidence only; protected or B evidence excluded |
| `audit_events` | RLS on; founder SELECT/backend policy; excess anon/auth grants | Auth SELECT only under founder predicate; no client write | Founder can read; non-founder and anon denied |
| `candidate_messages` | RLS on; service-only policy; excess anon/auth grants | Backend-only; messages delivered through authenticated message API | A cannot read or mutate B's message thread |
| `candidate_identity_review_audit` | RLS on; no policies; no anon/auth grants | Keep private service-only; do not add candidate policy | Candidate and anon access denied; reviewer action has audit evidence |
| `candidate_identity_review_requests` | RLS on; no policies; no anon/auth grants | Keep private service-only | Candidate cannot create a verified link or self-approve |
| `candidate_private_document_reviews` | RLS on; no policies; no anon/auth grants | Keep private service-only | Candidate cannot read reviewer notes |
| `candidate_private_documents` | RLS on; verified-owner SELECT; authenticated has excess mutation/truncate | Auth SELECT only using verified candidate identity; writes only through Edge Function/RPC | Owner metadata accessible; foreign ID denied 404/403; direct DML denied |
| `candidate_private_document_events` | RLS on; verified-owner SELECT; authenticated has excess mutation/truncate | Auth SELECT only via verified identity; event writes service-only | Owner sees own events; foreign ID denied; `READ_LINK_ISSUED` appears after URL creation |
| `cao_choice_items` | RLS on; service-role-only policy | Backend-only; use owner-checked `save_candidate_cao_choices` | Direct client DML denied; foreign CAO parent denied by RPC |
| `finance_orders` | RLS on; service-only | Backend-only | Candidate cannot change orders or entitlements |
| `finance_invoices` | RLS on; service-only | Backend-only | Candidate cannot alter amount/status |
| `finance_payments` | RLS on; service-only | Backend-only | Only atomic ITN settlement can create payment |
| `finance_ledger_entries` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Client ledger mutation denied |
| `payfast_payment_intents` | RLS on; service-only | Backend-only | Client cannot change amount/merchant ref/payment state |
| `payfast_itn_receipts` | RLS on; service-only policy; excess anon/auth grants | Backend-only | Cannot forge accepted receipt; duplicate notification stays idempotent |
| `payment_evidence_ledger` | RLS on; service-only policy; excess anon/auth grants | Backend-only | One payment creates one evidence ledger row; client writes denied |

## SECURITY DEFINER function inventory

The read-only `pg_proc` check found these SECURITY DEFINER functions executable by `authenticated`; the queried privileges did not allow `anon` execution. The migration keeps authenticated EXECUTE for the functions whose bodies perform caller/owner/reviewer checks, and revokes EXECUTE from PUBLIC/anon. Each function's relation references are schema-qualified; `search_path = ''` is the preferred target.

| Function | Current search_path | Current guard / required proof |
|---|---|---|
| `kingsmen_security.current_authenticated_candidate_id()` | `pg_catalog, public, auth` | Maps `auth.uid()` through candidate account link. Empty path; prove only linked candidate is returned. |
| `kingsmen_security.current_candidate_id()` | `pg_catalog` | Candidate public-ref resolver. Empty path; test A/B identity separation. |
| `private.current_verified_candidate_id()` | already empty | Checks verified identity link and timestamp. Retain empty path; unverified/pending link returns NULL. |
| `public.get_candidate_cao_choices(uuid)` | `pg_catalog, public, kingsmen_security` | Requires auth, verified identity, and owned eligible CAO parent. Empty path; A cannot read B choices. |
| `public.list_candidate_cao_parents()` | `pg_catalog, public, kingsmen_security` | Requires verified identity. Empty path; list contains only own eligible parents. |
| `public.prepare_candidate_application_from_master_target(text)` | `pg_catalog, public, kingsmen_security` | Requires verified candidate, active consent, fresh official source match; creates draft only. Empty path; foreign target/no consent denied, provider submission false. |
| `public.prepare_candidate_manual_portal_submission(uuid)` | `pg_catalog, public, kingsmen_security` | Requires owned application; creates manual package only. Empty path; foreign application denied and no provider submit. |
| `public.record_candidate_application_outcome(uuid,text,text,text,text,text)` | `pg_catalog, public` | Requires active APPLICATION_REVIEWER/PLATFORM_ADMIN plus same-application verified evidence. Empty path; candidate/inactive reviewer denied. |
| `public.save_candidate_cao_choices(uuid,jsonb)` | `pg_catalog, public, kingsmen_security` | Requires verified owner, consent, own DRAFT CAO parent; saves DRAFT choices only. Empty path; foreign parent denied and no submission. |

Required function ACL: revoke EXECUTE from PUBLIC and anon; explicitly grant authenticated and service_role only to this allow-listed function set. Preserve internal ownership/reviewer checks; do not expose a new SECURITY DEFINER function without parameter validation and isolation tests.

## Prepared hardening files

- `db/migrations/0121_security_definer_and_high_risk_grants_hardening_2026_12_25.sql`: snapshots current table/function ACLs and search paths before changes; revokes overbroad client grants; grants only required role-specific SELECT/UPDATE/INSERT privileges; sets empty search paths for the function inventory.
- `db/rollback/0121_security_definer_and_high_risk_grants_hardening_rollback_2026_12_25.sql`: restores the snapshot ACLs and original function search paths before dropping the snapshot table.
- These scripts are **not applied**. Review migration names, grants, and API call patterns before any staging execution.

## Exit matrix

1. Two authorized staging candidates A/B have distinct Auth IDs, verified identity links and working authenticated sessions.
2. A/B profile, application, CAO choice, document and message tests run in both directions. Owned requests succeed; cross-account requests are denied. Standard API routes should return 403; Vault may return 404 to avoid revealing another candidate's document existence.
3. Vault E2E uploads a synthetic PDF, finalizes it, compares expected and downloaded SHA-256, proves the audit event exists, verifies signed URL expiry, and proves foreign read denial.
4. Catalog tests verify RLS enabled, no client grants on backend-only tables, no client TRUNCATE, and minimum grants on candidate-readable tables.
5. Catalog tests verify each listed SECURITY DEFINER function has empty search_path, no PUBLIC/anon EXECUTE, intended authenticated/service_role EXECUTE only, and schema-qualified names.
6. PayFast synthetic transaction test covers valid, invalid signature, amount mismatch, duplicate/replay, alternate payment ID and rejected-path atomicity; it does not prove live PayFast credentials or connectivity.
7. Repeat advisor and authenticated A/B proofs against a deployment of the exact reviewed SHA after owner actions. **No P0 is closed until those live proofs exist; release HOLD remains.**
