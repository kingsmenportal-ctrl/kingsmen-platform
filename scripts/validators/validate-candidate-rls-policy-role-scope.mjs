import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../db/migrations/0114_rls_candidate_policy_role_scope_2026_12_24.sql", import.meta.url),
  "utf8"
);

const authenticatedPolicies = [
  ["candidate_application_preparation_events", "candidate_application_preparation_events_read_own"],
  ["candidate_application_preparation_items", "candidate_application_preparation_items_read_own"],
  ["candidate_application_tracker", "candidate_application_tracker_read_own"],
  ["candidate_application_tracker_events", "candidate_application_tracker_events_read_own"],
  ["candidate_credentials", "candidate_credentials_founder_operator_read"],
  ["candidate_private_document_events", "candidate_private_document_events_read_own"],
  ["candidate_private_documents", "candidate_private_documents_read_own"],
  ["candidate_sessions", "candidate_sessions_candidate_read_own"],
  ["candidate_sessions", "candidate_sessions_founder_operator_read"],
  ["candidate_workspace_readiness", "candidate_workspace_readiness_read_own"],
  ["candidate_workspace_saved_opportunities", "candidate_workspace_saved_opportunities_read_own"]
];
const serviceRolePolicies = [
  ["candidate_auth_identity_links", "candidate_auth_identity_links_backend_all"],
  ["candidate_credentials", "candidate_credentials_service_role_backend_all"],
  ["candidate_sessions", "candidate_sessions_service_role_backend_all"]
];

function assertPolicyRole(item, role) {
  const table = item[0];
  const policy = item[1];
  const re = new RegExp(
    "alter\\\\s+policy\\\\s+" + policy + "\\\\s+on\\\\s+public\\\\." + table + "\\\\s+to\\\\s+" + role + "\\\\s*;",
    "i"
  );
  assert.match(migration, re, table + "." + policy + " must use TO " + role);
}

for (const policy of authenticatedPolicies) assertPolicyRole(policy, "authenticated");
for (const policy of serviceRolePolicies) assertPolicyRole(policy, "service_role");

assert.match(
  migration,
  /route_programmes_public_verified_read[\\s\\S]{0,200}roles\\s*@>\\s*array\\['anon','authenticated'\\]/i,
  "Migration must preserve the deliberate public verified-route policy."
);
assert.match(migration, /not c\\.relrowsecurity/i, "Migration must fail if any public table has RLS disabled.");
assert.match(migration, /RLS policy role scope postcondition failed/i, "Migration must include fail-closed SQL postconditions.");

console.log(JSON.stringify({
  schema: "kingsmen.rls-policy-role-scope.v1",
  status: "PASSED",
  passed: true,
  candidatePoliciesScopedToAuthenticated: authenticatedPolicies.length,
  backendPoliciesScopedToServiceRole: serviceRolePolicies.length,
  deliberatePublicVerifiedRoutePolicyPreserved: true,
  liveDatabaseQueriedByThisValidator: false
}, null, 2));
