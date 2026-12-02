# Phase 7 — N07 Airtable sync and durable outbox

## Purpose and truth boundary

PostgreSQL is the source of truth. Airtable is an optional, outbound mirror and is not authoritative for identity, access, finance, application status, reviewer decisions, evidence, or provider outcomes. Candidate-facing services must not depend on Airtable availability.

This work extends the repository's canonical `public.airtable_sync_outbox` introduced by `db/migrations/0005_n07_airtable_sync.sql`. It does not use the older unmerged PR #155 migration `0020_n07_durable_outbox_leases_retry.sql`, which is based on an older branch/schema.

## Current implementation

- `db/migrations/0087_n07_durable_outbox_operational_hardening.sql` adds bounded attempts and event age, a lease expiry, source version ordering, external record identity storage, attempt history and redrive audit history.
- Service-role-only invoker RPCs implement enqueue, `FOR UPDATE SKIP LOCKED` claim, lease finalization, stale-source superseding, and audited dead-letter redrive. Functions use a fixed `search_path`; browser roles lose direct table privileges and queue RPC execution.
- Enqueue rejects non-outbound targets, mismatched source tables, payloads larger than 16 KiB, nested secret/PII key names, and reused idempotency keys that point at a different logical event. Legacy outbox jobs without a provable source version are preserved and quarantined as `DEAD_LETTER/SOURCE_VERSION_MISSING`; operators must reconcile and rematerialize from current PostgreSQL state instead of delivering an unorderable event. A partial unique index deduplicates `(target, source table, source record, source version)` across concurrent enqueue requests even if the caller regenerates an idempotency key; equal version with different payload/operation is rejected.
- Claims are limited to 1–50 rows with a 30–900 second lease. Inactive targets are excluded from claims, so pausing a destination holds queued work rather than consuming retries. Attempts and delivery age are bounded against `delivery_window_started_at` (falling back to the original `created_at` for never-redriven legacy events). Retry delay is exponential with deterministic per-job jitter, respects a supplied Retry-After value capped at one hour, and never retries permanent failures automatically.
- Each event persists an explicit event type, schema version, stable event ID, correlation ID, entity/source identity, source version and creation timestamp. The queue validates supplied fields against the database's active outbound mapping before accepting an event. A legacy event with no source-version order is quarantined in the dead-letter state with `SOURCE_VERSION_MISSING` until it can be reconciled and rematerialized from current PostgreSQL state.
- Attempt records preserve worker reference, state, safe error class, HTTP status, external ID, retry-after, provider-call duration, and timestamps. Service-role-only aggregate health views expose pending/delivered/retryable counts, oldest pending and dead-letter timestamps, expired leases, legacy unversioned jobs, error-class counts, rate-limit counts, and average/maximum provider-call duration without payloads. Error detail is bounded and rejects several credential-like patterns.
- Redrive only accepts a dead-letter event below the hard ten-attempt cap; an actor reference and reason are mandatory. It preserves the same durable job, event identity, key, payload, source version, original creation time, and monotonic attempt history. It opens a new seven-day delivery window and the remaining bounded retry budget up to ten total attempts without renumbering old attempts.
- The Airtable adapter statically allowlists outbound base/table pairs and mapped fields, builds URLs using a fixed HTTPS origin, validates base/record IDs, limits payload size and fields, uses bounded timeouts and bounded response parsing, classifies provider errors, and honors Retry-After. It never logs provider bodies or credentials.
- A stable identity field is required before a create. The worker searches the allowlisted identity field before each create/retry; zero matches allows one create, one match becomes a mapped update, and multiple matches are a conflict to quarantine. A transport timeout or invalid create response is treated as an ambiguous external outcome and is not blindly retried.
- Worker batches are sequential and bounded. Two explicit environment gates are required before the CLI can process a batch: `AIRTABLE_SYNC_WORKER_ENABLED=true` and `AIRTABLE_LIVE_WRITES_ENABLED=true`. The worker emits counts only.
- The existing Next.js enqueue route is intentionally fail-closed with HTTP 503 and `queued:false` until a trusted, authenticated transactional enqueue adapter is verified. It does not falsely claim that a durable row was inserted.

## Outbox state machine

`PENDING` / `FAILED` → `LOCKED` → `COMPLETED`, `PENDING`, or `DEAD_LETTER`.
A claim records a new attempt and lease. Only the current lease owner can finalize while the lease is still valid. An expired lease can be reclaimed by a new worker; the old owner then fails finalization. If a newer entity version is present, the older leased event becomes `SUPERSEDED`. Jobs older than seven days or exhausted attempts are moved to `DEAD_LETTER`.

An ambiguous create must not be blindly retried. A later authorized redrive reconciles the stable identity first and updates an existing record if one exists. This provides at-least-once queue processing with external identity deduplication where the approved table has a unique source identity field; it is not a claim of exactly-once provider delivery.

## Stable identity and target limitations

