import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const ingestion = fs.readFileSync(path.join(root, "supabase/functions/n15-source-ingestion/index.ts"), "utf8");
const candidate = fs.readFileSync(path.join(root, "supabase/functions/n15-candidate-opportunities/index.ts"), "utf8");
const migration = fs.readFileSync(path.join(root, "db/migrations/0086_n15_live_ingestion_candidate_feed.sql"), "utf8");
const accessPolicyMigration = fs.readFileSync(path.join(root, "db/migrations/0109_n15_source_access_policy_and_registry_seed.sql"), "utf8");
const sourceRegister = JSON.parse(fs.readFileSync(path.join(root, "data/opportunity-source-register/south-africa-source-register.v1.json"), "utf8"));
const page = fs.readFileSync(path.join(root, "apps/web/src/app/candidate/opportunity-matches/page.tsx"), "utf8");

const checks = [
  ["ingestion endpoint requires exact server service-role secret or active reviewer", /bearer !== key/.test(ingestion) && /platform_reviewers/.test(ingestion) && /ACTIVE_OPPORTUNITY_REVIEWER_REQUIRED/.test(ingestion)],
  ["ingestion never trusts an unverified JWT payload for service-role privilege", !/function tokenRole\(/.test(ingestion) && !/JSON\.parse\(atob\(payload/.test(ingestion) && /validated by Supabase Auth/.test(ingestion)],
  ["source fetch is HTTPS-only", /url\.protocol !== "https:"/.test(ingestion)],
  ["source fetch rejects credentials", /url\.username \|\| url\.password/.test(ingestion)],
  ["source crawling is restricted to authority host", /withinAuthority\(canonical\.hostname\.toLowerCase\(\), authorityHost\)/.test(ingestion)],
  ["source fetch has timeout and HTML size cap", /AbortSignal\.timeout\(8_000\)/.test(ingestion) && /MAX_HTML_BYTES/.test(ingestion)],
  ["discovered links are review-only, not open opportunity claims", /observation_status: "NEEDS_REVIEW"/.test(ingestion) && /published_opportunities_created: 0/.test(ingestion)],
  ["ingestion uses deterministic idempotency key", /onConflict: "observation_ref"/.test(ingestion) && /SHA-256/.test(ingestion)],
  ["ingestion run ledger is auditable and service-role protected", /n15_ingestion_runs/.test(migration) && /to service_role using \(true\)/.test(migration)],
  ["candidate feed verifies bearer session with Supabase Auth", /auth\.getUser\(token\)/.test(candidate)],
  ["candidate feed requires authorised identity link", /link_status !== "VERIFIED"/.test(candidate)],
  ["candidate feed requires approved, official, human-reviewed matches", /eq\("match_status", "APPROVED"\)/.test(candidate) && /eq\("source_confidence", "OFFICIAL_VERIFIED"\)/.test(candidate) && /eq\("human_review_required", false\)/.test(candidate)],
  ["candidate feed withholds stale/unverified source observations", /eq\("observation_status", "VERIFIED"\)/.test(candidate) && /eq\("source_confidence", "OFFICIAL_VERIFIED"\)/.test(candidate) && /gt\("stale_after", now\.toISOString\(\)\)/.test(candidate)],
  ["candidate UI covers all six pathways and explicit unknown deadline state", ["HIGHER_EDUCATION","TVET","SETA_LEARNERSHIPS","INTERNSHIPS","APPRENTICESHIPS","EMPLOYMENT"].every(x => page.includes(x)) && /Not verified/.test(page)],
  ["candidate UI opens only the official opportunity link", /href=\{item\.official_link\}/.test(page) && /rel="noopener noreferrer"/.test(page)],
  ["operator ingestion UI exposes controlled manual run", /Run source ingestion/.test(fs.readFileSync(path.join(root, "apps/web/src/app/operator/opportunities/ingestion/page.tsx"), "utf8")) && /authorised platform reviewer/.test(fs.readFileSync(path.join(root, "apps/web/src/app/operator/opportunities/ingestion/page.tsx"), "utf8"))],
  ["generic fetcher hard-blocks NSFAS and all identified SA Youth domains", /GENERIC_AUTOMATION_BLOCKED_HOSTS/.test(ingestion) && ingestion.includes("nsfas.org.za") && ingestion.includes("sayouth.mobi") && ingestion.includes("sayouth.org.za") && ingestion.includes("sayouth.co.za") && ingestion.includes("sayouthopportunities.co.za") && /SKIPPED_SOURCE_POLICY_PROHIBITS_AUTOMATION/.test(ingestion)],
  ["generic fetcher defaults to manual-only unless source policy is approved", ingestion.includes('authority.ingestion_mode !== "PUBLIC_HTML_LINK_DISCOVERY"') && ingestion.includes('authority.access_policy_status !== "APPROVED"')],
  ["generic fetcher requires same-host fresh robots and access review", ingestion.includes("robots_txt_checked_at") && ingestion.includes("ROBOTS_REVIEW_MAX_AGE_MS") && ingestion.includes("ACCESS_REVIEW_MAX_AGE_MS") && ingestion.includes("robotsUrl.hostname.toLowerCase() !== base.hostname.toLowerCase()")],
  ["access-policy migration defaults existing authorities to manual-only", /ingestion_mode text NOT NULL DEFAULT/.test(accessPolicyMigration) && accessPolicyMigration.includes("'MANUAL_ONLY'") && accessPolicyMigration.includes("'NOT_REVIEWED'")],
  ["access-policy migration requires reviewed robots permission for HTML discovery", accessPolicyMigration.includes("ingestion_mode <> 'PUBLIC_HTML_LINK_DISCOVERY'") && accessPolicyMigration.includes("robots_allows_public_fetch IS TRUE") && accessPolicyMigration.includes("access_policy_reviewed_at IS NOT NULL")],
  ["migration idempotently seeds source authority anchors only", accessPolicyMigration.includes("INSERT INTO public.opportunity_source_authorities") && accessPolicyMigration.includes("ON CONFLICT (authority_ref) DO UPDATE") && !/INSERT INTO public\.opportunity_(providers|programmes|deadlines|eligibility_rules|fee_records)/i.test(accessPolicyMigration)],
  ["re-seeding cannot downgrade a source marked PROHIBITED", accessPolicyMigration.includes("WHEN public.opportunity_source_authorities.access_policy_status = 'PROHIBITED' THEN 'PROHIBITED'") && accessPolicyMigration.includes("OR public.opportunity_source_authorities.access_policy_status = 'PROHIBITED' THEN NULL")],
  ["source policy metadata cannot be changed by anon/authenticated roles", accessPolicyMigration.includes("REVOKE ALL ON TABLE public.opportunity_source_authorities FROM anon, authenticated") && accessPolicyMigration.includes("FOR ALL TO service_role") && accessPolicyMigration.includes("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.opportunity_source_authorities TO service_role")],
  ["source register records robots outcomes without auto-approving sources", sourceRegister.source_records.length >= 37 && sourceRegister.source_records.every(x => x.access_policy && x.access_policy.mode && x.access_policy.status && x.access_policy.robots_check_status && (x.access_policy.robots_check_status === "NOT_CHECKED" ? x.access_policy.robots_txt_checked_at === null && x.access_policy.robots_allows_public_fetch === null : Boolean(x.access_policy.robots_txt_checked_at)) && x.access_policy.status !== "APPROVED" && x.access_policy.mode !== "PUBLIC_HTML_LINK_DISCOVERY")],
  ["GCRA, PnP and PNet robot constraints remain blocked", sourceRegister.source_records.find(x => x.id === "gcra")?.access_policy?.robots_check_status === "BLOCKED_ALL_PATHS" && sourceRegister.source_records.find(x => x.id === "gcra")?.access_policy?.robots_allows_public_fetch === false && sourceRegister.source_records.find(x => x.id === "pnp")?.access_policy?.robots_check_status === "RATE_AND_TIME_CONSTRAINTS" && sourceRegister.source_records.find(x => x.id === "pnp")?.access_policy?.robots_allows_public_fetch === false && sourceRegister.source_records.find(x => x.id === "pnet")?.access_policy?.robots_check_status === "LISTING_PATHS_DISALLOWED" && sourceRegister.source_records.find(x => x.id === "pnet")?.access_policy?.robots_allows_public_fetch === false],
  ["robots result timestamps are persisted by the access-policy migration", accessPolicyMigration.includes("robots_check_status text NOT NULL DEFAULT") && accessPolicyMigration.includes("robots_path_notes text NOT NULL DEFAULT") && accessPolicyMigration.includes("robots_txt_checked_at, robots_allows_public_fetch, robots_check_status, robots_path_notes")],
  ["NSFAS is prohibited and SA Youth is partner-API-only", ["nsfas", "nsfas-accommodation"].every(id => sourceRegister.source_records.find(x => x.id === id)?.access_policy?.mode === "PROHIBITED") && sourceRegister.source_records.find(x => x.id === "sayouth")?.access_policy?.mode === "PARTNER_API_ONLY"],
  ["DHET register entries use dated official PDFs and batch mode", ["dhet-phei", "dhet-private-fet"].every(id => { const x = sourceRegister.source_records.find(r => r.id === id); return x?.access_policy?.mode === "PDF_BATCH_ONLY" && x.official_url.toLowerCase().endsWith(".pdf") && x.application_url === null; })],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed++;
}
console.log(`N15 live-ingestion contract: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
