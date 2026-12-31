const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Vary: "Authorization"
} as const;

const MAX_BODY_BYTES = 4 * 1024;
const COMMAND_ID_PATTERN = /^[A-Za-z0-9:_-]{1,180}$/;
const BEARER_PATTERN = /^Bearer\s+[A-Za-z0-9._~-]+$/i;
const RELAYABLE_STATUSES = new Set([200, 400, 401, 403, 404, 503]);
type JsonObject = Record<string, unknown>;

function errorResponse(status: number, code: string) {
  return Response.json({
    ok: false,
    productionReady: false,
    code,
    founderApprovalRecorded: false,
    serviceRoleVisibleToBrowser: false
  }, { status, headers: NO_STORE_HEADERS });
}

async function readBoundedJson(request: Request): Promise<JsonObject> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > MAX_BODY_BYTES) throw new Error("BODY_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_JSON_BODY");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("INVALID_JSON_BODY"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("INVALID_APPROVAL_BODY");
  return parsed as JsonObject;
}

function trustedApiBase(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
    const localHttp = parsed.protocol === "http:" && localHosts.has(parsed.hostname);
    if (parsed.protocol !== "https:" && !localHttp) return null;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
    return parsed;
  } catch { return null; }
}

function safeUpstreamBody(value: unknown, commandId: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, code: "INVALID_APPROVAL_UPSTREAM_RESPONSE", commandId };
  }
  const body = value as JsonObject;
  const result: JsonObject = { ok: body.ok === true, commandId, serviceRoleVisibleToBrowser: false };
  if (typeof body.code === "string" && /^[A-Z0-9_]{1,80}$/.test(body.code)) result.code = body.code;
  if (body.status === "approved" || body.status === "denied") result.status = body.status;
  if (typeof body.approved_by === "string") result.approved_by = body.approved_by;
  if (body.auditRowsCreated === 1) result.auditRowsCreated = 1;
  if (typeof body.generatedAtIso === "string") result.generatedAtIso = body.generatedAtIso;
  const executor = body.executor;
  if (executor && typeof executor === "object" && !Array.isArray(executor)) {
    const raw = executor as JsonObject;
    const safeExecutor: JsonObject = {
      invoked: raw.invoked === true,
      executed: raw.executed === true,
      executionMode: raw.executionMode === "intent_only" ? "intent_only" : "not_run",
      sideEffectsPerformed: raw.sideEffectsPerformed === false
    };
    if (typeof raw.action === "string" && /^[a-z0-9_]{1,80}$/.test(raw.action)) safeExecutor.action = raw.action;
    if (typeof raw.reason === "string" && /^[a-z0-9_]{1,80}$/.test(raw.reason)) safeExecutor.reason = raw.reason;
    result.executor = safeExecutor;
  }
  return result;
}

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!BEARER_PATTERN.test(authorization)) return errorResponse(401, "UNAUTHENTICATED");
  let body: JsonObject;
  try { body = await readBoundedJson(request); }
  catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "BODY_TOO_LARGE") return errorResponse(413, "REQUEST_BODY_TOO_LARGE");
    return errorResponse(400, message === "INVALID_APPROVAL_BODY" ? message : "INVALID_JSON_BODY");
  }
  const commandId = body.commandId;
  if (typeof commandId !== "string" || !COMMAND_ID_PATTERN.test(commandId)) return errorResponse(400, "INVALID_COMMAND_ID");
  const decision = body.decision === undefined ? "approve" : body.decision;
  if (decision !== "approve" && decision !== "deny") return errorResponse(400, "INVALID_APPROVAL_DECISION");

  const apiBase = trustedApiBase(process.env.KINGSMEN_API_BASE_URL);
  if (!apiBase) return errorResponse(503, "APPROVAL_API_NOT_CONFIGURED");
  const upstreamUrl = new URL("/api/commands/" + encodeURIComponent(commandId) + "/approve", apiBase);
  const correlationId = request.headers.get("x-correlation-id");
  const headers: Record<string, string> = { authorization, "content-type": "application/json" };
  if (correlationId && /^[A-Za-z0-9._:-]{1,128}$/.test(correlationId)) headers["x-correlation-id"] = correlationId;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ decision }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return errorResponse(timedOut ? 504 : 502, timedOut ? "APPROVAL_UPSTREAM_TIMEOUT" : "APPROVAL_UPSTREAM_UNAVAILABLE");
  }
  let upstreamBody: unknown;
  try { upstreamBody = await upstream.json(); }
  catch { return errorResponse(502, "INVALID_APPROVAL_UPSTREAM_RESPONSE"); }

  const responseBody = safeUpstreamBody(upstreamBody, commandId);
  if (upstream.status === 200 && responseBody.ok !== true) return errorResponse(502, "INVALID_APPROVAL_UPSTREAM_RESPONSE");
  const status = RELAYABLE_STATUSES.has(upstream.status) ? upstream.status : upstream.status >= 500 ? 502 : 400;
  if (status !== 200) responseBody.ok = false;
  return Response.json(responseBody, { status, headers: NO_STORE_HEADERS });
}
