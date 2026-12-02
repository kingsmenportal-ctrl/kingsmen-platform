# N07 Phase 7 — Implementation and Release Evidence

**Scope:** Airtable downstream mirror, canonical PostgreSQL outbox, retries, replay safety, authorization and operations.  
**Release state:** implementation work remains under review; production readiness is explicitly false.

## Architecture verified in repository

- `db/migrations/0005_n07_airtable_sync.sql` defines the canonical `public.airtable_sync_outbox`; N07 does not introduce a second queue.
- `db/migrations/0087_n07_durable_outbox_operational_hardening.sql` extends that table with typed/versioned events, bounded attempts, lease expiry, source-version ordering, attempt history, redrive audit, health views and service-role-only grants.
- `apps/api/src/airtable/airtable-outbox-worker.ts` claims through database RPCs, validates the destination against both database registry and committed allowlists, checks lease ownership before external calls, reconciles by stable source identity, and avoids immediately retrying an ambiguous create.
- `apps/api/src/airtable/airtable-client.ts` restricts the HTTPS origin, destinations and fields; applies request/response limits and timeouts; classifies provider errors; and parses `Retry-After`.
- `apps/web/src/app/api/founder/airtable/sync/enqueue/route.ts` fails closed with HTTP 503 and `queued: false` because the HTTP request is not proven to share the domain transaction. It must not be represented as a durable enqueue.
- `apps/web/src/app/api/founder/airtable/health/route.ts` reports unverified provider health as unavailable, not success.
- Live delivery requires both `AIRTABLE_SYNC_WORKER_ENABLED=true` and `AIRTABLE_LIVE_WRITES_ENABLED=true`. These gates must remain off until release approval.

## Retry policy change

The pure outbox helper now uses bounded exponential backoff with jitter, accepts a bounded provider `Retry-After` hint, allows deterministic clock/random injection for tests, enforces a configurable attempt budget, and dead-letters permanent failures. Ambiguous create outcomes are not blindly retried; stable-identity reconciliation is required first. The logical idempotency key is preserved across retries/redrive.

## Verification status

The repository has existing adapter and worker unit tests, route runtime tests, migration-contract tests, browser-secret scanning, and the standard Kingsmen CI workflow. New deterministic tests cover retry delay calculation, due-time boundaries, permanent errors, ambiguous create outcomes, max-attempt exhaustion, and non-retryable delivered/leased states.

**Not yet verified in this closeout:** CI for the final branch head, disposable PostgreSQL execution of migration 0087 against a verified source restore, authenticated staging journey, independent review, and release approval. No production migration, deployment, or live Airtable write is authorized by this branch.

## Closeout matrix

| Deliverable | Implementation evidence | Test evidence | Status | Remaining blocker |
|---|---|---|---|---|
| Canonical durable outbox and versioned events | Migrations 0005 and 0087 | Migration-contract suite exists; final CI pending | PARTIAL | Execute migration on verified isolated source restore |
| Atomic domain change + outbox enqueue | Database enqueue RPC in migration 0087; browser route explicitly fails closed | Route runtime test asserts no false queued success; domain transaction coverage requires source-backed integration verification | PARTIAL | Prove every protected domain mutation uses the same DB transaction |
| Worker claim, lease recovery, stale-owner finalization | N07 claim/finish/supersede RPCs and worker lease checks | Worker unit tests exist; latest CI pending | PARTIAL | PostgreSQL concurrency/RLS execution against isolated restored schema |
| Airtable destination, field and secret boundary | Airtable client allowlists, bounded I/O, server-side credential reads | Adapter tests and browser secret scan configured | PARTIAL | Confirm latest branch CI and approved runtime configuration |
| Replay and ambiguous-create safety | Stable source identity lookup and reconciliation before create/update | Worker tests cover DB finalization failure after external create | PARTIAL | Verify against staging Airtable base after approval; no live write in this phase |
| Retry/backoff and permanent error handling | Updated `airtable-outbox.ts` with jitter, Retry-After, bounded attempts | New deterministic `airtable-outbox.test.ts`; included in passing focused repository test suite | PASS | Reconfirm on documentation-refresh head CI |
| Dead-letter and authorized redrive | Redrive RPC and audit table in migration 0087 | Migration contract covers authorization and monotonic attempts; runtime DB tests pending | PARTIAL | Verify RPC privileges and audit behavior against restored schema |
| Observability and operational recovery | Outbox/attempt health views and persisted attempt history | Migration-contract checks; operational DB query verification pending | PARTIAL | Validate metrics and operator workflow against isolated PostgreSQL |
| CI and cross-phase regression | `.github/workflows/kingsmen-ci.yml` and N07 workflow | Repository tests, API build, web build, browser-secret scan, PostgreSQL authorization/concurrency/lifecycle/idempotency tests passed on `7d40fca3c44563e7d05b0884ec18f62b2aea4b34` | PARTIAL | Rerun checks after documentation-only refresh; branch-protection verification and automated review workflow remain externally blocked |
| Backup restore and schema provenance | No source backup evidence produced in this branch | No restore test run | BLOCKED | Actual source backup, checksum/provenance, isolated restore, schema reconciliation |
| Independent review and release approval | Not performed | Not run | BLOCKED | Required independent review and change approval |

## Operational safety

- Keep both live-write gates disabled until the backup/restore, schema provenance, integration, independent review and change approval gates are satisfied.
- Do not invoke the migration against production as a verification shortcut.
- On a provider outage, pause the worker through approved environment controls; preserve queued events and let leases expire or be reclaimed by the database policy.
- For ambiguous create outcomes, reconcile the stable source identity before any further create attempt.
- Redrive dead-letter jobs only through the authorized audited RPC with an actor reference and reason; do not reset attempt history.
- Never place API keys, private documents or raw provider response bodies in event payloads or logs.
