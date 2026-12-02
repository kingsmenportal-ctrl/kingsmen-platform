const MAX_BODY_BYTES = 16 * 1024;

type BoundedBodyResult =
  | { kind: "ok"; text: string }
  | { kind: "too_large" }
  | { kind: "invalid_utf8" }
  | { kind: "read_failed" };

async function readBoundedBody(request: Request, limitBytes: number): Promise<BoundedBodyResult> {
  if (!request.body) return { kind: "ok", text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > limitBytes) {
        await reader.cancel().catch(() => undefined);
        return { kind: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { kind: "read_failed" };
  } finally {
    reader.releaseLock();
  }

  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { kind: "ok", text: new TextDecoder("utf-8", { fatal: true }).decode(bodyBytes) };
  } catch {
    return { kind: "invalid_utf8" };
  }
}

export async function POST(request: Request) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength.trim())) {
      return Response.json(
        { ok: false, productionReady: false, error: "Invalid Content-Length header", queued: false },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (Number(declaredLength) > MAX_BODY_BYTES) {
      return Response.json(
        { ok: false, productionReady: false, error: "Request body exceeds the N07 limit", queued: false },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const read = await readBoundedBody(request, MAX_BODY_BYTES);
  if (read.kind === "too_large") {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body exceeds the N07 limit", queued: false },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (read.kind === "invalid_utf8") {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body must be valid UTF-8", queued: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (read.kind === "read_failed") {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body could not be read", queued: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body must be valid JSON", queued: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body must be a JSON object", queued: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Deliberately fail closed: this route is not the same transaction as a
  // protected domain mutation and cannot prove that the durable event committed.
  return Response.json(
    {
      ok: false,
      productionReady: false,
      boundary: "N07 durable outbox enqueue is not enabled on this HTTP route",
      reason: "TRANSACTIONAL_QUEUE_ADAPTER_NOT_VERIFIED",
      mirrorOnly: true,
      postgresTruthPreserved: true,
      airtableTruthAuthorityBlocked: true,
      queued: false,
      retryable: false
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}
