import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFile(path.join(root, relative), "utf8");
const server = await read("apps/api/src/server.ts");
const gate = await read("apps/api/src/security/service-ingress-auth.ts");
const client = await read("apps/web/src/lib/kingsmen-backend-client.ts");
const boundary = await read("apps/api/src/kernel/api-boundary.ts");
const founderAuth = await read("apps/web/src/lib/server/founder-session-auth.ts");
const jarvisCommand = await read("apps/web/src/app/api/jarvis/command/route.ts");
const jarvisStatus = await read("apps/web/src/app/api/jarvis/status/route.ts");
const jarvisHud = await read("apps/web/src/app/jarvis/JarvisHudClient.tsx");

assert.ok(server.includes("authorizeServiceIngress"), "API server must use the ingress authorization helper.");
for (const route of [
  'pathname === "/api/commands"',
  '(pathname === "/api/workflow/result" || pathname === "/api/workflow-results")',
  'if (method === "GET" && candidateId)',
  'if (method === "GET" && applicationId)'
]) {
  const index = server.indexOf(route);
  assert.ok(index >= 0, "Missing protected API route " + route);
  const window = server.slice(index, index + 400);
  assert.ok(window.includes("requireServiceIngressAuth"), route + " must require service ingress authentication.");
}
assert.ok(gate.includes("timingSafeEqual"), "Secret comparison must be constant-time for same-length tokens.");
assert.ok(gate.includes("expectedToken.length < 32"), "Ingress token must fail closed when too short.");
assert.ok(gate.includes('statusCode: 503'), "Missing token configuration must fail closed with 503.");
assert.ok(gate.includes('statusCode: 401'), "Invalid requests must be rejected with 401.");
assert.ok(client.includes('const BACKEND_API_TOKEN_ENV = "KINGSMEN_BACKEND_API_TOKEN"'), "Web server must require a server-only API token.");
assert.ok(client.includes('process.env[BACKEND_API_TOKEN_ENV]'), "Backend token must be read from server environment.");
assert.ok(client.includes('"x-kingsmen-api-token": ingressToken'), "Web client must send the internal token header.");
assert.ok(!client.includes("NEXT_PUBLIC_KINGSMEN_BACKEND_API_TOKEN"), "Internal API token must not use a NEXT_PUBLIC variable.");
assert.ok(boundary.includes("internal service"), "API boundary contract must document internal service authentication.");
assert.ok(founderAuth.includes('/auth/v1/user'), "Founder role must be checked against Supabase Auth, not accepted from request body.");
assert.ok(founderAuth.includes("app_metadata"), "Founder role must be sourced from server-controlled app_metadata.");
assert.ok(founderAuth.includes('metadata.role === "founder"'), "Founder session gate must require explicit founder app_metadata.");
assert.ok(jarvisCommand.includes("requireFounderSupabaseSession"), "Jarvis command proxy must enforce founder authentication.");
assert.ok(jarvisStatus.includes("requireFounderSupabaseSession"), "Jarvis status proxy must enforce founder authentication.");
assert.ok(jarvisHud.includes("getSupabaseAccessToken()") && jarvisHud.includes('Authorization: "Bearer " + accessToken'), "Jarvis UI must send the signed-in Supabase session to founder-only routes.");

const deployableDocs = await read("docs/api/KINGSMEN_DEPLOYABLE_API.md");
const truthDocs = await read("docs/api/KINGSMEN_TRUTH_VAULT_PERSISTENCE.md");
assert.ok(deployableDocs.includes("KINGSMEN_API_INGRESS_TOKEN") && deployableDocs.includes("x-kingsmen-api-token"), "Deployable API documentation must explain required ingress auth.");
assert.ok(truthDocs.includes("x-kingsmen-api-token"), "Truth Vault examples must include the internal auth header.");

console.log("PASS: API command, worker-result and read-model routes are source-gated by internal service authentication.");
console.log("NOTE: the service credential is not a candidate identity token; live deployment auth remains unproven.");
