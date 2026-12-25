import { createHmac, timingSafeEqual } from "node:crypto";

export type JarvisApprovalDecision = "approve" | "deny";
export type JarvisApprovalStatus = "approved" | "denied";

export interface JarvisApprovalIdentity {
  readonly subject: string;
  readonly role: string;
}

export interface PgApprovalQueryResult<T = Record<string, unknown>> {
  readonly rows: T[];
  readonly rowCount: number | null;
}

export interface JarvisApprovalTransactionClient {
  query<T = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<PgApprovalQueryResult<T>>;
}

export interface JarvisApprovalExecutorResult {
  readonly invoked: boolean;
  readonly executed: boolean;
  readonly executionMode: "intent_only" | "not_run";
  readonly sideEffectsPerformed: false;
  readonly action?: string;
  readonly reason?: string;
}

export type JarvisApprovalStoreResult =
  | { readonly kind: "not_found" }
  | { readonly kind: "not_pending" }
  | {
      readonly kind: "decided";
      readonly commandId: string;
      readonly status: JarvisApprovalStatus;
      readonly approvedBy: string;
      readonly executor: JarvisApprovalExecutorResult;
      readonly auditRowsCreated: 1;
    };

export interface JarvisApprovalStore {
  decideJarvisCommand(input: {
    readonly commandId: string;
    readonly actorId: string;
    readonly decision: JarvisApprovalDecision;
  }): Promise<JarvisApprovalStoreResult>;
}

export interface JarvisApprovalHttpResponse {
  readonly statusCode: number;
  readonly body: Record<string, unknown>;
}

type JwtClaims = {
  sub?: unknown;
  aud?: unknown;
  iss?: unknown;
  exp?: unknown;
  nbf?: unknown;
  app_metadata?: { role?: unknown; roles?: unknown } | null;
};

const SAFE_INTENT_ACTIONS: Readonly<Record<string, string>> = Object.freeze({
  "system.health.requested": "record_health_check_intent",
  "application.evaluate.requested": "record_application_evaluation_intent",
  "candidate.profile.reviewed": "record_profile_review_intent",
  "document.uploaded": "record_document_metadata_review_intent"
});

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export function verifyJarvisApprovalBearerToken(
  authorization: string | undefined,
  secret: string | undefined,
  expectedIssuer?: string
): JarvisApprovalIdentity | null {
  if (!secret || secret.length < 32 || !authorization) return null;
  const match = authorization.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  if (!match) return null;

  const parts = match[1].split(".");
  if (parts.length !== 3) return null;
  const header = decodeJsonSegment(parts[0]);
  const claims = decodeJsonSegment(parts[1]) as JwtClaims | null;
  if (!header || header.alg !== "HS256" || !claims) return null;

  const suppliedSignature = Buffer.from(parts[2], "base64url");
  const expectedSignature = createHmac("sha256", secret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  if (suppliedSignature.length !== expectedSignature.length
    || !timingSafeEqual(suppliedSignature, expectedSignature)) return null;

  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.sub !== "string" || !claims.sub.trim()) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (typeof claims.nbf === "number" && claims.nbf > now) return null;
  const audience = claims.aud;
  if (!(audience === "authenticated" || (Array.isArray(audience) && audience.includes("authenticated")))) return null;
  if (expectedIssuer && claims.iss !== expectedIssuer) return null;

  const metadata = claims.app_metadata && typeof claims.app_metadata === "object"
    ? claims.app_metadata
    : {};
  const role = typeof metadata.role === "string"
    ? metadata.role
    : Array.isArray(metadata.roles) && metadata.roles.includes("founder")
      ? "founder"
      : "authenticated";

  return { subject: claims.sub, role };
}

export function executeSafeJarvisIntent(commandType: string, decision: JarvisApprovalDecision): JarvisApprovalExecutorResult {
  if (decision !== "approve") {
    return {
      invoked: false,
      executed: false,
      executionMode: "not_run",
      sideEffectsPerformed: false,
      reason: "decision_denied"
    };
  }

  const action = SAFE_INTENT_ACTIONS[commandType];
  if (!action) {
    return {
      invoked: true,
      executed: false,
      executionMode: "intent_only",
      sideEffectsPerformed: false,
      reason: "command_type_not_allowlisted"
    };
  }

  // This records an execution intent only. It never calls an external provider,
  // changes candidate data, submits an application, sends a message, or settles payment.
  return {
    invoked: true,
    executed: true,
    executionMode: "intent_only",
    sideEffectsPerformed: false,
    action
  };
}

