import assert from "node:assert/strict";
import fs from "node:fs";

const routeSchema = fs.readFileSync("packages/db/src/n06-route-schema.sql", "utf8");
const rlsPolicy = fs.readFileSync("packages/db/src/n06-route-rls-policy.ts", "utf8");
assert.ok(routeSchema.toUpperCase().includes("REVOKE ALL ON TABLE") && routeSchema.toUpperCase().includes("FROM PUBLIC, ANON, AUTHENTICATED"), "route schema must revoke browser-facing table privileges");
assert.ok(routeSchema.toUpperCase().includes("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE") && routeSchema.toUpperCase().includes("TO SERVICE_ROLE"), "route schema must grant the backend role");
for (const table of [
  "route_gates", "route_systems", "route_universe", "route_source_authorities",
  "candidate_route_readiness", "cao_parent_applications", "cao_programme_choices"
]) {
  assert.ok(routeSchema.toLowerCase().includes("create policy service_role_backend_all_" + table + " on " + table), "missing backend-only route schema policy for " + table);
  assert.ok(rlsPolicy.includes('tableName: "' + table + '"'), "policy contract missing " + table);
}
assert.match(rlsPolicy, /candidateDirectReadAllowed: false/);
assert.match(rlsPolicy, /candidateReadsViaVerifiedBackend: true/);
assert.match(rlsPolicy, /candidateWriteAllowed: false/);

const tables = [
  "route_categories",
  "route_providers",
  "route_programmes",
  "route_requirements",
  "route_deadlines",
  "route_fees",
  "portal_dna",
  "portal_health_checks",
  "application_workbench_items",
  "route_readiness_snapshots",
  "cao_choice_items",
  "nsfas_support_cases",
  "map_manual_packages"
];
const originalMigration = fs.readFileSync("db/migrations/0004_n06_route_universe.sql", "utf8");
const hardeningMigration = fs.readFileSync("db/migrations/0019_n06_route_rls_hardening.sql", "utf8");
const bootstrap = fs.readFileSync("scripts/staging/fixtures/n06-route-rls-bootstrap.sql", "utf8");
const sqlTest = fs.readFileSync("scripts/staging/test-n06-route-rls-contract.sql", "utf8");

for (const table of tables) {
  assert.match(
    originalMigration,
    new RegExp("CREATE POLICY service_role_all_" + table + " ON " + table + "\\s+FOR ALL TO service_role USING \\(true\\) WITH CHECK \\(true\\);"),
    "0004 policy must be role-scoped for " + table
  );
  assert.ok(hardeningMigration.includes("REVOKE ALL ON TABLE"), "hardening migration must revoke browser-facing grants");
  assert.match(
    hardeningMigration,
    new RegExp("CREATE POLICY service_role_backend_all_" + table + " ON " + table + "\\s+FOR ALL TO service_role USING \\(true\\) WITH CHECK \\(true\\);"),
    "0019 policy must be backend-role scoped for " + table
  );
  assert.ok(bootstrap.includes("CREATE POLICY service_role_all_" + table + " ON public." + table + " FOR ALL USING (true) WITH CHECK (true);"),
    "fixture must include the old broad policy for " + table);
  assert.ok(sqlTest.includes("'" + table + "'"), "PostgreSQL test must cover " + table);
}
assert.match(hardeningMigration, /FROM PUBLIC, anon, authenticated/);
assert.match(hardeningMigration, /TO service_role/);
assert.doesNotMatch(originalMigration, /CREATE POLICY service_role_all_[\w]+ ON [\w]+\s+FOR ALL USING \(true\) WITH CHECK \(true\);/);

console.log("N06 route RLS source contract passed for " + tables.length + " tables; PostgreSQL fixture separately checks privileges and policy targets.");
