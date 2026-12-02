import type { AirtableMirrorPayload } from "./airtable-types";

export interface AirtableOutboxEntry {
  idempotencyKey: string;
  payload: AirtableMirrorPayload;
  status: "PENDING" | "LOCKED" | "COMPLETED" | "FAILED" | "DEAD_LETTER";
  attempts: number;
  nextAttemptAt: string;
}

export interface AirtableRetryPolicy {
  /** Current time is injectable so retry calculations remain deterministic in tests. */
  now?: Date;
  /** Random source is injectable; production defaults to Math.random. */
  random?: () => number;
  /** A provider Retry-After hint, in milliseconds. */
  retryAfterMs?: number;
  /** Set false for permanent failures and ambiguous creates that require reconciliation. */
  retryable?: boolean;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
}

const DEFAULT_BASE_DELAY_MS = 1_500;
const DEFAULT_MAX_DELAY_MS = 60_000;
const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_RETRY_AFTER_MS = 3_600_000;

export function buildAirtableOutboxEntry(payload: AirtableMirrorPayload): AirtableOutboxEntry {
  if (!payload.idempotencyKey || payload.idempotencyKey.trim().length < 12) {
    throw new Error("Airtable outbox entry requires a stable idempotency key.");
  }

  return {
    idempotencyKey: payload.idempotencyKey,
    payload,
    status: "PENDING",
    attempts: 0,
    nextAttemptAt: new Date().toISOString()
  };
}

/** Retry only due work that has not exhausted the configured attempt budget. */
export function shouldRetryAirtableOutboxEntry(
  entry: AirtableOutboxEntry,
  now: Date = new Date(),
  maxAttempts = DEFAULT_MAX_ATTEMPTS
): boolean {
  if (entry.status !== "PENDING" && entry.status !== "FAILED") return false;
  if (!Number.isInteger(entry.attempts) || entry.attempts < 0 || entry.attempts >= maxAttempts) return false;
  const dueAt = Date.parse(entry.nextAttemptAt);
  return Number.isFinite(dueAt) && dueAt <= now.getTime();
}

/**
 * Bounded exponential backoff with full-window jitter and provider Retry-After support.
 * Permanent errors and ambiguous create outcomes are dead-lettered immediately so
 * a caller cannot blindly repeat a potentially successful non-idempotent create.
 */
export function calculateAirtableRetryDelayMs(
  attempt: number,
  policy: Pick<AirtableRetryPolicy, "random" | "retryAfterMs" | "baseDelayMs" | "maxDelayMs"> = {}
): number {
  const baseDelayMs = policy.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxDelayMs = policy.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  if (!Number.isInteger(attempt) || attempt < 1) throw new Error("Retry attempt must be a positive integer.");
  if (!Number.isInteger(baseDelayMs) || baseDelayMs < 1 || !Number.isInteger(maxDelayMs) || maxDelayMs < baseDelayMs) {
    throw new Error("Retry delay bounds are invalid.");
  }

  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.min(attempt - 1, 30));
  const random = policy.random ?? Math.random;
  const sample = random();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) throw new Error("Retry jitter source must return a value in [0, 1).");
  const jittered = Math.floor(exponential * (0.5 + sample));
  const retryAfter = policy.retryAfterMs === undefined
    ? 0
    : Math.min(MAX_RETRY_AFTER_MS, Math.max(0, policy.retryAfterMs));
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(jittered, retryAfter));
}

function isPermanentFailure(error: string): boolean {
  return /\b(CONFIGURATION|INVALID_DESTINATION|INVALID_PAYLOAD|AUTHENTICATION|AUTHORIZATION|VALIDATION|CONFLICT|NOT_FOUND|AMBIGUOUS_OUTCOME|RESPONSE_INVALID|RESPONSE_TOO_LARGE)\b/i.test(error);
}

export function markAirtableOutboxFailure(
  entry: AirtableOutboxEntry,
  error: string,
  policy: AirtableRetryPolicy = {}
): AirtableOutboxEntry {
  const attempts = entry.attempts + 1;
  const maxAttempts = policy.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new Error("Airtable retry maxAttempts must be between 1 and 10.");
  }

  const retryable = policy.retryable ?? !isPermanentFailure(error);
  const exhausted = attempts >= maxAttempts;
  if (!retryable || exhausted) {
    return {
      ...entry,
      status: "DEAD_LETTER",
      attempts,
      nextAttemptAt: (policy.now ?? new Date()).toISOString()
    };
  }

  const now = policy.now ?? new Date();
  const delayMs = calculateAirtableRetryDelayMs(attempts, {
    random: policy.random,
    retryAfterMs: policy.retryAfterMs,
    baseDelayMs: policy.baseDelayMs,
    maxDelayMs: policy.maxDelayMs
  });
  return {
    ...entry,
    status: "FAILED",
    attempts,
    nextAttemptAt: new Date(now.getTime() + delayMs).toISOString()
  };
}
