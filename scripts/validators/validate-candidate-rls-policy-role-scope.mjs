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
  const expected = "alter policy " + policy + "\n  on public." + table + " to " + role + ";";
  assert.ok(
    migration.toLowerCase().includes(expected.toLowerCase()),
    table + "." + policy + " must use TO " + role
  );
}

for (const policy of authenticatedPolicies) assertPolicyRole(policy, "authenticated");
for (const policy of serviceRolePolicies) assertPolicyRole(policy, "service_role");

assert.ok(
  migration.includes("roles @> array['anon','authenticated']::name[]"),
  "Migration must preserve the deliberate public verified-route policy."
);
assert.ok(
  migration.includes("and not c.relrowsecurity"),
  "Migration must fail if any public table has RLS disabled."
);
assert.ok(
  migration.includes("RLS policy role scope postcondition failed"),
  "Migration must include fail-closed SQL postconditions."
);

console.log(JSON.stringify({
  schema: "kingsmen.rls-policy-role-scope.v1",
  status: "PASSED",
  passed: true,
  candidatePoliciesScopedToAuthenticated: authenticatedPolicies.length,
  backendPoliciesScopedToServiceRole: serviceRolePolicies.length,
  deliberatePublicVerifiedRoutePolicyPreserved: true,
  liveDatabaseQueriedByThisValidator: false
}, null, 2));
