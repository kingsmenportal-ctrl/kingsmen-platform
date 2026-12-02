import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async path => readFile(new URL(path, import.meta.url), "utf8");
const api = await read("../../supabase/functions/candidate-master-applications/index.ts");
const applications = await read("../../apps/web/src/app/candidate/applications/page.tsx");
const opportunities = await read("../../apps/web/src/app/candidate/opportunity-matches/page.tsx");
const dashboard = await read("../../apps/web/src/app/candidate/dashboard/page.tsx");
const session = await read("../../apps/web/src/lib/candidate-auth-session.ts");

const checks = [
  [api.includes("auth.auth.getUser(token)"), "application API validates Supabase bearer token"],
  [api.includes('link.link_status !== "VERIFIED"'), "application API requires verified candidate identity"],
  [api.includes("hasActiveConsent(admin"), "application planning requires active profile-processing consent"],
  [api.includes('match.match_status !== "APPROVED"'), "application target requires approved opportunity match"],
  [api.includes('match.source_confidence !== "OFFICIAL_VERIFIED"'), "application target requires official verified match source"],
  [api.includes('programme.opening_status !== "OPEN"'), "application target requires a currently open programme"],
  [api.includes("freshSince") && api.includes("stale_after"), "application target requires fresh source observation"],
  [api.includes("CONFIRMED_DEADLINE_REQUIRED"), "application target requires a confirmed future deadline"],
  [api.includes('action !== "list_targets" && action !== "list_events" && action !== "create_draft"'), "application API exposes only allowlisted planning actions"],
  [api.includes('planning_status: "PLANNING"'), "save creates a planning target, not a submitted application"],
  [api.includes('provider_submission_sent: false'), "application target response explicitly states no provider submission"],
  [applications.includes("/functions/v1/candidate-master-applications"), "candidate workbench uses the deployed application API"],
  [applications.includes("prepare_candidate_application_from_master_target"), "candidate can prepare a Kingsmen application draft"],
  [applications.includes("get_candidate_cao_choices") && applications.includes("save_candidate_cao_choices"), "CAO choices load and save through ownership-checked RPCs"],
  [applications.includes("choice_number: index + 1") && applications.includes("caoChoices.length >= 6"), "CAO child choices are ranked and capped at six"],
  [applications.includes("No provider submission was sent"), "application UI distinguishes draft preparation from provider submission"],
  [opportunities.includes('action: "create_draft"'), "verified opportunity can be saved to application plan"],
  [opportunities.includes("PATHWAY_CANONICAL"), "pathways map to canonical application-engine codes"],
  [dashboard.includes('href: "/candidate/applications"'), "candidate dashboard links to the application engine"],
  [session.includes("grant_type=refresh_token") && session.includes("expires_at"), "candidate app session refreshes expired tokens"],
  [session.includes("refreshInFlight"), "concurrent application requests share refresh-token rotation"],
  [applications.includes("await getToken()"), "application and CAO actions await refreshed sessions"],
  [opportunities.includes("getFreshCandidateSession"), "opportunity feed and save use refreshed sessions"]
];

for (const [ok, label] of checks) assert.ok(ok, label);
console.log(`PASS candidate application workbench contract (${checks.length} assertions)`);
