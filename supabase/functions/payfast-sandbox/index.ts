import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import CryptoJS from "npm:crypto-js@4.2.0";
import { PAYFAST_SOURCE_HOSTS, buildCanonicalSignatureString, isIPv4Address, isPayFastSourceIpAllowed, parseMoneyCents } from "./itn-policy.mjs";

const primaryWebOrigin = Deno.env.get("KINGSMEN_WEB_ORIGIN") ?? "https://kingsmen-portal-staging.netlify.app";

function corsHeaders(request: Request): Headers {
  const headers = new Headers({
    "access-control-allow-headers": "authorization, apikey, content-type, idempotency-key",
    "access-control-allow-methods": "POST, GET, OPTIONS",
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin"
  });
  const origin = request.headers.get("origin");
  const previewOrigin = origin !== null &&
    /^https:\/\/[a-z0-9-]+--kingsmen-portal-staging\.netlify\.app$/i.test(origin);
  if (origin && (origin === primaryWebOrigin || previewOrigin)) {
    headers.set("access-control-allow-origin", origin);
  }
  return headers;
}

const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });

const requiredEnv = [
  "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "PAYFAST_MERCHANT_ID",
  "PAYFAST_MERCHANT_KEY", "PAYFAST_NOTIFY_URL"
] as const;

function missingConfig() {
  return requiredEnv.filter((key) => !Deno.env.get(key)?.trim());
}

function canonical(fields: Record<string, string>, passphrase?: string) {
  return buildCanonicalSignatureString(fields, passphrase ?? "");
}

function signature(fields: Record<string, string>, passphrase?: string) {
  return CryptoJS.MD5(canonical(fields, passphrase)).toString(CryptoJS.enc.Hex);
}

function equalSafe(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function ref(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
}

const base = () => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return { url: url.replace(/\/$/, ""), key };
};

async function rest(path: string, init: RequestInit = {}) {
  const { url, key } = base();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`database_operation_failed:${response.status}:${body.slice(0, 250)}`);
  return body ? JSON.parse(body) : null;
}

async function authenticatedUser(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7);
  const { url, key } = base();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  return await response.json();
}

const ITN_PERSISTED_FIELDS = [
  "m_payment_id", "pf_payment_id", "payment_status",
  "amount_gross", "amount_fee", "amount_net", "merchant_id"
] as const;

function sanitize(fields: Record<string, string>) {
  const safe: Record<string, string> = {};
  for (const key of ITN_PERSISTED_FIELDS) {
    const value = fields[key];
    if (typeof value === "string" && value.length > 0) safe[key] = value;
  }
  return safe;
}

