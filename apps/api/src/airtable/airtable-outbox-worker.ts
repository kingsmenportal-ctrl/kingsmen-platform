import { AirtableApiError, AirtableClient } from "./airtable-client";
import { checkAirtableRuntimeHealth } from "./airtable-health";
import { getAirtableSyncTarget } from "./airtable-sync-targets";
import { getFieldMappings } from "./airtable-field-map";
import type { AirtableBaseKey } from "./airtable-types";

export interface N07SqlPool {
  query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  end(): Promise<void>;
}

export interface N07OutboxJob {
  id: string;
  event_type: "airtable.mirror.created" | "airtable.mirror.updated" | "airtable.mirror.archived" | "airtable.mirror.upserted";
  schema_version: number;
  correlation_id: string | null;
  sync_target_id: string;
  source_table: string;
  source_record_id: string;
  source_version: string | null;
  source_version_order: string | number | null;
  operation: "CREATE_MIRROR" | "UPDATE_MIRROR" | "ARCHIVE_MIRROR" | "UPSERT_MIRROR";
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  airtable_record_id: string | null;
}

type TargetRow = {
  id: string;
  base_key: string;
  table_key: string;
  table_name: string;
  postgres_table: string;
  direction: string;
  target_active: boolean;
  backend_state_authoritative: boolean;
  base_active: boolean;
  mirror_allowed: boolean;
  outbound_allowed: boolean;
  stores_secrets: boolean;
};

export interface N07WorkerSummary {
  claimed: number;
  delivered: number;
  retryScheduled: number;
  deadLettered: number;
  superseded: number;
  skipped: number;
  productionReady: false;
}