export async function runJarvisCommandApprovalTransaction(
  client: JarvisApprovalTransactionClient,
  input: { readonly commandId: string; readonly actorId: string; readonly decision: JarvisApprovalDecision },
  safeExecutor: (commandType: string, decision: JarvisApprovalDecision) => JarvisApprovalExecutorResult = executeSafeJarvisIntent
): Promise<JarvisApprovalStoreResult> {
  await client.query("begin");
  try {
    const pending = await client.query<{
      command_id: string;
      command_type: string;
      correlation_id: string | null;
    }>(
      "select command_id, command_type, correlation_id from public.command_log where command_id = $1 and status = 'APPROVAL_REQUIRED' for update",
      [input.commandId]
    );
    const command = pending.rows[0];

    if (!command) {
      const existing = await client.query<{ command_id: string; status: string }>(
        "select command_id, status from public.command_log where command_id = $1 for update",
        [input.commandId]
      );
      await client.query("rollback");
      return existing.rows[0] ? { kind: "not_pending" } : { kind: "not_found" };
    }

    const nextStatus = input.decision === "approve" ? "APPROVED" : "DENIED";
    const nextApprovalStatus = input.decision === "approve" ? "APPROVED" : "REJECTED";
    const updated = await client.query<{ command_id: string }>(
      "update public.command_log set status = $2, approved_by = $3, approved_at = now() where command_id = $1 and status = 'APPROVAL_REQUIRED' returning command_id",
      [input.commandId, nextStatus, input.actorId]
    );
    if (!updated.rows[0]) {
      await client.query("rollback");
      return { kind: "not_pending" };
    }

    const approvalRequestUpdate = await client.query(
      "update public.approval_requests set status = $2, decided_by = $3, decided_at = now() where command_id = $1 and status = 'PENDING' returning command_id",
      [input.commandId, nextApprovalStatus, input.actorId]
    );
    if ((approvalRequestUpdate.rowCount ?? approvalRequestUpdate.rows.length) !== 1) {
      // A command without its matching pending approval request is inconsistent.
      // Roll back the command status change rather than accepting a partial decision.
      await client.query("rollback");
      return { kind: "not_pending" };
    }

    const executor: JarvisApprovalExecutorResult = input.decision === "approve"
      ? safeExecutor(command.command_type, input.decision)
      : {
        invoked: false,
        executed: false,
        executionMode: "not_run",
        sideEffectsPerformed: false,
        reason: "decision_denied"
      };
    await client.query(
      "update public.command_log set execution_result = $2::jsonb, executed_at = case when $3::boolean then now() else null end where command_id = $1 and status = $4 and approved_by = $5",
      [input.commandId, JSON.stringify(executor), executor.executed, nextStatus, input.actorId]
    );

    await client.query(
      "insert into public.command_audit (command_id, actor_id, decision, event_type, correlation_id, details) values ($1, $2, $3, $4, $5, $6::jsonb)",
      [
        input.commandId,
        input.actorId,
        nextStatus,
        input.decision === "approve" ? "COMMAND_APPROVED" : "COMMAND_DENIED",
        command.correlation_id,
        JSON.stringify({ commandType: command.command_type, executor })
      ]
    );
    await client.query("commit");

    return {
      kind: "decided",
      commandId: input.commandId,
      status: input.decision === "approve" ? "approved" : "denied",
      approvedBy: input.actorId,
      executor,
      auditRowsCreated: 1
    };
  } catch (error) {
    try { await client.query("rollback"); } catch { /* Preserve the original failure. */ }
    throw error;
  }
}

export async function handleJarvisCommandApproval(
  input: {
    readonly authorization?: string;
    readonly jwtSecret?: string;
    readonly expectedIssuer?: string;
    readonly commandId: string;
    readonly decision?: unknown;
  },
  store: JarvisApprovalStore
): Promise<JarvisApprovalHttpResponse> {
  if (!input.jwtSecret || input.jwtSecret.length < 32) {
    return { statusCode: 503, body: { ok: false, code: "APPROVAL_AUTH_NOT_CONFIGURED" } };
  }

  const identity = verifyJarvisApprovalBearerToken(input.authorization, input.jwtSecret, input.expectedIssuer);
  if (!identity) {
    return { statusCode: 401, body: { ok: false, code: "UNAUTHENTICATED" } };
  }
  if (identity.role !== "founder") {
    return { statusCode: 403, body: { ok: false, code: "FOUNDER_ROLE_REQUIRED" } };
  }

  if (!/^[A-Za-z0-9:_-]{1,180}$/.test(input.commandId)) {
    return { statusCode: 400, body: { ok: false, code: "INVALID_COMMAND_ID" } };
  }

  const rawDecision = input.decision === undefined ? "approve" : input.decision;
  if (rawDecision !== "approve" && rawDecision !== "deny") {
    return { statusCode: 400, body: { ok: false, code: "INVALID_APPROVAL_DECISION" } };
  }

  const result = await store.decideJarvisCommand({
    commandId: input.commandId,
    actorId: identity.subject,
    decision: rawDecision
  });

  if (result.kind === "not_found") {
    return { statusCode: 404, body: { ok: false, code: "COMMAND_NOT_FOUND" } };
  }
  if (result.kind === "not_pending") {
    return { statusCode: 400, body: { ok: false, code: "COMMAND_NOT_PENDING" } };
  }

  return {
    statusCode: 200,
    body: {
      ok: true,
      commandId: result.commandId,
      status: result.status,
      approved_by: result.approvedBy,
      executor: result.executor,
      auditRowsCreated: result.auditRowsCreated,
      generatedAtIso: new Date().toISOString()
    }
  };
}
