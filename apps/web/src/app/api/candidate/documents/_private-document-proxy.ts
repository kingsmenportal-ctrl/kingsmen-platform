import type { NextRequest } from "next/server";

const MAX_REQUEST_BYTES = 16 * 1024;
const REQUEST_TIMEOUT_MS = 12_000;
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Vary: "Origin"
} as const;

type JsonObject = Record<string, unknown>;
type UploadAction = "create_upload";
type DocumentAction = UploadAction | "finalize_upload" | "create_download_url";

function json(status: number, body: JsonObject): Response {
  return Response.json(
    {
      ...body,
      productionReady: false,
      serviceRoleVisibleToBrowser: false,
      rawPublicUrlAllowed: false
    },
    { status, headers: NO_STORE_HEADERS }
  );
}

function fail(status: number, code: string, message: string): Response {
  return json(status, { ok: false, ready: false, code, error: message });
}

function readBearer(request: Request): string | null {
  const value = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(value);
  return match?.[1] ?? null;
}

function resolveSupabaseConfig(): { baseUrl: string; anonKey: string } | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!rawUrl || !anonKey) return null;

  try {
    const parsed = new URL(rawUrl);
    const localHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(localHost && parsed.protocol === "http:")) return null;
    if (!localHost && !parsed.hostname.endsWith(".supabase.co")) return null;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    return { baseUrl: parsed.origin, anonKey };
  } catch {
    return null;
  }
}

async function readJsonLimited(request: Request): Promise<JsonObject | Response> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return fail(415, "JSON_CONTENT_TYPE_REQUIRED", "Send a JSON document request.");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null &&
      (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_REQUEST_BYTES)) {
    return fail(413, "REQUEST_TOO_LARGE", "The request exceeds the 16 KiB limit.");
  }

  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return fail(413, "REQUEST_TOO_LARGE", "The request exceeds the 16 KiB limit.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fail(400, "INVALID_JSON_OBJECT", "The request must be a JSON object.");
    }
    return parsed as JsonObject;
  } catch {
    return fail(400, "INVALID_JSON", "The request body is not valid UTF-8 JSON.");
  }
}

function uploadPayload(body: JsonObject): JsonObject {
  return {
    action: "create_upload",
    documentTypeCode: body.documentTypeCode ?? body.document_type_code ?? body.document_type,
    filename: body.filename,
    mimeType: body.mimeType ?? body.mime_type,
    sizeBytes: body.sizeBytes ?? body.size_bytes,
    applicationId: body.applicationId ?? body.application_id ?? null,
    preparationItemId: body.preparationItemId ?? body.preparation_item_id ?? null,
    evidencePurpose: body.evidencePurpose ?? body.evidence_purpose ?? "CANDIDATE_DOCUMENT"
  };
}

function documentIdPayload(body: JsonObject, action: "finalize_upload" | "create_download_url"): JsonObject | Response {
  const documentId = typeof body.documentId === "string" ? body.documentId.trim()
    : typeof body.document_id === "string" ? body.document_id.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) {
    return fail(400, "DOCUMENT_ID_INVALID", "A valid document identifier is required.");
  }
  return { action, documentId };
}

async function forward(request: Request, method: "GET" | "POST", payload?: JsonObject): Promise<Response> {
  const bearer = readBearer(request);
  if (!bearer) return fail(401, "AUTHENTICATION_REQUIRED", "Sign in to access your private documents.");

  const config = resolveSupabaseConfig();
  if (!config) return fail(503, "DOCUMENT_STORAGE_NOT_CONFIGURED", "The private Document Vault is not configured.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers = new Headers({
      apikey: config.anonKey,
      Authorization: `Bearer ${bearer}`,
      Accept: "application/json"
    });
    const origin = request.headers.get("origin");
    if (origin) headers.set("origin", origin);
    if (method === "POST") headers.set("content-type", "application/json");

    const upstream = await fetch(`${config.baseUrl}/functions/v1/candidate-private-documents`, {
      method,
      headers,
      ...(method === "POST" ? { body: JSON.stringify(payload ?? {}) } : {}),
      cache: "no-store",
      redirect: "error",
      signal: controller.signal
    });
    const body: unknown = await upstream.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return fail(502, "DOCUMENT_SERVICE_INVALID_RESPONSE", "The private Document Vault returned an invalid response.");
    }
    return json(upstream.status, body as JsonObject);
  } catch {
    return fail(503, "DOCUMENT_SERVICE_UNAVAILABLE", "The private Document Vault did not respond. No document status was changed by this route.");
  } finally {
    clearTimeout(timeout);
  }
}

export async function proxyPrivateDocumentStatus(request: Request): Promise<Response> {
  return forward(request, "GET");
}

export async function proxyPrivateDocumentAction(
  request: Request,
  action: DocumentAction
): Promise<Response> {
  const parsed = await readJsonLimited(request);
  if (parsed instanceof Response) return parsed;

  let payload: JsonObject | Response;
  if (action === "create_upload") {
    payload = uploadPayload(parsed);
    const upload = payload as JsonObject;
    if (typeof upload.filename !== "string" || typeof upload.mimeType !== "string" ||
        typeof upload.sizeBytes !== "number" || !Number.isSafeInteger(upload.sizeBytes)) {
      return fail(400, "DOCUMENT_FIELDS_REQUIRED", "Provide filename, MIME type, size, and document type.");
    }
  } else {
    payload = documentIdPayload(parsed, action);
  }
  if (payload instanceof Response) return payload;

  return forward(request, "POST", payload);
}
