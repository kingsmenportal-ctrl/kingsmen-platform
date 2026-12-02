import type { AirtableMirrorPayload, AirtableSyncTarget, AirtableWebhookReceipt } from "./airtable-types";
import { getFieldMappings } from "./airtable-field-map";

const OUTBOUND_FIELD_CLASSES = new Set(["mirror", "computed_status", "evidence_pointer"]);
const SOURCE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AirtableSyncPolicyDecision {
  allowed: boolean;
  reason: string;
  requiresOperatorReview: boolean;
  backendStateAuthoritative: true;
}

export function evaluateOutboundMirrorPolicy(
  target: AirtableSyncTarget,
  payload: AirtableMirrorPayload
): AirtableSyncPolicyDecision {
  if (target.backendStateAuthoritative !== true) {
    return {
      allowed: false,
      reason: "Backend state must remain authoritative for every Airtable sync target.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  if (!payload.idempotencyKey || payload.idempotencyKey.trim().length < 12) {
    return {
      allowed: false,
      reason: "Airtable mirror payload requires a stable idempotency key.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  if (payload.baseKey !== target.baseKey || payload.tableKey !== target.tableKey) {
    return {
      allowed: false,
      reason: "Payload target does not match sync target.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  if (target.direction !== "POSTGRES_TO_AIRTABLE") {
    return {
      allowed: false,
      reason: "Only explicitly outbound PostgreSQL-to-Airtable mirror targets are accepted.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  if (!payload.fields || typeof payload.fields !== "object" || Array.isArray(payload.fields)) {
    return {
      allowed: false,
      reason: "Mirror fields must be a JSON object.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  const supplied = Object.entries(payload.fields);
  if (supplied.length < 1 || supplied.length > 50) {
    return {
      allowed: false,
      reason: "Mirror payload must contain between 1 and 50 fields.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  const mappings = getFieldMappings(target.postgresTable).filter((mapping) =>
    mapping.writeToAirtable &&
    OUTBOUND_FIELD_CLASSES.has(mapping.fieldClass) &&
    mapping.transformRule !== "redact_sensitive"
  );
  const allowed = new Map(mappings.map((mapping) => [mapping.airtableFieldName, mapping]));
  for (const [fieldName, value] of supplied) {
    if (!allowed.has(fieldName)) {
      return {
        allowed: false,
        reason: "Payload contains an unmapped or prohibited Airtable field.",
        requiresOperatorReview: true,
        backendStateAuthoritative: true
      };
    }
    if (value !== null && !["string", "number", "boolean"].includes(typeof value)) {
      return {
        allowed: false,
        reason: "Mirror field values must be scalar.",
        requiresOperatorReview: true,
        backendStateAuthoritative: true
      };
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
      return {
        allowed: false,
        reason: "Mirror numeric fields must be finite.",
        requiresOperatorReview: true,
        backendStateAuthoritative: true
      };
    }
    if (typeof value === "string" && value.length > 2000) {
      return {
        allowed: false,
        reason: "A mirror field exceeds the configured text limit.",
        requiresOperatorReview: true,
        backendStateAuthoritative: true
      };
    }
  }
  if (Buffer.byteLength(JSON.stringify({ fields: payload.fields }), "utf8") > 16 * 1024) {
    return {
      allowed: false,
      reason: "Mirror payload exceeds the 16 KiB limit.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  const identityMapping = mappings.find((mapping) => mapping.isStableIdentity);
  if (!identityMapping || !payload.sourceRecordId || !SOURCE_UUID.test(payload.sourceRecordId)) {
    return {
      allowed: false,
      reason: "This target has no valid stable source identity configured.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }
  if (payload.fields[identityMapping.airtableFieldName] !== payload.sourceRecordId) {
    return {
      allowed: false,
      reason: "Stable external identity must match the PostgreSQL source record ID.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  return {
    allowed: true,
    reason: "Mirror write allowed. PostgreSQL remains the truth source.",
    requiresOperatorReview: target.inboundRequiresOperatorReview,
    backendStateAuthoritative: true
  };
}

export function evaluateInboundWebhookPolicy(
  target: AirtableSyncTarget,
  receipt: AirtableWebhookReceipt
): AirtableSyncPolicyDecision {
  if (target.direction === "POSTGRES_TO_AIRTABLE") {
    return {
      allowed: false,
      reason: "Inbound Airtable edits are blocked for one-way Postgres-to-Airtable mirrors.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  if (receipt.requiresOperatorReview !== true) {
    return {
      allowed: false,
      reason: "Inbound Airtable changes require operator review.",
      requiresOperatorReview: true,
      backendStateAuthoritative: true
    };
  }

  return {
    allowed: true,
    reason: "Inbound Airtable event accepted into review queue only; it cannot override backend state directly.",
    requiresOperatorReview: true,
    backendStateAuthoritative: true
  };
}