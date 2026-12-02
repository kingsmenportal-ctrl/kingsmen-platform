import assert from "node:assert/strict";
import {
  n06WorkbenchAdapterRequired,
  verifyN06CandidateSession
} from "../../apps/web/src/lib/n06-candidate-session-auth.ts";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const UUID = "550e8400-e29b-41d4-a716-446655440000";

function configureAuth() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-anon-test-key";
}

function request(authorization) {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("https://kingsmen.example.test/api/candidate/workbench/readiness", {
    method: "POST",
    headers
  });
}

async function assertFailure(result, status, code) {
  assert.equal(result.ok, false);
  assert.equal(result.response.status, status);
  assert.equal(result.response.headers.get("cache-control"), "no-store, max-age=0");
  assert.equal(result.response.headers.get("vary"), "Authorization");
  assert.equal((await result.response.json()).code, code);
}

async function main() {
  configureAuth();

  // Missing or non-Bearer credentials are rejected before any upstream call.
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error("unexpected upstream call");
  };
  await assertFailure(await verifyN06CandidateSession(request(undefined)), 401, "AUTHENTICATION_REQUIRED");
  await assertFailure(await verifyN06CandidateSession(request("Basic abc")), 401, "AUTHENTICATION_REQUIRED");
  await assertFailure(await verifyN06CandidateSession(request("Bearer " + "a".repeat(16 * 1024 + 1))), 401, "AUTHENTICATION_REQUIRED");
  assert.equal(upstreamCalls, 0);

  // Missing config and unsafe HTTP origins fail closed without fetching.
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_NOT_CONFIGURED");
  configureAuth();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://untrusted.example.test";
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_NOT_CONFIGURED");
  assert.equal(upstreamCalls, 0);
  configureAuth();

  // Valid session: request goes only to the Auth user endpoint with public key,
  // no-store, redirect rejection and an explicit timeout signal.
  let capturedUrl;
  let capturedInit;
  globalThis.fetch = async (url, init) => {
    upstreamCalls += 1;
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(JSON.stringify({ id: UUID, email: "ignored@example.test" }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" }
    });
  };
  const valid = await verifyN06CandidateSession(request("Bearer valid-test-token"));
  assert.deepEqual(valid, { ok: true, userId: UUID });
  assert.equal(capturedUrl, "https://supabase.example.test/auth/v1/user");
  assert.equal(capturedInit.method, "GET");
  assert.equal(capturedInit.headers.apikey, "public-anon-test-key");
  assert.equal(capturedInit.headers.Authorization, "Bearer valid-test-token");
  assert.equal(capturedInit.cache, "no-store");
  assert.equal(capturedInit.redirect, "error");
  assert.ok(capturedInit.signal instanceof AbortSignal);
  assert.equal(capturedInit.signal.aborted, false);
  assert.equal(upstreamCalls, 1);

  // Invalid credentials differ from upstream outages.
  globalThis.fetch = async () => new Response(JSON.stringify({ message: "invalid token" }), {
    status: 401, headers: { "content-type": "application/json" }
  });
  await assertFailure(await verifyN06CandidateSession(request("Bearer invalid-token")), 401, "SESSION_INVALID");

  globalThis.fetch = async () => new Response("upstream down", { status: 503 });
  await assertFailure(await verifyN06CandidateSession(request("Bearer valid-test-token")), 503, "WORKBENCH_AUTH_UNAVAILABLE");

  // Invalid identity payload and non-JSON success do not authenticate a caller.
  globalThis.fetch = async () => new Response(JSON.stringify({ id: "not-a-uuid" }), {
    status: 200, headers: { "content-type": "application/json" }
  });
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 401, "SESSION_INVALID");

  globalThis.fetch = async () => new Response("not-json", {
    status: 200, headers: { "content-type": "application/json" }
  });
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_UNAVAILABLE");

  globalThis.fetch = async () => new Response("{}", {
    status: 200, headers: { "content-type": "text/html" }
  });
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_UNAVAILABLE");

  // Oversized upstream Auth responses are cancelled and fail closed.
  let cancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16 * 1024 + 1));
    },
    cancel() {
      cancelled = true;
    }
  }), {
    status: 200, headers: { "content-type": "application/json" }
  });
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_UNAVAILABLE");
  assert.equal(cancelled, true);

  // Network rejection fails closed; no raw upstream error is returned.
  globalThis.fetch = async () => { throw new Error("private transport detail"); };
  await assertFailure(await verifyN06CandidateSession(request("Bearer token")), 503, "WORKBENCH_AUTH_UNAVAILABLE");

  const adapter = n06WorkbenchAdapterRequired();
  assert.equal(adapter.status, 503);
  assert.equal(adapter.headers.get("cache-control"), "no-store, max-age=0");
  assert.equal((await adapter.json()).code, "N06_WORKBENCH_ADAPTER_REQUIRED");

  console.log("N06 candidate-session runtime tests passed: credential gates, safe origin, upstream status, UUID, content type, byte limit, cache and timeout boundaries.");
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
