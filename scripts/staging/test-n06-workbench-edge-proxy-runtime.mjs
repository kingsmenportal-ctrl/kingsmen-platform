import assert from "node:assert/strict";
import { requestN06CandidateReadinessAdapter } from "../../apps/web/src/lib/n06-candidate-session-auth.ts";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function request(authorization = "Bearer candidate-test-token") {
  const headers = new Headers();
  if (authorization) headers.set("authorization", authorization);
  return new Request("https://kingsmen.example.test/api/candidate/workbench/readiness", {
    method: "POST",
    headers
  });
}

const safePayload = {
  ok: true,
  status: "OK",
  productionReady: false,
  programmes: [],
  workbenchItems: [],
  readinessSnapshots: [],
  caoParentApplications: [],
  nsfasSupportCases: [],
  manualPackages: [],
  safety: {
    candidateIdentityVerified: true,
    candidateScopeResolvedFromVerifiedServerLink: true,
    candidateIdentifierAcceptedFromRequest: false,
    candidateCanVerifySource: false,
    candidateCanMarkPaid: false,
    candidateCanMarkSubmitted: false,
    providerSubmissionSent: false,
    paymentProcessed: false,
    externalWritePerformed: false,
    caoChoiceOrderChanged: false
  }
};

async function assertSafeError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  assert.equal(response.headers.get("vary"), "Authorization");
  const body = await response.json();
  assert.equal(body.code, code);
  assert.equal(body.productionReady, false);
  assert.equal(body.serviceRoleVisibleToBrowser, false);
}

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-anon-test-key";

  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("unexpected upstream request");
  };
  await assertSafeError(await requestN06CandidateReadinessAdapter(request("")), 401, "AUTHENTICATION_REQUIRED");
  assert.equal(calls, 0);

  let capturedUrl = "";
  let capturedInit;
  globalThis.fetch = async (url, init) => {
    calls += 1;
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(JSON.stringify(safePayload), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" }
    });
  };
  const success = await requestN06CandidateReadinessAdapter(request());
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("cache-control"), "no-store, max-age=0");
  assert.equal(success.headers.get("x-content-type-options"), "nosniff");
  assert.equal(capturedUrl, "https://supabase.example.test/functions/v1/n06-candidate-workbench-read");
  assert.equal(capturedInit.method, "POST");
  assert.equal(capturedInit.headers.apikey, "public-anon-test-key");
  assert.equal(capturedInit.headers.Authorization, "Bearer candidate-test-token");
  assert.equal(capturedInit.headers["Content-Type"], "application/json");
  assert.equal(capturedInit.cache, "no-store");
  assert.equal(capturedInit.redirect, "error");
  assert.deepEqual(JSON.parse(capturedInit.body), { action: "readiness" });
  assert.ok(capturedInit.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(capturedInit.headers).includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(!JSON.stringify(capturedInit.headers).includes("service_role"));
  assert.equal((await success.json()).safety.candidateIdentifierAcceptedFromRequest, false);

  globalThis.fetch = async () => new Response(JSON.stringify({ code: "IDENTITY_REVIEW_REQUIRED" }), {
    status: 403, headers: { "content-type": "application/json" }
  });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 403, "CANDIDATE_IDENTITY_REVIEW_REQUIRED");

  globalThis.fetch = async () => new Response("private database error", { status: 500 });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_UNAVAILABLE");

  globalThis.fetch = async () => new Response("<html>upstream gateway</html>", {
    status: 200, headers: { "content-type": "text/html" }
  });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_UNAVAILABLE");

  globalThis.fetch = async () => new Response(JSON.stringify({
    ...safePayload, productionReady: true
  }), { status: 200, headers: { "content-type": "application/json" } });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_RESPONSE_INVALID");

  globalThis.fetch = async () => new Response(JSON.stringify({
    ...safePayload,
    safety: { ...safePayload.safety, candidateCanMarkPaid: true }
  }), { status: 200, headers: { "content-type": "application/json" } });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_RESPONSE_INVALID");

  let cancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(256 * 1024 + 1)); },
    cancel() { cancelled = true; }
  }), { status: 200, headers: { "content-type": "application/json" } });
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_UNAVAILABLE");
  assert.equal(cancelled, true);

  globalThis.fetch = async () => { throw new Error("private transport detail"); };
  await assertSafeError(await requestN06CandidateReadinessAdapter(request()), 503, "WORKBENCH_ADAPTER_UNAVAILABLE");

  console.log("N06 readiness proxy runtime tests passed: bounded responses, safe error mapping, bearer forwarding, public-key-only boundary, no-store, timeout, and response safety claims.");
}

try {
  await main();
} finally {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
}
