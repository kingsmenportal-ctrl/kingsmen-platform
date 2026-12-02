import assert from "node:assert/strict";
import test from "node:test";
import { AIRTABLE_BASE_REGISTRY } from "./airtable-base-registry";
import { AirtableApiError, AirtableClient } from "./airtable-client";
import {
  runN07AirtableOutboxWorkerOnce,
  type N07OutboxJob,
  type N07SqlPool,
} from "./airtable-outbox-worker";

const SOURCE_ID = "33333333-3333-4333-8333-333333333333";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

function configureWorker(): () => void {
  const keys = ["AIRTABLE_API_KEY", "AIRTABLE_SYNC_WORKER_ENABLED", "AIRTABLE_LIVE_WRITES_ENABLED", ...AIRTABLE_BASE_REGISTRY.map((base) => base.envVar)];
  const prior = new Map(keys.map((key) => [key, process.env[key]]));
  process.env.AIRTABLE_API_KEY = "test-only-provider-key";
  process.env.AIRTABLE_SYNC_WORKER_ENABLED = "true";
  process.env.AIRTABLE_LIVE_WRITES_ENABLED = "true";
  for (const [index, base] of AIRTABLE_BASE_REGISTRY.entries()) {
    process.env[base.envVar] = `app${String(index).padStart(2, "0")}${"A".repeat(12)}`;
  }
  return () => {
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

function makeJob(): N07OutboxJob {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    event_type: "airtable.mirror.upserted",
    schema_version: 1,
    correlation_id: "n07-retry-policy-test",
    sync_target_id: TARGET_ID,
    source_table: "applications",
    source_record_id: SOURCE_ID,
    source_version: "1",
    source_version_order: 1,
    operation: "UPSERT_MIRROR",
    payload: { fields: { "Backend Application ID": SOURCE_ID, "Backend State": "READY_FOR_REVIEW" } },
    attempts: 1,
    max_attempts: 5,
    airtable_record_id: null,
  };
}

function makePool(finalizeValues: unknown[][]): N07SqlPool {
  return {
    async query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }> {
      if (sql.includes("n07_claim_airtable_mirror_batch")) return { rows: [makeJob() as T] };
      if (sql.includes("n07_supersede_stale_airtable_mirror_job")) return { rows: [{ id: null, status: null } as T] };
      if (sql.includes("select exists (") && sql.includes("lease_expires_at > now()")) return { rows: [{ valid: true } as T] };
      if (sql.includes("from public.airtable_sync_targets")) return { rows: [{
        id: TARGET_ID,
        base_key: "applications_hub",
        table_key: "applications",
        table_name: "Applications",
        postgres_table: "applications",
        direction: "POSTGRES_TO_AIRTABLE",
        target_active: true,
        backend_state_authoritative: true,
        base_active: true,
        mirror_allowed: true,
        outbound_allowed: true,
        stores_secrets: false,
      } as T] };
      if (sql.includes("update public.airtable_sync_attempts") && sql.includes("provider_latency_ms")) return { rows: [] };
      if (sql.includes("n07_finish_airtable_mirror_job")) {
        finalizeValues.push(values ?? []);
        return { rows: [{ status: values?.[7] === true ? "PENDING" : "DEAD_LETTER" } as T] };
      }
      throw new Error("Unexpected SQL in retry policy test");
    },
    async end() {},
  };
}

function enableForTest() {
  const restore = configureWorker();
  return restore;
}

test("429 Retry-After is passed to the durable finalizer without leaking provider response content", async (t) => {
  const restore = enableForTest();
  t.after(restore);
  const finalizeValues: unknown[][] = [];
  const provider = {
    async findMirrorRecordByIdentity() { return null; },
    async upsertMirrorRecord() {
      throw new AirtableApiError("RATE_LIMIT", "Airtable rate limit reached.", 429, 120_000, true);
    },
  } as unknown as AirtableClient;

  const result = await runN07AirtableOutboxWorkerOnce({
    pool: makePool(finalizeValues),
    workerRef: "retry-after-worker",
    client: provider,
  });

  assert.equal(result.retryScheduled, 1);
  assert.equal(finalizeValues.length, 1);
  assert.equal(finalizeValues[0][3], "RATE_LIMIT");
  assert.equal(finalizeValues[0][4], "Airtable rate limit reached.");
  assert.equal(finalizeValues[0][5], 429);
  assert.equal(finalizeValues[0][7], true);
  assert.equal(finalizeValues[0][8], 120);
  assert.doesNotMatch(String(finalizeValues[0][4]), /token|secret|authorization/i);
});

test("permanent provider authorization errors are finalized as non-retryable", async (t) => {
  const restore = enableForTest();
  t.after(restore);
  const finalizeValues: unknown[][] = [];
  const provider = {
    async findMirrorRecordByIdentity() { return null; },
    async upsertMirrorRecord() {
      throw new AirtableApiError("AUTHORIZATION", "Airtable denied the requested operation.", 403, undefined, false);
    },
  } as unknown as AirtableClient;

  const result = await runN07AirtableOutboxWorkerOnce({
    pool: makePool(finalizeValues),
    workerRef: "permanent-error-worker",
    client: provider,
  });

  assert.equal(result.deadLettered, 1);
  assert.equal(finalizeValues.length, 1);
  assert.equal(finalizeValues[0][3], "AUTHORIZATION");
  assert.equal(finalizeValues[0][5], 403);
  assert.equal(finalizeValues[0][7], false);
  assert.equal(finalizeValues[0][8], null);
});
