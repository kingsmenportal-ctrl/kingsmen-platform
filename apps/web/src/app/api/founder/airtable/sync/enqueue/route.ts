const MAX_BODY_BYTES = 16 * 1024;

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body exceeds the N07 limit", queued: false },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body could not be read", queued: false },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, productionReady: false, error: "Request body exceeds the N07 limit", queued: false },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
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

  // This Next.js route is not a transaction boundary for protected domain state.
  // Until a verified, caller-authorized, transactional enqueue adapter is wired,
  // it must not claim persistence or accept an unverified destination.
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
