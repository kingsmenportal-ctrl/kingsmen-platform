import assert from "node:assert/strict";
import test from "node:test";
import { AIRTABLE_BASE_REGISTRY } from "./airtable-base-registry";
import { AirtableClient } from "./airtable-client";
import {
  getN07WorkerRuntimeSettings,
  runN07AirtableOutboxWorkerOnce,
  type N07OutboxJob,
  type N07SqlPool,
} from "./airtable-outbox-worker";

const RECORD_ID = `rec${"B".repeat(14)}`;
const SOURCE_ID = "33333333-3333-4333-8333-333333333333";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

function setTestProviderConfiguration(): () => void {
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
    correlation_id: "n07-worker-unit-test-0001",
    sync_target_id: TARGET_ID,
    source_table: "applications",
    source_record_id: SOURCE_ID,
    source_version: "1",
    source_version_order: 1,
    operation: "UPSERT_MIRROR",
    payload: {
      fields: {
        "Backend Application ID": SOURCE_ID,
        "Backend State": "READY_FOR_REVIEW",
      },
    },
    attempts: 1,
    max_attempts: 5,
    airtable_record_id: null,
  };
}

function makePool(
  onFinalize: () => Promise<{ rows: Array<{ status: string }> }>,
  providerLatencies: number[] = [],
): N07SqlPool {
  const job = makeJob();
  return {
    async query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }> {
      if (sql.includes("update public.airtable_sync_attempts") && sql.includes("provider_latency_ms")) {
        providerLatencies.push(Number(values?.[3]));
        return { rows: [] };
      }
      if (sql.includes("n07_claim_airtable_mirror_batch")) return { rows: [job as T] };
      if (sql.includes("n07_supersede_stale_airtable_mirror_job")) return { rows: [{ id: null, status: null } as T] };
      if (sql.includes("select exists (") && sql.includes("lease_expires_at > now()")) return { rows: [{ valid: true } as T] };
      if (sql.includes("from public.airtable_sync_targets")) {
        return { rows: [{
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
      }
      if (sql.includes("n07_finish_airtable_mirror_job")) {
        const result = await onFinalize();
        return { rows: result.rows as T[] };
      }
      throw new Error("Unexpected SQL in unit test");
    },
    async end() {},
  };
}

test("worker refuses to start unless both live-write gates are true", () => {
  assert.throws(() => getN07WorkerRuntimeSettings({}), /worker is disabled/i);
  assert.deepEqual(getN07WorkerRuntimeSettings({
    AIRTABLE_SYNC_WORKER_ENABLED: "true",
    AIRTABLE_LIVE_WRITES_ENABLED: "true",
    N07_AIRTABLE_BATCH_SIZE: "15",
    N07_AIRTABLE_LEASE_SECONDS: "180",
  }), { batchSize: 15, leaseSeconds: 180 });
});

test("direct worker invocation cannot bypass the live-write gates", async () => {
  const restore = setTestProviderConfiguration();
  try {
    delete process.env.AIRTABLE_SYNC_WORKER_ENABLED;
    delete process.env.AIRTABLE_LIVE_WRITES_ENABLED;
    const pool = {
      async query() { throw new Error("database must not be touched when gates are off"); },
      async end() {},
    } as unknown as N07SqlPool;
    await assert.rejects(
      runN07AirtableOutboxWorkerOnce({ pool, workerRef: "gate-test-worker" }),
      /worker is disabled/i,
    );
  } finally {
    restore();
  }
});

test("an expired lease is rejected before any Airtable lookup or write", async (t) => {
  const restore = setTestProviderConfiguration();
  t.after(restore);
  const calls: string[] = [];
  const provider = {
    async findMirrorRecordByIdentity() { calls.push("lookup"); return null; },
    async upsertMirrorRecord() { calls.push("write"); return { id: RECORD_ID, fields: {} }; },
  } as unknown as AirtableClient;
  const job = makeJob();
  const pool = {
    async query<T>(sql: string): Promise<{ rows: T[] }> {
      if (sql.includes("n07_claim_airtable_mirror_batch")) return { rows: [job as T] };
      if (sql.includes("n07_supersede_stale_airtable_mirror_job")) return { rows: [{ id: null, status: null } as T] };
      if (sql.includes("select exists (") && sql.includes("lease_expires_at > now()")) return { rows: [{ valid: false } as T] };
      throw new Error("Expired worker must make no additional database or provider calls");
    },
    async end() {},
  } as unknown as N07SqlPool;

  const summary = await runN07AirtableOutboxWorkerOnce({ pool, workerRef: "expired-worker", client: provider });
  assert.equal(summary.skipped, 1);
  assert.deepEqual(calls, [], "an expired lease must be checked before provider I/O");
});

test("one per-event database failure does not prevent later claimed jobs from running", async (t) => {
  const restore = setTestProviderConfiguration();
  t.after(restore);
  const firstJob = { ...makeJob(), id: "11111111-1111-4111-8111-111111111111" };
  const secondSource = "33333333-3333-4333-8333-333333333339";
  const secondJob: N07OutboxJob = {
    ...makeJob(),
    id: "11111111-1111-4111-8111-111111111112",
    source_record_id: secondSource,
    payload: {
      fields: {
        "Backend Application ID": secondSource,
        "Backend State": "READY_FOR_REVIEW",
      },
    },
  };
  const providerCalls: string[] = [];
  const provider = {
    async findMirrorRecordByIdentity() {
      providerCalls.push("lookup");
      return null;
    },
    async upsertMirrorRecord(_base: unknown, _table: unknown, record: { fields: Record<string, unknown> }) {
      providerCalls.push("write");
      return { id: RECORD_ID, fields: record.fields };
    },
  } as unknown as AirtableClient;

  let finalized = 0;
  const pool = {
    async query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }> {
      if (sql.includes("n07_claim_airtable_mirror_batch")) return { rows: [firstJob as T, secondJob as T] };
      if (sql.includes("n07_supersede_stale_airtable_mirror_job")) {
        if (values?.[0] === firstJob.id) throw new Error("simulated per-event database failure");
        return { rows: [{ id: null, status: null } as T] };
      }
      if (sql.includes("select exists (") && sql.includes("lease_expires_at > now()")) {
        return { rows: [{ valid: true } as T] };
      }
      if (sql.includes("update public.airtable_sync_attempts") && sql.includes("provider_latency_ms")) {
        return { rows: [] };
      }
      if (sql.includes("from public.airtable_sync_targets")) {
        return { rows: [{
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
      }
      if (sql.includes("n07_finish_airtable_mirror_job")) {
        finalized++;
        return { rows: [{ status: "COMPLETED" } as T] };
      }
      throw new Error("Unexpected SQL in isolation test");
    },
    async end() {},
  } as unknown as N07SqlPool;

  const summary = await runN07AirtableOutboxWorkerOnce({ pool, workerRef: "batch-isolation-worker", client: provider });
  assert.equal(summary.claimed, 2);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.delivered, 1);
  assert.equal(finalized, 1);
  assert.deepEqual(providerCalls, ["lookup", "write"], "only the independent valid event should reach Airtable");
});

test("a successful external create is reconciled by identity when DB finalization fails", async (t) => {
  const restore = setTestProviderConfiguration();
  t.after(restore);
  let providerRecordExists = false;
  const writeIds: Array<string | null> = [];
  const provider = {
    async findMirrorRecordByIdentity() {
      return providerRecordExists ? { id: RECORD_ID, fields: {} } : null;
    },
    async upsertMirrorRecord(_base: unknown, _table: unknown, record: { id?: string; fields: Record<string, unknown> }) {
      writeIds.push(record.id ?? null);
      providerRecordExists = true;
      return { id: record.id ?? RECORD_ID, fields: record.fields };
    },
  } as unknown as AirtableClient;

  let finalizeCalls = 0;
  const recordedLatencies: number[] = [];
  const pool = makePool(async () => {
    finalizeCalls++;
    if (finalizeCalls === 1) throw new Error("disposable simulated database finalization failure");
    return { rows: [{ status: "COMPLETED" }] };
  }, recordedLatencies);

  const first = await runN07AirtableOutboxWorkerOnce({ pool, workerRef: "worker-test-1", client: provider });
  assert.equal(first.skipped, 1, "post-write finalization failure must leave the lease recoverable");
  assert.equal(first.retryScheduled, 0, "post-write finalization failure must not immediately reschedule a create");
  assert.equal(finalizeCalls, 1, "worker must not call failure-finalize after external success");

  const second = await runN07AirtableOutboxWorkerOnce({ pool, workerRef: "worker-test-2", client: provider });
  assert.equal(second.delivered, 1);
  assert.deepEqual(writeIds, [null, RECORD_ID], "second run must patch the identity match instead of creating a second record");
  assert.equal(recordedLatencies.length, 2, "each provider attempt should record its elapsed lookup/write time");
  assert.ok(recordedLatencies.every((ms) => Number.isInteger(ms) && ms >= 0 && ms <= 60_000));
});