export interface N07WorkerOptions {
  pool: N07SqlPool;
  workerRef: string;
  batchSize?: number;
  leaseSeconds?: number;
  client?: AirtableClient;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function parseBoundedInteger(value: string | undefined, fallback: number, min: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function errorDetails(error: unknown): {
  code: string;
  safeMessage: string;
  httpStatus: number | null;
  retryable: boolean;
  retryAfterSeconds: number | null;
} {
  if (error instanceof AirtableApiError) {
    return {
      code: error.code,
      safeMessage: error.message.slice(0, 300),
      httpStatus: error.httpStatus ?? null,
      retryable: error.retryable,
      retryAfterSeconds: error.retryAfterMs === undefined
        ? null
        : Math.min(3600, Math.max(0, Math.ceil(error.retryAfterMs / 1000))),
    };
  }
  return {
    // Unknown exceptions can include a transient database/read failure. All
    // payload/target validation paths above are explicitly classified, so an
    // unknown runtime failure must not immediately destroy a durable event.
    code: "N07_TRANSIENT_WORKER_ERROR",
    safeMessage: "Worker encountered an unexpected internal error; sensitive details withheld.",
    httpStatus: null,
    retryable: true,
    retryAfterSeconds: null,
  };
}

async function targetForJob(pool: N07SqlPool, syncTargetId: string): Promise<{ row: TargetRow; baseKey: AirtableBaseKey; tableName: string; postgresTable: string }> {
  const result = await pool.query<TargetRow>(
    `select
       t.id, t.base_key, t.table_key, t.table_name, t.postgres_table, t.direction,
       t.is_active as target_active, t.backend_state_authoritative,
       b.is_active as base_active, b.mirror_allowed, b.outbound_allowed, b.stores_secrets
     from public.airtable_sync_targets t
     join public.airtable_base_registry b on b.base_key = t.base_key
     where t.id = $1
     limit 1`,
    [syncTargetId],
  );
  const row = result.rows[0];
  if (
    !row ||
    !row.target_active ||
    !row.base_active ||
    !row.mirror_allowed ||
    !row.outbound_allowed ||
    row.stores_secrets ||
    !row.backend_state_authoritative ||
    row.direction !== "POSTGRES_TO_AIRTABLE"
  ) {
    throw new AirtableApiError("INVALID_DESTINATION", "N07 target is inactive or not an approved outbound mirror.");
  }

  const mapped = getAirtableSyncTarget(row.base_key, row.table_key);
  if (
    mapped.baseKey !== row.base_key ||
    mapped.tableKey !== row.table_key ||
    mapped.tableName !== row.table_name ||
    mapped.postgresTable !== row.postgres_table ||
    mapped.direction !== "POSTGRES_TO_AIRTABLE" ||
    mapped.backendStateAuthoritative !== true
  ) {
    throw new AirtableApiError("INVALID_DESTINATION", "N07 target registry does not match the committed allowlist.");
  }
  return { row, baseKey: mapped.baseKey, tableName: mapped.tableName, postgresTable: mapped.postgresTable };
}

async function finalize(
  pool: N07SqlPool,
  job: N07OutboxJob,
  workerRef: string,
  input: {
    succeeded: boolean;
    errorCode?: string | null;
    safeMessage?: string | null;
    httpStatus?: number | null;
    recordId?: string | null;
    retryable?: boolean;
    retryAfterSeconds?: number | null;
  },
): Promise<string> {
  const result = await pool.query<{ status: string }>(
    `select (public.n07_finish_airtable_mirror_job(
      $1::uuid, $2::text, $3::boolean, $4::text, $5::text,
      $6::integer, $7::text, $8::boolean, $9::integer
    )).status as status`,
    [
      job.id,
      workerRef,
      input.succeeded,
      input.errorCode ?? null,
      input.safeMessage ?? null,
      input.httpStatus ?? null,
      input.recordId ?? null,
      input.retryable ?? false,
      input.retryAfterSeconds ?? null,
    ],
  );
  return result.rows[0]?.status ?? "UNKNOWN";
}

async function recordProviderLatency(
  pool: N07SqlPool,
  job: N07OutboxJob,
  workerRef: string,
  latencyMs: number,
): Promise<void> {
  const bounded = Math.min(60_000, Math.max(0, Math.round(latencyMs)));
  await pool.query(
    `update public.airtable_sync_attempts
        set provider_latency_ms = $4::integer
      where outbox_id = $1::uuid
        and attempt_no = $2::integer
        and worker_ref = $3::text
        and status = 'PROCESSING'
        and exists (
          select 1 from public.airtable_sync_outbox o
           where o.id = $1::uuid
             and o.status = 'LOCKED'
             and o.locked_by = $3::text
             and o.lease_expires_at > now()
        )`,
    [job.id, job.attempts, workerRef, bounded],
  );
}

async function processJob(
  pool: N07SqlPool,
  client: AirtableClient,
  job: N07OutboxJob,
  workerRef: string,
): Promise<"delivered" | "retrying" | "dead_lettered" | "superseded" | "skipped"> {
  const supersede = await pool.query<{ id: string | null; status: string | null }>(
    `with checked as materialized (
       select public.n07_supersede_stale_airtable_mirror_job($1::uuid, $2::text) as row_value
     )
     select (row_value).id as id, (row_value).status as status from checked`,
    [job.id, workerRef],
  );
  if (supersede.rows[0]?.id) return "superseded";

  // The supersede RPC returns NULL when there is no newer event and also when
  // this worker's lease is no longer valid. Never treat NULL alone as proof
  // that it is safe to make an external request.
  let leaseCheck: { rows: Array<{ valid: boolean }> };
  try {
    leaseCheck = await pool.query<{ valid: boolean }>(
      `select exists (
         select 1 from public.airtable_sync_outbox
         where id = $1::uuid
           and status = 'LOCKED'
           and locked_by = $2::text
           and lease_expires_at > now()
       ) as valid`,
      [job.id, workerRef],
    );
  } catch {
    return "skipped";
  }
  if (leaseCheck.rows[0]?.valid !== true) return "skipped";

  let result: { id?: string; fields: Record<string, unknown> };
  let providerStartedAt: number | null = null;
  let providerLatencyMs: number | null = null;
  try {
    const target = await targetForJob(pool, job.sync_target_id);
    const payload = asObject(job.payload);
    const fields = payload ? asObject(payload.fields) ?? payload : null;
    if (!fields) {
      throw new AirtableApiError("INVALID_PAYLOAD", "N07 event payload must contain an approved fields object.");
    }
    if (job.source_table !== target.postgresTable) {
      throw new AirtableApiError("INVALID_DESTINATION", "N07 event source does not match its approved target.");
    }

    if (job.operation === "ARCHIVE_MIRROR") {
      throw new AirtableApiError("INVALID_DESTINATION", "This target has no approved archive field mapping; event quarantined.");
    }
    if (job.airtable_record_id && !/^rec[A-Za-z0-9]{8,30}$/.test(job.airtable_record_id)) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Stored Airtable record mapping is invalid.");
    }

    // A create is only safe for targets with a verified, unique identity field.
    // Reconcile by that identity before every create/retry so a lost provider
    // response or failed DB finalize cannot cause blind duplicate creation.
    const identityMapping = getFieldMappings(target.postgresTable).find((mapping) =>
      mapping.isStableIdentity &&
      mapping.writeToAirtable &&
      mapping.airtableFieldName.length > 0
    );
    if (!identityMapping) {
      throw new AirtableApiError("INVALID_DESTINATION", "This Airtable target has no approved stable-identity reconciliation mapping.");
    }
    const identityValue = fields[identityMapping.airtableFieldName];
    if (typeof identityValue !== "string" || identityValue !== job.source_record_id) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Stable mirror identity must exactly match the source record ID.");
    }

    providerStartedAt = performance.now();
    const matched = await client.findMirrorRecordByIdentity(
      target.baseKey,
      target.tableName,
      identityMapping.airtableFieldName,
      identityValue,
    );
    if (job.airtable_record_id && matched && matched.id !== job.airtable_record_id) {
      throw new AirtableApiError("CONFLICT", "Stored Airtable mapping disagrees with the unique external identity.");
    }
    const externalRecordId = job.airtable_record_id ?? matched?.id;
    if (job.operation === "UPDATE_MIRROR" && !externalRecordId) {
      throw new AirtableApiError("NOT_FOUND", "Update event has no existing Airtable record for its stable identity.");
    }

    result = await client.upsertMirrorRecord(target.baseKey, target.tableName, {
      id: externalRecordId,
      fields,
    });
    providerLatencyMs = Math.min(60_000, Math.max(0, Math.round(performance.now() - providerStartedAt)));
    await recordProviderLatency(pool, job, workerRef, providerLatencyMs).catch(() => undefined);
  } catch (error) {
    if (providerStartedAt !== null && providerLatencyMs === null) {
      providerLatencyMs = Math.min(60_000, Math.max(0, Math.round(performance.now() - providerStartedAt)));
      await recordProviderLatency(pool, job, workerRef, providerLatencyMs).catch(() => undefined);
    }
    const details = errorDetails(error);
    let status: string;
    try {
      status = await finalize(pool, job, workerRef, {
        succeeded: false,
        errorCode: details.code,
        safeMessage: details.safeMessage,
        httpStatus: details.httpStatus,
        retryable: details.retryable,
        retryAfterSeconds: details.retryAfterSeconds,
      });
    } catch {
      // A lost/expired lease or database finalization outage must not let a
      // stale worker write externally or prevent later batch items from running.
      return "skipped";
    }
    return status === "DEAD_LETTER" ? "dead_lettered" : status === "PENDING" ? "retrying" : "skipped";
  }

