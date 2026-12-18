import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const page = readFileSync(new URL("apps/web/src/app/candidate/weekly-plan/page.tsx", root), "utf8");
const component = readFileSync(new URL("apps/web/src/app/candidate/weekly-plan/weekly-plan-client.tsx", root), "utf8");
const migration = readFileSync(new URL("db/migrations/0054_n21_candidate_weekly_plan.sql", root), "utf8");
const dashboard = readFileSync(new URL("apps/web/src/app/candidate/dashboard/page.tsx", root), "utf8");

for (const phrase of ["CandidateWeeklyPlan", "weekly-plan-client"]) assert.ok(page.includes(phrase), `Weekly plan route missing: ${phrase}`);
for (const phrase of ["candidate_weekly_plans", "owner_id = (select auth.uid())", "enable row level security", "candidate_weekly_plans_owner_week_unique"]) assert.ok(migration.includes(phrase), `Schema/security contract missing: ${phrase}`);
for (const phrase of ["profile-readiness", "opportunity-review", "documents", "application", "status-review", "skills", "weekly-review"]) assert.ok(component.includes(phrase), `Fallback task missing: ${phrase}`);
assert.ok(dashboard.includes("/candidate/weekly-plan"), "Candidate dashboard must link to Weekly Plan.");
assert.match(component, /Provider receipt requires provider-origin evidence/);
assert.match(component, /Progress saved to your Kingsmen account/);
console.log("N21 Weekly Plan contract passed: candidate route, fallback plan, RLS ownership, persistence flow, and evidence-bound status language.");
