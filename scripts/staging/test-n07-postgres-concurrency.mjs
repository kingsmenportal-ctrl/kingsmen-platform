import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { Pool } = require("../../apps/api/node_modules/pg");

async function enqueue(client, sourceId, suffix) {
  const payload = {
    fields: {
      "Backend Application ID": sourceId,
      "Backend State": "READY_FOR_REVIEW",
    },
  };
  const result = await client.query(
    `select (public.n07_enqueue_airtable_mirror(
      $1::text, $2::uuid, $3::text, $4::uuid, $5::text, $6::text, $7::jsonb
    )).id::text as id`,
    [
      `n07-concurrent-${suffix}-${randomUUID()}`,
      "22222222-2222-4222-8222-222222222222",
      "applications",
      sourceId,
      "1",
      "UPSERT_MIRROR",
      JSON.stringify(payload),
    ],
  );
  assert.ok(result.rows[0]?.id, "enqueue should persist a durable job ID");
  return result.rows[0].id;
}

async function finish(client, id, worker, recordId) {
  const result = await client.query(
    `select (public.n07_finish_airtable_mirror_job(
      $1::uuid, $2::text, true, null, null, 200, $3::text, true, null
    )).status as status`,
    [id, worker, recordId],
  );
  assert.equal(result.rows[0]?.status, "COMPLETED");
}

async function main() {
  const pool = new Pool({
    host: process.env.PGHOST || "127.0.0.1",
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE || "kingsmen_n07_test",
    max: 3,
    connectionTimeoutMillis: 5_000,
  });
  const first = await pool.connect();
  const second = await pool.connect();
  let transactionOpen = false;
  try {
    await first.query("SET ROLE service_role");
    await second.query("SET ROLE service_role");

    const firstSource = randomUUID();
    const secondSource = randomUUID();
    const firstId = await enqueue(first, firstSource, "first");
    const secondId = await enqueue(first, secondSource, "second");

    // Hold the oldest candidate row in one session while another worker claims.
    await first.query("BEGIN");
    transactionOpen = true;
    const locked = await first.query(
      "select id::text from public.airtable_sync_outbox where id = $1::uuid for update",
      [firstId],
    );
    assert.equal(locked.rows[0]?.id, firstId);

    const claimed = await second.query(
      "select * from public.n07_claim_airtable_mirror_batch($1::text, 1, 300)",
      ["n07-concurrency-worker-b"],
    );
    assert.equal(claimed.rows.length, 1, "worker B should claim one unlocked job");
    assert.equal(claimed.rows[0].id, secondId, "SKIP LOCKED must skip the row held by worker A");
    await finish(second, secondId, "n07-concurrency-worker-b", `rec${"B".repeat(14)}`);

    await first.query("COMMIT");
    transactionOpen = false;

    const reclaimed = await first.query(
      "select * from public.n07_claim_airtable_mirror_batch($1::text, 1, 300)",
      ["n07-concurrency-worker-a"],
    );
    assert.equal(reclaimed.rows.length, 1, "worker A's event must remain recoverable");
    assert.equal(reclaimed.rows[0].id, firstId, "the previously locked job must remain claimable");
    await finish(first, firstId, "n07-concurrency-worker-a", `rec${"C".repeat(14)}`);

    // Two concurrent enqueue calls with independent idempotency keys but the
    // same entity version must serialize to one durable event identity.
    const sharedSource = randomUUID();
    const [dedupeA, dedupeB] = await Promise.all([
      enqueue(first, sharedSource, "version-race-a"),
      enqueue(second, sharedSource, "version-race-b"),
    ]);
    assert.equal(dedupeA, dedupeB, "unique entity-version constraint must deduplicate concurrent enqueues");
    const dedupeClaim = await first.query(
      "select * from public.n07_claim_airtable_mirror_batch($1::text, 1, 300)",
      ["n07-concurrency-dedupe-worker"],
    );
    assert.equal(dedupeClaim.rows.length, 1);
    assert.equal(dedupeClaim.rows[0].id, dedupeA);
    await finish(first, dedupeA, "n07-concurrency-dedupe-worker", `rec${"D".repeat(14)}`);

    process.stdout.write("N07 PostgreSQL concurrency test passed: SKIP LOCKED prevented duplicate claims and unique source-version identity prevented concurrent duplicate enqueues.\\n");
  } finally {
    if (transactionOpen) await first.query("ROLLBACK").catch(() => undefined);
    first.release();
    second.release();
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write("N07 PostgreSQL concurrency test failed; database/provider diagnostics are withheld.\n");
  process.exitCode = 1;
});
