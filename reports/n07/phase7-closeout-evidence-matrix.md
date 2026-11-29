# Phase 7 closeout matrix (evidence-aware)

Branch under review: `feat/phase7-n07-airtable-reliability-2026-11-29`

Statuses use the mandate's definitions: PASS / PARTIAL / BLOCKED / FAIL / NOT RUN. Test outcomes must be updated from observed CI runs for the final head; source-pattern validation is not a replacement for integration/runtime evidence.

| Deliverable | Implementation evidence | Test evidence | Status | Remaining blocker |
|---|---|---|---|---|
| Canonical outbox extension | `db/migrations/0087_n07_durable_outbox_operational_hardening.sql` extends the existing `0005` table | Disposable PostgreSQL workflow executes migration + lifecycle suite | PARTIAL | Verify final CI head; no source-backup restore yet |
| Enqueue idempotency and payload guard | `n07_enqueue_airtable_mirror`, stable key/event comparison, unique entity-version index, target/field allowlist, 16 KiB cap, recursive sensitive-key rejection | SQL idempotency/conflict/payload tests plus two-connection enqueue race in `db/tests/n07/outbox-integration.sql` and `scripts/staging/test-n07-postgres-concurrency.mjs` | PARTIAL | Latest-run evidence not yet observed |
| Claims, leases and stale-worker protection | `n07_claim_airtable_mirror_batch`, `n07_finish_airtable_mirror_job`, `n07_supersede_stale_airtable_mirror_job` | SQL claims, expiry/reclaim, wrong owner, superseding tests | PARTIAL | Latest-run evidence not yet observed |
| Retry and dead-letter/redrive | Bounded attempts/delivery age, backoff+jitter, capped Retry-After, monotonic attempt history, ten-attempt ceiling, provider latency, `airtable_sync_attempts`, `airtable_sync_redrives` | SQL retry-after, permanent-failure, monotonic redrive audit, eight-day-old redrive-window test, latency/view assertions | PARTIAL | Latest-run evidence not yet observed |
| Airtable API adapter safety | `apps/api/src/airtable/airtable-client.ts` | Node test file uses mock fetch; no provider credentials used | PARTIAL | Build/test must pass on final SHA; actual target field existence not verified |
| Stable identity reconciliation | `isStableIdentity` field map and `findMirrorRecordByIdentity`; worker reconciles before create | Node lookup/duplicate tests; no live Airtable target | PARTIAL | Only Applications field is statically mapped; other targets unconfigured |
| Worker runtime | `airtable-outbox-worker.ts`, `airtable-worker-cli.ts` and double opt-in gate | Build/test and migration tests are wired to CI; no worker execution with live writes | PARTIAL | No target, secrets, schedule, or provider round trip; keep disabled |
| HTTP enqueue truthfulness | `apps/web/src/app/api/founder/airtable/sync/enqueue/route.ts` returns 503 / `queued:false` | Runtime route tests exercise bounded streaming, 413/400 paths and HTTP 503 / `queued:false`; main CI builds web and scans browser assets | PARTIAL | No verified authenticated transaction adapter exists |
| Domain mutation + outbox atomicity | Transactional RPC exists, but no verified caller shares the domain mutation transaction | NOT RUN against real restored schema | PARTIAL | Integrate actual domain mutation call paths or verified triggers |
| Authorization and RLS | migration RPCs invoker-only, fixed `search_path`, service-role grants, browser-role revokes | SQL privilege assertions on synthetic fixture | PARTIAL | Must verify grants on restored schema; independent review required |
| Operational observability | Attempt history and redrive audit tables; worker emits bounded count summary | SQL history assertions and CI build | PARTIAL | Metrics/alerts/dashboard are not configured or verified |
| Actual source backup and isolated restore | Not obtained during this run | NOT RUN | BLOCKED | Actual backup artifact, source identity, timestamp, checksum, retention evidence and independently verified isolated restore |
| Real Airtable provider round trip | No configured target or live API credentials exercised | NOT RUN | BLOCKED | Approved target, secrets, table/field validation and explicit release gate |
| Live migration / production release | No migration or live writes executed | NOT RUN | BLOCKED | Verified backup restore, schema/migration reconciliation, CI, independent review and release approval |
