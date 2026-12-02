import assert from "node:assert/strict";
import fs from "node:fs";

const adapter = fs.readFileSync("supabase/functions/n06-candidate-workbench-read/index.ts", "utf8");
const webHelper = fs.readFileSync("apps/web/src/lib/n06-candidate-session-auth.ts", "utf8");
const readinessRoute = fs.readFileSync("apps/web/src/app/api/candidate/workbench/readiness/route.ts", "utf8");

const adapterPhrases = [
  '.from("candidate_auth_identity_links")',
  '.eq("supabase_user_id", userData.user.id)',
  'identityLink.link_status !== "VERIFIED"',
  "identityLink.verified_at",
  "identityLink.verified_by",
  '.from("candidates").select("id,is_active")',
  '.from("route_programmes")',
  '.from("external_source_observations")',
  'row.observation_status === "VERIFIED"',
  'row.source_confidence === "OFFICIAL_VERIFIED"',
  "row.last_checked_at",
  "row.stale_after",
  "row.evidence_refs",
  'input.action !== "readiness"',
  "candidateIdentifierAcceptedFromRequest: false",
  "candidateScopeResolvedFromVerifiedServerLink: true",
  "providerSubmissionSent: false",
  "paymentProcessed: false",
  "externalWritePerformed: false",
  "caoChoiceOrderChanged: false"
];
for (const phrase of adapterPhrases) {
  assert.ok(adapter.includes(phrase), "N06 read adapter missing contract: " + phrase);
}
assert.ok(adapter.includes("MAX_REQUEST_BYTES = 8 * 1024"));
assert.ok(adapter.includes("MAX_BEARER_CHARS = 16 * 1024"));
assert.ok(adapter.includes("FRESHNESS_MS = 24 * 60 * 60 * 1000"));
assert.ok(adapter.includes("const sourceReady = programmeId !== null && validProgrammeIds.has(programmeId)"), "readiness snapshots without a verified route must be blocked");
assert.ok(adapter.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.ok(adapter.includes('return unavailable()'));
assert.ok(adapter.includes('code: oversized ? "REQUEST_BODY_TOO_LARGE" : "REQUEST_BODY_INVALID"'));
assert.ok(adapter.includes("}, oversized ? 413 : 400, origin);"));
assert.ok(adapter.includes("freshEvidenceUrl(value)"), "manual package links must also be evidence-fresh");

assert.ok(webHelper.includes('new URL("/functions/v1/n06-candidate-workbench-read", base)'));
assert.ok(webHelper.includes("MAX_WORKBENCH_RESPONSE_BYTES"));
assert.ok(webHelper.includes("result.safety?.candidateCanVerifySource !== false"));
assert.ok(webHelper.includes("result.safety?.candidateCanMarkPaid !== false"));
assert.ok(webHelper.includes("result.safety?.candidateCanMarkSubmitted !== false"));
assert.ok(webHelper.includes("result.safety?.caoChoiceOrderChanged !== false"));
assert.ok(webHelper.includes("redirect: \"error\""));
assert.ok(webHelper.includes("cache: \"no-store\""));
assert.ok(!webHelper.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.ok(!/\bservice_role\b/i.test(webHelper));
assert.ok(readinessRoute.includes("requestN06CandidateReadinessAdapter(request)"));
const panel = fs.readFileSync("apps/web/src/components/candidate/N06RouteUniversePanel.tsx", "utf8");
assert.ok(panel.includes("programme.sourceVerified !== true"));
assert.ok(panel.includes('programme.availability !== "OPEN"'));
assert.ok(panel.includes("function isSafeHttpsUrl"));
assert.ok(panel.includes("function formatFee"));
assert.ok(readinessRoute.includes("verifyN06CandidateSession(request)"));
assert.ok(!/candidateId:\s*body\.candidateId|routeId:\s*body\.routeId/.test(readinessRoute));

console.log("N06 read adapter source contract passed: reviewer-verified candidate linkage, active-candidate check, fresh official sources, candidate-owned read model, strict action body, bounded proxy and no browser service-role credential.");
