import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(new URL("../../apps/web/src/lib/candidate-auth-session.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function harness({ initialSession, fetchImpl }) {
  const values = new Map();
  if (initialSession) values.set("sb-euhubhhnumtibbyufghm-auth-token", JSON.stringify(initialSession));
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const exports = {};
  const module = { exports };
  vm.runInNewContext(compiled, {
    exports, module, process: { env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key"
    } },
    window: { localStorage }, fetch: fetchImpl, Date, JSON, Promise, Error
  }, { timeout: 1000 });
  return { getFreshCandidateSession: module.exports.getFreshCandidateSession, values };
}

const key = "sb-euhubhhnumtibbyufghm-auth-token";
const now = Math.floor(Date.now() / 1000);
const valid = { access_token: "access-valid", refresh_token: "refresh-valid", expires_at: now + 1800, user: { id: "candidate-a" } };

{
  let calls = 0;
  const h = harness({ initialSession: valid, fetchImpl: async () => { calls++; throw new Error("must not refresh a valid token"); } });
  const session = await h.getFreshCandidateSession();
  assert.equal(session?.token, "access-valid");
  assert.equal(calls, 0, "valid session must not refresh");
}

{
  const h = harness({
    initialSession: { ...valid, access_token: "expired", refresh_token: "refresh-old", expires_at: now - 1 },
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://project.supabase.co/auth/v1/token?grant_type=refresh_token");
      assert.equal(init.redirect, "error");
      assert.deepEqual(JSON.parse(init.body), { refresh_token: "refresh-old" });
      return { ok: true, json: async () => ({ access_token: "access-new", refresh_token: "refresh-rotated", expires_in: 3600, user: { id: "candidate-a" } }) };
    }
  });
  const session = await h.getFreshCandidateSession();
  assert.equal(session?.token, "access-new");
  const stored = JSON.parse(h.values.get(key));
  assert.equal(stored.refresh_token, "refresh-rotated", "rotated refresh token must be persisted");
  assert.ok(stored.expires_at > now, "new expiry must be persisted");
}

{
  let calls = 0;
  let resolveFetch;
  const h = harness({
    initialSession: { ...valid, expires_at: now - 1 },
    fetchImpl: () => {
      calls++;
      return new Promise(resolve => { resolveFetch = resolve; });
    }
  });
  const first = h.getFreshCandidateSession();
  const second = h.getFreshCandidateSession();
  await Promise.resolve();
  assert.equal(calls, 1, "concurrent requests must share one refresh call");
  resolveFetch({ ok: true, json: async () => ({ access_token: "access-rotated", refresh_token: "refresh-rotated", expires_in: 3600, user: { id: "candidate-a" } }) });
  const [one, two] = await Promise.all([first, second]);
  assert.equal(one?.token, "access-rotated");
  assert.equal(two?.token, "access-rotated");
  assert.equal(calls, 1);
}

{
  const h = harness({
    initialSession: { ...valid, expires_at: now - 1 },
    fetchImpl: async () => ({ ok: false, json: async () => ({}) })
  });
  assert.equal(await h.getFreshCandidateSession(), null);
  assert.equal(h.values.has(key), false, "invalid refresh must clear the stale local session");
}

console.log("PASS candidate session runtime: valid token, refresh rotation, concurrent refresh serialization, invalid-session cleanup");
