#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./kingsmen-read-only-launch-inventory.sql", import.meta.url), "utf8");
const executable = sql
  .replace(/--.*$/gm, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .trim();

assert.match(executable, /^WITH\b/i, "inventory must be a read-only CTE query");
assert.match(executable, /jsonb_pretty\s*\(/i, "inventory must emit one structured JSON report");
assert.match(executable, /rls_enabled_tables_without_policies/i);
assert.match(executable, /direct_browser_grants_on_finance_cao_tables/i);
for (const required of [
  "candidate_profiles",
  "candidate_auth_identity_links",
  "candidate_private_documents",
  "applications",
  "route_categories",
  "route_providers",
  "route_programmes",
  "candidate_communications",
  "finance_orders",
  "finance_payments",
  "airtable_sync_outbox",
  "security_definer_functions",
  "candidate_core_policies",
  "authenticated_executable_security_definer_functions"
]) assert.ok(executable.includes(required), `missing launch metric: ${required}`);

const sqlWithoutStringLiterals = executable.replace(/'(?:''|[^'])*'/g, "''");
assert.doesNotMatch(
  sqlWithoutStringLiterals,
  /\b(INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|CALL|DO)\b/i,
  "inventory SQL must not contain mutating statements"
);
assert.match(sql, /not proof of verified-open opportunities/i);
assert.match(sql, /not an end-to-end test or deployment proof/i);
console.log("Kingsmen read-only launch inventory validator passed (21 assertions).");
