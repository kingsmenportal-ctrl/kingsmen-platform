import fs from "node:fs";
import assert from "node:assert/strict";

const migrationPath = "db/migrations/0087_n07_durable_outbox_operational_hardening.sql";
const workerPath = "apps/api/src/airtable/airtable-outbox-worker.ts";
const clientPath = "apps/api/src/airtable/airtable-client.ts";
const routePath = "apps/web/src/app/api/founder/airtable/sync/enqueue/route.ts";
const healthRoutePath = "apps/web/src/app/api/founder/airtable/health/route.ts";
const adapterTestPath = "apps/api/src/airtable/airtable-client.test.ts";

for (const path of [migrationPath, workerPath, clientPath, routePath, healthRoutePath, adapterTestPath]) {
  assert.ok(fs.existsSync(path), `Missing required N07 file: ${path}`);
}

const migration = fs.readFileSync(migrationPath, "utf8");
assert.doesNotMatch(migration, /jsonb_object_length/i, "Use supported PostgreSQL JSON functions.");
const redriveStart = migration.indexOf("create or replace function public.n07_redrive_airtable_mirror_job");
const redriveEnd = migration.indexOf("\nrevoke all on function public.n07_enqueue_airtable_mirror", redriveStart);
assert.ok(redriveStart >= 0 && redriveEnd > redriveStart, "Redrive function must exist once.");
const redrive = migration.slice(redriveStart, redriveEnd);
assert.doesNotMatch(redrive, /attempts\\s*=\\s*0/i, "Redrive must preserve monotonic attempt numbers.");
assert.match(redrive, /attempts < 10/i);
assert.match(redrive, /max_attempts = 10/i);
for (const [label, pattern] of [
  ["extends the canonical existing outbox", /alter table public\.airtable_sync_outbox/i],
  ["persists typed versioned events", /event_type text not null/i],
  ["persists schema version", /schema_version integer not null/i],
  ["assigns explicit event types", /airtable.mirror.created/i],
  ["adds append-only attempt history", /create table if not exists public\.airtable_sync_attempts/i],
  ["audits redrive", /create table if not exists public\.airtable_sync_redrives/i],
  ["serializes claims", /for update skip locked/i],
  ["expires leases", /lease_expires_at < now\(\)/i],
  ["bounds event age", /interval '7 days'/i],
  ["checks stable source version", /source_version_order/i],
  ["rejects sensitive nested keys", /n07_airtable_payload_has_sensitive_keys/i],
  ["references configured field mappings", /airtable_field_mappings/i],
  ["deduplicates by source entity version", /idx_airtable_outbox_entity_version_unique/i],
  ["quarantines legacy jobs without source versions", /SOURCE_VERSION_MISSING/i],
  ["legacy jobs cannot be claimed", /source_version_order is not null/i],
  ["redrive restarts the delivery window without changing created_at", /delivery_window_started_at = now\(\)/i],
  ["only writes approved fields", /write_to_airtable = true/i],
  ["excludes sensitive mappings", /sensitive = false/i],
  ["requires stable source identity", /stable identity field must match the source record ID/i],
  ["supports destination quarantine", /is_active = true/i],
  ["exposes a service-only operational health view", /airtable_sync_outbox_health_view/i],
  ["persists bounded provider latency", /provider_latency_ms integer/i],
  ["exposes latency and rate-limit metrics", /avg_provider_latency_ms[\s\S]{0,240}rate_limit_count/i],
  ["exposes delivery count aggregate", /delivered_count/i],
  ["validates outbound target direction", /direction = 'POSTGRES_TO_AIRTABLE'/i],
  ["requires a service-role database caller", /current_user <> 'service_role'/i],
  ["does not use SECURITY DEFINER", /security invoker/i],
  ["has fixed search path", /set search_path = pg_catalog, public/i],
  ["requires live lease owner at finalization", /locked_by = p_worker_ref[\s\S]{0,100}lease_expires_at > now\(\)/i],
  ["supports retry-after", /p_retry_after_seconds/i],
  ["supports redrive authorization and reason", /p_actor_ref[\s\S]{0,300}p_reason/i],
  ["revokes browser table privileges", /revoke all on table public\.airtable_sync_outbox from public, anon, authenticated/i],
  ["grants enqueue RPC only to service role", /grant execute on function public\.n07_enqueue_airtable_mirror[\s\S]{0,220}to service_role/i],
]) assert.match(migration, pattern, `Missing migration safety invariant: ${label}`);

const worker = fs.readFileSync(workerPath, "utf8");
for (const [label, pattern] of [
  ["uses the canonical database outbox for claim", /n07_claim_airtable_mirror_batch/i],
  ["does stable identity reconciliation before write", /findMirrorRecordByIdentity/i],
  ["handles ambiguous finalize after external write without retrying", /Do not turn a successful external write into a retry/i],
  ["bounded sequential batch", /for \(const job of claimed\.rows\)/i],
  ["explicit double live-write gate", /AIRTABLE_SYNC_WORKER_ENABLED.*AIRTABLE_LIVE_WRITES_ENABLED/s],
  ["does not claim production readiness", /productionReady: false/i],
]) assert.match(worker, pattern, `Missing worker safety invariant: ${label}`);

const client = fs.readFileSync(clientPath, "utf8");
for (const [label, pattern] of [
  ["fixed HTTPS API origin", /https:\/\/api\.airtable\.com/i],
  ["target allowlist", /resolveOutboundTarget/i],
  ["field allowlist", /getFieldMappings/i],
  ["request timeout", /AbortController/i],
  ["bounded response", /readBoundedResponse/i],
  ["retry-after parsing", /retry-after/i],
  ["ambiguous create outcome class", /AMBIGUOUS_OUTCOME/i],
  ["stable unique identity lookup", /findMirrorRecordByIdentity/i],
]) assert.match(client, pattern, `Missing adapter safety invariant: ${label}`);

const route = fs.readFileSync(routePath, "utf8");
assert.match(route, /TRANSACTIONAL_QUEUE_ADAPTER_NOT_VERIFIED/);
assert.match(route, /readBoundedBody/);
assert.match(route, /reader\.read\(\)/);
assert.match(route, /reader\.cancel\(\)/);
assert.match(route, /new TextDecoder\("utf-8", \{ fatal: true \}\)/);
assert.match(route, /queued: false/);
assert.match(route, /status: 503/);
assert.doesNotMatch(route, /queued: true/);

const healthRoute = fs.readFileSync(healthRoutePath, "utf8");
assert.match(healthRoute, /verifiedHealthCheck: false/);
assert.match(healthRoute, /liveProviderClaimAllowed: false/);
assert.match(healthRoute, /ok: false/);
assert.match(healthRoute, /status: 503/);

const adapterTests = fs.readFileSync(adapterTestPath, "utf8");
for (const phrase of [
  "rejects arbitrary tables",
  "rejects fields outside the approved target mapping",
  "classifies rate limits",
  "ambiguous create failure",
  "bounds successful response bodies",
]) assert.ok(adapterTests.includes(phrase), `Missing adapter regression test description: ${phrase}`);

console.log("N07 migration and adapter source-contract checks passed. This is not a live database or provider verification.");