async function checkout(request: Request, body: Record<string, unknown>) {
  const user = await authenticatedUser(request);
  if (!user?.id) return json(request, { error: "authentication_required" }, 401);
  const emailConfirmedAt = typeof user.email_confirmed_at === "string" ? Date.parse(user.email_confirmed_at) : Number.NaN;
  if (typeof user.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) ||
      !Number.isFinite(emailConfirmedAt) || emailConfirmedAt > Date.now()) {
    return json(request, { error: "verified_email_required_for_payfast_checkout" }, 400);
  }

  const planCode = String(body.planCode ?? "");
  const idem = request.headers.get("idempotency-key") ?? String(body.idempotencyKey ?? "");
  if (!/^[A-Z0-9_]{3,80}$/.test(planCode) || !/^[A-Za-z0-9._:-]{8,160}$/.test(idem)) {
    return json(request, { error: "valid_plan_code_and_idempotency_key_required" }, 400);
  }

  const links = await rest(`candidate_auth_identity_links?select=candidate_id,link_status,verified_at&supabase_user_id=eq.${encodeURIComponent(user.id)}&link_status=eq.VERIFIED&verified_at=not.is.null&limit=2`);
  if (!Array.isArray(links) || links.length !== 1) {
    return json(request, { error: "verified_candidate_identity_link_required" }, 403);
  }
  const candidateId = String(links[0].candidate_id);
  const plans = await rest(`finance_plan_catalog?select=*&plan_code=eq.${encodeURIComponent(planCode)}&active=eq.true&limit=1`);
  if (!Array.isArray(plans) || plans.length !== 1) return json(request, { error: "active_plan_not_found" }, 404);
  const plan = plans[0];
  if (!Number.isInteger(plan.amount_cents) || plan.amount_cents <= 0 || plan.currency !== "ZAR") {
    return json(request, { error: "plan_not_payable_through_payfast" }, 400);
  }

  const orderRef = ref("ord");
  const invoiceRef = ref("inv");
  const intentRef = ref("pf_intent");
  const returnUrl = Deno.env.get("PAYFAST_RETURN_URL") ?? "https://kingsmen-portal-staging.netlify.app/payment/return";
  const cancelUrl = Deno.env.get("PAYFAST_CANCEL_URL") ?? "https://kingsmen-portal-staging.netlify.app/payment/cancel";
  const notifyUrl = Deno.env.get("PAYFAST_NOTIFY_URL")!;
  // Hosted checkout uses PayFast's documented merchant -> buyer -> transaction field order.
  const fields: Record<string, string> = {
    merchant_id: Deno.env.get("PAYFAST_MERCHANT_ID")!,
    merchant_key: Deno.env.get("PAYFAST_MERCHANT_KEY")!,
    return_url: returnUrl,
    cancel_url: cancelUrl,
    notify_url: notifyUrl,
    email_address: user.email,
    m_payment_id: orderRef,
    amount: (Number(plan.amount_cents) / 100).toFixed(2),
    item_name: String(plan.plan_name).slice(0, 100),
    item_description: String(plan.description ?? plan.plan_name).slice(0, 255),
  };
  const passphrase = Deno.env.get("PAYFAST_PASSPHRASE") ?? "";
  const signed = { ...fields, signature: signature(fields, passphrase) };
  const evidenceRef = ref("pay_ev");
  const bundle = await rest("rpc/create_payfast_sandbox_checkout_bundle", {
    method: "POST",
    headers: { prefer: "return=representation" },
    body: JSON.stringify({
      p_supabase_user_id: user.id,
      p_candidate_ref: candidateId,
      p_plan_code: plan.plan_code,
      p_idempotency_key: idem,
      p_order_ref: orderRef,
      p_invoice_ref: invoiceRef,
      p_intent_ref: intentRef,
      p_evidence_ref: evidenceRef,
      p_return_url: returnUrl,
      p_cancel_url: cancelUrl,
      p_notify_url: notifyUrl,
      p_signed_payload: signed,
    }),
  });
  const result = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!result?.intent?.signedPayload) return json(request, { error: "checkout_bundle_creation_failed" }, 502);

  // JSONB sorts keys, so reconstruct the documented order on retries before resigning.
  const hostedFields = orderHostedCheckoutFields({
    ...result.intent.signedPayload,
    merchant_id: Deno.env.get("PAYFAST_MERCHANT_ID")!,
    merchant_key: Deno.env.get("PAYFAST_MERCHANT_KEY")!,
  });
  const hostedSignature = signature(hostedFields, passphrase);
  return json(request, {
    intent: {
      intentRef: result.intent.intentRef,
      merchantReference: result.intent.merchantReference,
      paymentUrl: result.intent.paymentUrl,
      fields: hostedFields,
      signature: hostedSignature,
    },
    orderStatus: result.orderStatus,
    paymentStatus: result.paymentStatus,
    reused: result.reused === true,
    note: result.note ?? "An intent is not payment success. Only a verified provider ITN can confirm payment.",
  }, result.reused === true ? 200 : 201);
}


const HOSTED_CHECKOUT_FIELD_ORDER = [
  "merchant_id", "merchant_key", "return_url", "cancel_url", "notify_url",
  "name_first", "name_last", "email_address", "cell_number",
  "m_payment_id", "amount", "item_name", "item_description",
] as const;

function orderHostedCheckoutFields(payload: Record<string, unknown>): Record<string, string> {
  const ordered: Record<string, string> = {};
  for (const key of HOSTED_CHECKOUT_FIELD_ORDER) {
    const value = payload[key];
    if (typeof value === "string" && value.length > 0) ordered[key] = value;
  }
  return ordered;
}

async function resolvePayFastHost(hostname: string): Promise<string[]> {
  let timeoutHandle: number | undefined;
  try {
    const records = await Promise.race([
      Deno.resolveDns(hostname, "A"),
      new Promise<string[]>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error("payfast_dns_timeout")), 1800);
      })
    ]);
    return records.filter(isIPv4Address);
  } catch {
    return [];
  } finally {
    if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
  }
}

async function resolvePayFastSourceIps(): Promise<string[]> {
  const resolved = await Promise.all(PAYFAST_SOURCE_HOSTS.map((hostname) => resolvePayFastHost(hostname)));
  return [...new Set(resolved.flat())];
}

async function trustedPayFastSourceIp(request: Request): Promise<string | null> {
  // The ingress proxy controls cf-connecting-ip. X-Forwarded-For/X-Real-IP are
  // caller-controlled and never authorize settlement. DNS failure fails closed.
  const address = request.headers.get("cf-connecting-ip")?.trim() ?? "";
  if (!isIPv4Address(address)) return null;
  const currentPayFastAddresses = await resolvePayFastSourceIps();
  return isPayFastSourceIpAllowed(address, currentPayFastAddresses) ? address : null;
}

