import assert from "node:assert/strict";
import test from "node:test";
import { getAirtableSyncTarget } from "./airtable-sync-targets";
import { prepareAirtableMirrorWrite } from "./airtable-repository";

test("policy-only helper never reports an outbox insert or queue acceptance", () => {
  const target = getAirtableSyncTarget("applications_hub", "applications");
  const result = prepareAirtableMirrorWrite(target, {
    idempotencyKey: "n07-policy-validation-only-0001",
    baseKey: "applications_hub",
    tableKey: "applications",
    sourceTable: "applications",
    sourceRecordId: "33333333-3333-4333-8333-333333333333",
    operation: "UPSERT_MIRROR",
    fields: {
      "Backend Application ID": "33333333-3333-4333-8333-333333333333",
      "Backend State": "READY_FOR_REVIEW"
    }
  });
  assert.equal(result.policyAllowed, true);
  assert.equal(result.accepted, false);
  assert.equal(result.queued, false);
  assert.match(result.reason, /did not persist an outbox event/i);
});

test("policy-denied helper explicitly returns no queued event", () => {
  const target = getAirtableSyncTarget("applications_hub", "applications");
  const result = prepareAirtableMirrorWrite(target, {
    idempotencyKey: "n07-policy-denial-0001",
    baseKey: "applications_hub",
    tableKey: "applications",
    sourceTable: "applications",
    sourceRecordId: "33333333-3333-4333-8333-333333333333",
    operation: "UPSERT_MIRROR",
    fields: { "Service Role Key": "forbidden" }
  });
  assert.equal(result.policyAllowed, false);
  assert.equal(result.accepted, false);
  assert.equal(result.queued, false);
});
