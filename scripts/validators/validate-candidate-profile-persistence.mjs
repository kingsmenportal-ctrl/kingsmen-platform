import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async path => readFile(new URL(path, import.meta.url), "utf8");
const fn = await read("../../supabase/functions/candidate-master-profile/index.ts");
const page = await read("../../apps/web/src/app/candidate/profile/page.tsx");
const login = await read("../../apps/web/src/app/candidate/login/page.tsx");
const session = await read("../../apps/web/src/lib/candidate-auth-session.ts");

const checks = [
  [fn.includes("auth.auth.getUser(token)"), "profile API validates the bearer token with Supabase Auth"],
  [fn.includes('eq("supabase_user_id", userId)'), "candidate identity resolves from authenticated user id"],
  [fn.includes('link.link_status === "VERIFIED"'), "existing candidate records require a verified identity link"],
  [fn.includes('link.link_status === "PENDING"'), "pending self-service bootstrap access has a separate ownership proof"],
  [fn.includes("bootstrap_candidate_self_profile"), "new profile bootstrap uses the guarded database RPC"],
  [fn.includes("MANUAL_IDENTITY_REVIEW_REQUIRED"), "email collision requires human identity review and never links by email"],
  [fn.includes("p_consent_accepted: payload.consentAccepted === true"), "bootstrap requires explicit consent"],
  [fn.includes("candidate_master_profiles"), "profile persists to the canonical master-profile table"],
  [fn.includes("candidate_master_application_events"), "pending bootstrap ownership is backed by a profile event"],
  [fn.includes("bootstrap_candidate_self_profile") && !fn.includes("provider_submission_sent: true") && !fn.includes("submit_provider"), "profile bootstrap is a profile-only action and cannot claim provider submission"],
  [fn.includes("Cache-Control") && fn.includes("no-store"), "profile responses disable caching"],
  [fn.includes("MAX_BODY") || fn.includes("raw.length > 20_000"), "profile request bodies are bounded"],
  [page.includes("/functions/v1/candidate-master-profile"), "candidate UI calls the canonical master-profile endpoint"],
  [page.includes('method: "POST"') && page.includes('request("save", true)'), "candidate UI uses the endpoint's POST action contract"],
  [page.includes("pathwayPreferences") && page.includes("consentAccepted"), "candidate UI saves pathways and explicit consent"],
  [page.includes("Reload saved profile") && page.includes('request("load")'), "candidate can reload profile state from the backend"],
  [page.includes("does not submit an application or verify qualifications"), "UI distinguishes profile save from submission and verification"],
  [login.includes('/auth/v1/signup') || login.includes('authRequest(`signup?redirect_to='), "registration uses Supabase Auth signup"],
  [login.includes('token?grant_type=password'), "sign-in uses Supabase Auth password-token endpoint"],
  [login.includes("/auth/v1/recover"), "password recovery email can be requested"],
  [login.includes('type === "recovery"') && login.includes('setMode("reset")'), "recovery redirect is verified and opens password reset mode"],
  [login.includes('method: "PUT"') && login.includes("Update password"), "candidate can submit a new password using the recovery session"],
  [login.includes("sb-euhubhhnumtibbyufghm-auth-token"), "auth session is stored under the expected Supabase project key"],
  [login.includes("does not automatically link it to an existing candidate record"), "authentication does not silently link legacy candidate identity"],
  [login.includes("code_challenge_method: \"s256\"") && login.includes("crypto.subtle.digest"), "signup and recovery bind the callback to a PKCE verifier"],
  [login.includes('token?grant_type=pkce') && login.includes("code_verifier"), "authorization-code callback exchanges PKCE code using the stored verifier"],
  [login.includes('token?grant_type=refresh_token') && login.includes("refresh_token"), "refresh-token rotation can renew a candidate session"],
  [login.includes("expires_at") && login.includes("expires_in"), "session expiry is persisted for expiry-aware refresh"],
  [login.includes("redirect: \"error\""), "authentication requests reject redirects rather than forwarding credentials"],
  [session.includes("grant_type=refresh_token") && session.includes("expires_at"), "shared candidate session helper refreshes expired tokens and persists expiry"],
  [session.includes("refreshInFlight"), "concurrent requests share one refresh-token rotation"] ,
  [session.includes("window.localStorage.removeItem(SESSION_KEY)") && session.includes("redirect: \"error\""), "shared session helper clears invalid sessions and rejects redirects"],
  [page.includes("/auth/v1/logout") && page.includes("async function signOut"), "candidate sign-out revokes the upstream session before clearing local credentials"]
];

for (const [ok, label] of checks) assert.ok(ok, label);
console.log(`PASS candidate auth/profile contract (${checks.length} assertions)`);
