import type { AirtableMirrorPayload, AirtableSyncTarget } from "./airtable-types";
import { evaluateOutboundMirrorPolicy } from "./airtable-sync-policy";
import { buildAirtableOutboxEntry } from "./airtable-outbox";

export interface AirtableRepositoryWriteResult {
  /** True only when a durable outbox row was inserted; this helper never inserts one. */
  accepted: boolean;
  /** Reports pure policy validation independently from durable queue persistence. */
  policyAllowed: boolean;
  queued: false;
  reason: string;
  idempotencyKey: string;
}

export function prepareAirtableMirrorWrite(
  target: AirtableSyncTarget,
  payload: AirtableMirrorPayload
): AirtableRepositoryWriteResult {
  const decision = evaluateOutboundMirrorPolicy(target, payload);
  if (!decision.allowed) {
    return {
      accepted: false,
      policyAllowed: false,
      queued: false,
      reason: decision.reason,
      idempotencyKey: payload.idempotencyKey
    };
  }

  buildAirtableOutboxEntry(payload);

  return {
    accepted: false,
    policyAllowed: true,
    queued: false,
    reason: "Policy validation passed, but this helper did not persist an outbox event. Use the trusted transactional enqueue path; no delivery is claimed.",
    idempotencyKey: payload.idempotencyKey
  };
}