  // Do not turn a successful external write into a retry when DB finalization
  // fails. Let the lease expire; the next worker reconciles by stable identity
  // before it can perform a create, preventing an automatic duplicate POST.
  try {
    await finalize(pool, job, workerRef, {
      succeeded: true,
      httpStatus: 200,
      recordId: result.id,
    });
    return "delivered";
  } catch {
    return "skipped";
  }
}

/**
 * Processes a bounded batch from the PostgreSQL outbox. Calls are sequential by
 * design so this worker cannot fan out and exhaust the database connection pool.
 * The caller must set both live-write gates explicitly before creating a runtime.
 */
export async function runN07AirtableOutboxWorkerOnce(options: N07WorkerOptions): Promise<N07WorkerSummary> {
  // Enforce both gates here as well as in the CLI; importing this function must
  // never be a way to bypass the operator's explicit live-write decision.
  const runtimeSettings = getN07WorkerRuntimeSettings();
  const batchSize = options.batchSize ?? runtimeSettings.batchSize;
  const leaseSeconds = options.leaseSeconds ?? runtimeSettings.leaseSeconds;
  if (!options.workerRef || options.workerRef.trim().length < 3 || options.workerRef.length > 120) {
    throw new Error("N07 worker requires a bounded worker reference.");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 50) {
    throw new Error("N07 batch size must be between 1 and 50.");
  }
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) {
    throw new Error("N07 lease duration must be between 30 and 900 seconds.");
  }

  const health = checkAirtableRuntimeHealth();
  if (!health.readyForMirrorWrites) {
    throw new Error("N07 worker blocked: Airtable API key and all approved base IDs must be configured.");
  }
  const client = options.client ?? new AirtableClient();

  const claimed = await options.pool.query<N07OutboxJob>(
    "select * from public.n07_claim_airtable_mirror_batch($1::text, $2::integer, $3::integer)",
    [options.workerRef, batchSize, leaseSeconds],
  );
  const summary: N07WorkerSummary = {
    claimed: claimed.rows.length,
    delivered: 0,
    retryScheduled: 0,
    deadLettered: 0,
    superseded: 0,
    skipped: 0,
    productionReady: false,
  };

  for (const job of claimed.rows) {
    let result: "delivered" | "retrying" | "dead_lettered" | "superseded" | "skipped";
    try {
      result = await processJob(options.pool, client, job, options.workerRef);
    } catch {
      // A poison event or per-event SQL issue must not abort unrelated jobs in
      // the batch. Its valid lease will expire for safe retry/recovery.
      summary.skipped++;
      continue;
    }
    if (result === "delivered") summary.delivered++;
    else if (result === "retrying") summary.retryScheduled++;
    else if (result === "dead_lettered") summary.deadLettered++;
    else if (result === "superseded") summary.superseded++;
    else summary.skipped++;
  }
  return summary;
}

export function getN07WorkerRuntimeSettings(env: NodeJS.ProcessEnv = process.env) {
  if (env.AIRTABLE_SYNC_WORKER_ENABLED !== "true" || env.AIRTABLE_LIVE_WRITES_ENABLED !== "true") {
    throw new Error("N07 worker is disabled; explicitly enable both AIRTABLE_SYNC_WORKER_ENABLED and AIRTABLE_LIVE_WRITES_ENABLED.");
  }
  return {
    batchSize: parseBoundedInteger(env.N07_AIRTABLE_BATCH_SIZE, 10, 1, 50),
    leaseSeconds: parseBoundedInteger(env.N07_AIRTABLE_LEASE_SECONDS, 300, 30, 900),
  };
}
