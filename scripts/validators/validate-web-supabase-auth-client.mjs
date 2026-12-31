import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relativePath) => readFile(path.join(root, relativePath), "utf8");
const auth = await read("apps/web/src/lib/supabase-auth.ts");

for (const endpoint of [
  'token?grant_type=password',
  'token?grant_type=refresh_token',
  'signup?redirect_to=',
  'recover?redirect_to=',
  '"/auth/v1/user"',
  '"/auth/v1/logout"',
  '"verify"',
  '"user"',
  "getSupabaseAccessToken",
  "completeSupabaseAuthCallback",
  "updateSupabasePassword"
]) {
  assert.ok(auth.includes(endpoint), "Supabase Auth client is missing required contract: " + endpoint);
}
assert.ok(auth.includes("NEXT_PUBLIC_SUPABASE_URL"), "Public Supabase URL configuration must be required.");
assert.ok(auth.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY"), "Public anon key configuration must be required.");
assert.ok(!auth.includes("SUPABASE_SERVICE_ROLE_KEY"), "Browser Auth module must never reference the service-role key.");

const routeContracts = [
  ["apps/web/src/app/login/page.tsx", ["signInWithPassword", "requestSupabasePasswordRecovery"]],
  ["apps/web/src/app/register/page.tsx", ["signUpWithPassword", "/auth/callback"]],
  ["apps/web/src/app/auth/callback/page.tsx", ["completeSupabaseAuthCallback", "/auth/reset-password"]],
  ["apps/web/src/app/auth/reset-password/page.tsx", ["updateSupabasePassword", "signOutSupabase"]],
  ["apps/web/src/app/logout/page.tsx", ["signOutSupabase"]]
];
for (const [file, expected] of routeContracts) {
  const source = await read(file);
  for (const token of expected) {
    assert.ok(source.includes(token), file + " is missing " + token);
  }
}

const sessionPages = [
  "apps/web/src/app/candidate/profile/page.tsx",
  "apps/web/src/app/candidate/identity-review/page.tsx",
  "apps/web/src/app/candidate/opportunity-matches/page.tsx",
  "apps/web/src/app/operator/opportunities/ingestion/page.tsx",
  "apps/web/src/app/candidate/documents/page.tsx",
  "apps/web/src/app/candidate/applications/page.tsx",
  "apps/web/src/app/candidate/messages/page.tsx",
  "apps/web/src/app/candidate/finance/page.tsx",
  "apps/web/src/app/candidate/workbench/page.tsx",
  "apps/web/src/app/candidate/support/page.tsx",
  "apps/web/src/app/candidate/outcomes/page.tsx"
];
for (const file of sessionPages) {
  const source = await read(file);
  assert.ok(source.includes('from "@/lib/supabase-auth"'), file + " must use the shared Supabase Auth module.");
  assert.ok(source.includes("await getSupabaseAccessToken()"), file + " must await token refresh.");
  assert.ok(!source.includes("sb-euhubhhnumtibbyufghm-auth-token"), file + " must not hard-code a project-specific auth storage key.");
}

const home = await read("apps/web/src/app/page.tsx");
assert.ok(home.includes('href="/login"'), "Homepage must provide a sign-in path.");
assert.ok(home.includes('href="/register"'), "Homepage must provide a registration path.");

console.log("PASS: browser-safe Supabase Auth routes and shared refresh-token contract verified.");
console.log("NOTE: this is a source contract test, not a live Auth or candidate-identity E2E proof.");