async function receiveItn(request: Request) {
  const maxBodyBytes = 32768;
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) return json(request, { error: "invalid_content_length" }, 400);
    if (Number(declaredLength) > maxBodyBytes) return json(request, { error: "payload_too_large" }, 413);
  }

  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBodyBytes) {
        await reader.cancel();
        return json(request, { error: "payload_too_large" }, 413);
      }
      chunks.push(value);
    }
  }
  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let textBody: string;
  try {
    textBody = new TextDecoder("utf-8", { fatal: true }).decode(bodyBytes);
  } catch {
    return json(request, { error: "invalid_itn_encoding" }, 400);
  }

  const params = new URLSearchParams(textBody);
  const fields: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    if (key in fields) return json(request, { error: "duplicate_form_field" }, 400);
    fields[key] = value;
  }

  const merchantReference = fields.m_payment_id ?? "";
  const providerPaymentId = fields.pf_payment_id ?? "";
  const paymentStatus = fields.payment_status ?? "";
  const acknowledgeInvalid = () => new Response("INVALID", {
    status: 200,
    headers: { "content-type": "text/plain", "cache-control": "no-store" }
  });

  // A malformed request must not turn this public webhook into an arbitrary DB-write route.
  if (!merchantReference || !providerPaymentId || !paymentStatus ||
      !fields.amount_gross || !fields.merchant_id || !fields.signature) {
    console.warn("PayFast ITN rejected before persistence: required fields absent");
    return acknowledgeInvalid();
  }

  const passphrase = Deno.env.get("PAYFAST_PASSPHRASE") ?? "";
  const canonicalString = canonical(fields, passphrase);
  const expectedSignature = CryptoJS.MD5(canonicalString).toString(CryptoJS.enc.Hex);
  const signatureValid = Boolean(fields.signature) &&
    equalSafe(fields.signature.toLowerCase(), expectedSignature.toLowerCase());

  if (!signatureValid) {
    console.warn("PayFast ITN rejected before persistence: invalid signature");
    return acknowledgeInvalid();
  }

  const sourceIp = await trustedPayFastSourceIp(request);
  const ipValid = sourceIp !== null;
  if (!ipValid) {
    console.warn("PayFast ITN rejected before persistence: source IP not allowlisted");
    return acknowledgeInvalid();
  }

  const grossCents = parseMoneyCents(fields.amount_gross);
  const amountSyntaxValid = grossCents !== null;
  const merchantValid = fields.merchant_id === Deno.env.get("PAYFAST_MERCHANT_ID");

  let providerValid = false;
  if (merchantValid) {
    try {
      const response = await fetch("https://sandbox.payfast.co.za/eng/query/validate", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        // Forward the original, bounded form body without changing parameter encoding/order.
        body: textBody,
        signal: AbortSignal.timeout(8000),
      });
      providerValid = response.ok && (await response.text()).trim() === "VALID";
    } catch {
      providerValid = false;
    }
  }
  const safePayload = sanitize(fields);
  const canonicalStringHash = CryptoJS.SHA256(canonicalString).toString(CryptoJS.enc.Hex);

  // The database function records the receipt + audit and performs settlement in
  // the same PostgreSQL transaction. It is executable by service_role only.
  const processed = await rest("rpc/process_payfast_sandbox_itn_atomic", {
    method: "POST",
    headers: { prefer: "return=representation" },
    body: JSON.stringify({
      p_merchant_reference: merchantReference,
      p_provider_payment_id: providerPaymentId,
      p_payment_status: paymentStatus,
      p_amount_gross: fields.amount_gross ?? null,
      p_amount_fee: fields.amount_fee ?? null,
      p_amount_net: fields.amount_net ?? null,
      p_received_payload: safePayload,
      p_received_signature: fields.signature ?? null,
      p_calculated_signature: expectedSignature,
      p_signature_valid: signatureValid,
      p_ip_valid: ipValid,
      p_provider_valid: providerValid,
      p_amount_valid: amountSyntaxValid,
      p_merchant_valid: merchantValid,
      p_canonical_string_hash: canonicalStringHash
    })
  });
  const outcome = Array.isArray(processed) ? processed[0] : processed;
  if (!outcome || typeof outcome !== "object" || typeof outcome.accepted !== "boolean") {
    return new Response("RETRY", { status: 503, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  }

  // Once durably recorded, invalid notifications are acknowledged too. This prevents
  // PayFast retries from creating repeated rejected receipts. Database failures above
  // still return an error and remain retryable.
  return new Response(outcome.accepted ? "OK" : "INVALID", {
    status: 200,
    headers: { "content-type": "text/plain", "cache-control": "no-store" }
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
  if (request.method === "GET") {
    const missing = missingConfig();
    return json(request, {
      module: "N10_PAYFAST_SANDBOX",
      environment: "sandbox",
      configuration: missing.length ? "missing_required_secrets" : "configured",
      missingKeys: missing,
      livePaymentsEnabled: false,
      productionReady: false,
      realTransactionProven: false,
    }, missing.length ? 503 : 200);
  }
  if (request.method !== "POST") return json(request, { error: "method_not_allowed" }, 405);
  const missing = missingConfig();
  if (missing.length) return json(request, { error: "payfast_sandbox_not_configured", missingKeys: missing }, 503);
  const path = new URL(request.url).searchParams.get("action");
  if (path === "itn") return await receiveItn(request);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(request, { error: "invalid_json_body" }, 400);
  return await checkout(request, body as Record<string, unknown>);
});