The currently established field map marks `applications → Backend Application ID` as stable identity. Other targets without an explicit stable identity mapping fail closed. Airtable field existence and uniqueness must be confirmed for each approved table before live writes. `ARCHIVE_MIRROR` remains disabled until a specific archive/deactivation mapping is approved. This avoids fabricating Airtable schema assumptions.

## Test and build commands

- `npm test` includes repository validators, API build + Node adapter tests, and the N07 migration source-contract check.
- The dedicated workflow `.github/workflows/kingsmen-phase7-n07.yml` applies migration 0087 to a synthetic PostgreSQL 16 fixture and runs SQL assertions covering enqueue idempotency and source-version uniqueness, key reuse rejection, sensitive payload rejection, target/source validation, service-role privilege boundaries, lease-owner validation, retry-after, delivery, expired-lease reclaim, stale-version superseding, old-event redrive windows, dead-letter and audited redrive. Separate Node tests attempt the privileged RPCs as `anon` and `authenticated`, race concurrent claims/enqueues, and exercise the enqueue HTTP route's bounded-stream and fail-closed behavior.
- The Node adapter tests use injected fetch implementations and do not make network calls to Airtable. Main CI builds the web app and scans its emitted browser assets for server-only credential references.
- Synthetic PostgreSQL execution is a migration regression test only. It is not evidence that the actual source database was backed up or restored.

## Atomicity boundary

Migration 0087 provides a transactional enqueue RPC, and a caller can invoke it inside a transaction that changes the corresponding domain row. However, the repository currently has no verified shared transaction path linking all relevant domain mutations to the outbox, and the founder enqueue HTTP route is therefore deliberately disabled. Do not mark domain-change/outbox atomicity as complete until the real mutation callers are integrated or safe DB triggers are proven against the restored schema.

## Operations and recovery

1. Pause by setting `AIRTABLE_SYNC_WORKER_ENABLED=false` or `AIRTABLE_LIVE_WRITES_ENABLED=false`; the one-shot worker then fails before opening the database pool.
2. Inspect `airtable_sync_outbox` by status, `next_attempt_at`, `lease_expires_at`, `error_code`, `source_version_order`, and target ID using an approved server-side operator session. Do not expose job payloads in routine reports.
3. Check `airtable_sync_attempts` for the sequence of attempts and safe diagnostics; check `airtable_sync_redrives` for operator history.
4. Before redrive, repair provider permissions/configuration or field mapping, inspect ambiguous creates by stable source identity, and verify duplicate records. Redrive requires a service-side operator identity and written reason.
5. On an outage, allow bounded exponential backoff; do not repeatedly invoke a manual worker to bypass timing.
6. If credentials are revoked, disable the worker, rotate credentials in the authorized secret manager, verify target scopes, and only then resume.
7. A schema rollback must be reviewed against real data. Do not drop attempt history or redrive audit data as a routine rollback shortcut.

## Release gates still outstanding

- A verified backup artifact and isolated restore of the actual source database (source identity, timestamp, checksum, retention/provenance) were not available in this implementation run.
- Migration 0087 has not been applied to any live or staging Kingsmen database and must not be until that backup/restore gate and change approval are satisfied.
- No target configuration or real Airtable provider round trip was run. Live worker execution remains off. Dead-letter redrive has a hard cap of ten total delivery attempts per event; exhausted events must be reviewed and represented by a new approved event if additional retries are required.
- Application/domain write paths have not yet been wired to enqueue atomically; the public HTTP enqueue route fails closed.
- Only the applications target presently has a statically verified stable identity mapping; other target field maps and archive semantics need explicit per-table verification.
- Reconciliation of duplicate external rows is surfaced as conflict but automatic duplicate repair is intentionally not performed.
- This phase branch has not been merged. CI must pass on its final head and the PR requires review.
- Phase 6 PR #361 remains open and unmerged. Phase dependency/release ordering must be resolved by repository maintainers rather than bypassed.

No production-ready claim is made.

## Observed verification snapshot

The repository implementation was tested at commit `0aec4e303cf358d71a79813ae3b56fde7cc00ab1`:

- [N07 adapter, PostgreSQL lifecycle, authorization, concurrency, redrive and migration-idempotency workflow](https://github.com/kingsmenportal-ctrl/kingsmen-platform/actions/runs/46885541860) — success.
- [General repository tests, API build, web build and browser secret-boundary scan](https://github.com/kingsmenportal-ctrl/kingsmen-platform/actions/runs/46885541889) — success.
- [Jarvis live runtime checks](https://github.com/kingsmenportal-ctrl/kingsmen-platform/actions/runs/46885541845) — success.
- [Branch-protection verification](https://github.com/kingsmenportal-ctrl/kingsmen-platform/actions/runs/46885541868) — failed because the dedicated read-only GitHub token received HTTP 404 while verifying protection. No repository protection settings were changed.

The current head additionally verifies worker-level Retry-After propagation and permanent authorization failure handling. These successes are repository/test-environment evidence only. They do not prove a restored production schema, an actual Airtable round trip, a source backup, or production readiness. Subsequent evidence-only documentation edits are rechecked by CI before closeout.
