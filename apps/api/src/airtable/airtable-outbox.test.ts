import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAirtableOutboxEntry,
  calculateAirtableRetryDelayMs,
  markAirtableOutboxFailure,
  shouldRetryAirtableOutboxEntry,
} from "./airtable-outbox";
import type { AirtableMirrorPayload } from "./airtable-types";

const NOW = new Date("2026-12-02T12:00:00.000Z");
const payload: AirtableMirrorPayload = {
  idempotencyKey: "n07-test-idempotency-0001",
  baseKey: "applications_hub",
  tableKey: "applications",
  sourceTable: "applications",
  sourceRecordId: "33333333-3333-4333-8333-333333333333",
  operation: "UPSERT_MIRROR",
  fields: { "Backend Application ID": "33333333-3333-4333-8333-333333333333" },
};

test("outbox entry requires stable idempotency identity and starts pending", () => {
  const entry = buildAirtableOutboxEntry(payload);
  assert.equal(entry.idempotencyKey, payload.idempotencyKey);
  assert.equal(entry.status, "PENDING");
  assert.equal(entry.attempts, 0);
  assert.ok(Number.isFinite(Date.parse(entry.nextAttemptAt)));
  assert.throws(() => buildAirtableOutboxEntry({ ...payload, idempotencyKey: "short" }), /idempotency key/i);
});

test("retry delay is bounded exponential backoff with deterministic jitter", () => {
  assert.equal(calculateAirtableRetryDelayMs(1, { random: () => 0, baseDelayMs: 1_000, maxDelayMs: 8_000 }), 500);
  assert.equal(calculateAirtableRetryDelayMs(1, { random: () => 0.999, baseDelayMs: 1_000, maxDelayMs: 8_000 }), 1_499);
  assert.equal(calculateAirtableRetryDelayMs(4, { random: () => 0.5, baseDelayMs: 1_000, maxDelayMs: 8_000 }), 8_000);
  assert.equal(calculateAirtableRetryDelayMs(2, { random: () => 0, retryAfterMs: 5_000, baseDelayMs: 1_000 }), 5_000);
  assert.equal(calculateAirtableRetryDelayMs(2, { random: () => 0, retryAfterMs: 9_000_000 }), 3_600_000);
  assert.throws(() => calculateAirtableRetryDelayMs(0), /positive integer/i);
});

test("transient failure schedules a retry using injected clock and random source", () => {
  const entry = buildAirtableOutboxEntry(payload);
  const failed = markAirtableOutboxFailure(entry, "TRANSIENT", {
    now: NOW,
    random: () => 0.5,
    baseDelayMs: 1_000,
    maxDelayMs: 8_000,
  });
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.attempts, 1);
  assert.equal(failed.nextAttemptAt, "2026-12-02T12:00:01.000Z");
  assert.equal(shouldRetryAirtableOutboxEntry(failed, new Date("2026-12-02T12:00:00.999Z")), false);
  assert.equal(shouldRetryAirtableOutboxEntry(failed, new Date("2026-12-02T12:00:01.000Z")), true);
});

test("permanent authorization/configuration failures do not retry", () => {
  for (const error of ["AUTHENTICATION", "AUTHORIZATION", "INVALID_DESTINATION", "VALIDATION", "RESPONSE_INVALID"]) {
    const failed = markAirtableOutboxFailure(buildAirtableOutboxEntry(payload), error, { now: NOW });
    assert.equal(failed.status, "DEAD_LETTER", error);
    assert.equal(shouldRetryAirtableOutboxEntry(failed, new Date("2030-01-01T00:00:00.000Z")), false);
  }
});

test("ambiguous create outcome is quarantined instead of blindly retried", () => {
  const failed = markAirtableOutboxFailure(buildAirtableOutboxEntry(payload), "AMBIGUOUS_OUTCOME", { now: NOW });
  assert.equal(failed.status, "DEAD_LETTER");
  assert.equal(failed.attempts, 1);
});

test("attempt budget is bounded and never resets the logical idempotency key", () => {
  let entry = buildAirtableOutboxEntry(payload);
  for (let i = 0; i < 5; i++) {
    entry = markAirtableOutboxFailure(entry, "TRANSIENT", { now: NOW, random: () => 0.5 });
  }
  assert.equal(entry.status, "DEAD_LETTER");
  assert.equal(entry.attempts, 5);
  assert.equal(entry.idempotencyKey, payload.idempotencyKey);
  assert.equal(shouldRetryAirtableOutboxEntry(entry, new Date("2030-01-01T00:00:00.000Z")), false);
});

test("delivered and leased entries are not retryable regardless of timestamp", () => {
  const entry = buildAirtableOutboxEntry(payload);
  assert.equal(shouldRetryAirtableOutboxEntry({ ...entry, status: "COMPLETED" }, new Date("2030-01-01T00:00:00.000Z")), false);
  assert.equal(shouldRetryAirtableOutboxEntry({ ...entry, status: "LOCKED" }, new Date("2030-01-01T00:00:00.000Z")), false);
});
