import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { Pool } = require("../../apps/api/node_modules/pg");

async function main() {
  const pool = new Pool({
    host: process.env.PGHOST || "127.0.0.1",
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE || "kingsmen_n07_test",
    max: 2,
    connectionTimeoutMillis: 5_000,
  });
  const client = await pool.connect();
  try {
    for (const role of ["anon", "authenticated"]) {
      await client.query(`SET ROLE ${role}`);

      await assert.rejects(
        client.query("select * from public.n07_claim_airtable_mirror_batch('forged-client', 1, 300)"),
        (error) => error?.code === "42501",
        `${role} must not execute the privileged claim RPC`,
      );
      await assert.rejects(
        client.query("select * from public.airtable_sync_outbox limit 1"),
        (error) => error?.code === "42501",
        `${role} must not read the privileged outbox table`,
      );
      await assert.rejects(
        client.query("select * from public.n07_redrive_airtable_mirror_job('11111111-1111-4111-8111-111111111111', 'forged-actor', 'unauthorized forged redrive')"),
        (error) => error?.code === "42501",
        `${role} must not execute the privileged redrive RPC`,
      );

      await client.query("RESET ROLE");
    }

    process.stdout.write("N07 PostgreSQL authorization test passed: anon/authenticated cannot execute claim/redrive RPCs or read outbox rows.\n");
  } finally {
    await client.query("RESET ROLE").catch(() => undefined);
    client.release();
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write("N07 PostgreSQL authorization test failed; SQL diagnostics are withheld.\n");
  process.exitCode = 1;
});
