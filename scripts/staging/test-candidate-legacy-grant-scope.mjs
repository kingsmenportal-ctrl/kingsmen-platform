import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = async (path) => readFile(new URL(path, root), "utf8");

const migration = await read("db/migrations/0122_candidate_legacy_mutation_policy_role_scope_2026_12_31.sql");
const rollback = await read("db/rollback/0122_candidate_legacy_mutation_policy_role_scope_rollback_2026_12_31.sql");

const expected = [
  ["candidate_application_preparation_items", "candidate_application_preparation_items_delete_own"],
  ["candidate_application_preparation_items", "candidate_application_preparation_items_insert_own"],
  ["candidate_application_preparation_items", "candidate_application_preparation_items_update_own"],
  ["candidate_application_tracker", "candidate_application_tracker_delete_own"],
  ["candidate_application_tracker", "candidate_application_tracker_insert_own"],
  ["candidate_application_tracker", "candidate_application_tracker_update_own"],
  ["candidate_workspace_readiness", "candidate_workspace_readiness_insert_own"],
  ["candidate_workspace_readiness", "candidate_workspace_readiness_update_own"],
  ["candidate_workspace_saved_opportunities", "candidate_workspace_saved_opportunities_delete_own"],
  ["candidate_workspace_saved_opportunities", "candidate_workspace_saved_opportunities_insert_own"]
];

for (const [table, policy] of expected) {
  assert.ok(
    migration.includes(`alter policy ${policy}\n  on public.${table} to authenticated;`),
    `migration must scope ${policy} on ${table} to authenticated`
  );
  assert.ok(
    rollback.includes(`alter policy ${policy}\n  on public.${table} to public;`),
    `rollback must document the policy role reversal for ${policy}`
  );
}

assert.match(migration, /c\.relrowsecurity = true/, "migration must fail closed if table RLS is disabled");
assert.match(migration, /p\.roles @> array\['public'\]::name\[\]/, "migration must fail closed if an expected PUBLIC policy is missing");
assert.match(migration, /revoke all privileges on table[\s\S]*from public, anon;/i, "migration must revoke inherited and explicit anonymous table grants");
assert.doesNotMatch(migration, /^\s*grant\b.*\b(public|anon)\b/im, "migration must not grant table access to PUBLIC or anon");
assert.doesNotMatch(migration, /^\s*(insert|update|delete)\s+into\s+public\./im, "migration must not mutate candidate records");
assert.match(rollback, /Direct table grants to PUBLIC\/anon are intentionally NOT restored/i, "rollback must preserve the anonymous access safety floor");
assert.doesNotMatch(rollback, /^\s*grant\b.*\b(public|anon)\b/im, "rollback must not re-grant anonymous access");

console.log(JSON.stringify({
  schema: "kingsmen.candidate-legacy-grant-scope-test.v1",
  status: "PASSED",
  testCount: expected.length,
  checks: [
    "all ten legacy candidate mutation policies narrowed to authenticated",
    "migration fails closed if RLS or expected policy preconditions are missing",
    "PUBLIC and anon table grants revoked without adding candidate data",
    "rollback does not restore anonymous table privileges"
  ]
}, null, 2));
