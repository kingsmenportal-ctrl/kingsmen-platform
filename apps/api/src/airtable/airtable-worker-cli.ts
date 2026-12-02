import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { runN07AirtableOutboxWorkerOnce, getN07WorkerRuntimeSettings, type N07SqlPool } from "./airtable-outbox-worker";

async function main(): Promise<void> {
  const settings = getN07WorkerRuntimeSettings();
  const databaseUrl = process.env.KINGSMEN_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl || (!databaseUrl.startsWith("postgresql://") && !databaseUrl.startsWith("postgres://"))) {
    throw new Error("N07 worker requires a PostgreSQL DATABASE_URL configured in the server runtime.");
  }

  const pg = require("pg") as { Pool: new (config: Record<string, unknown>) => N07SqlPool };
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    application_name: "kingsmen-n07-airtable-outbox-worker",
  });

  try {
    const summary = await runN07AirtableOutboxWorkerOnce({
      pool,
      workerRef: `n07:${hostname().slice(0, 60)}:${randomUUID()}`,
      batchSize: settings.batchSize,
      leaseSeconds: settings.leaseSeconds,
    });
    // Emit counts only. Never log payloads, record fields, request headers, or credentials.
    process.stdout.write(`${JSON.stringify({ event: "n07_outbox_batch_complete", ...summary })}\n`);
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write(`${JSON.stringify({
    event: "n07_outbox_worker_failed",
    reason: "Worker failed; sensitive connection and provider details withheld.",
    productionReady: false,
  })}\n`);
  process.exitCode = 1;
});
