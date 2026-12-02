import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const roots = [
  "apps/web/.next/static",
  "apps/web/out",
  "apps/web/dist",
].filter((root) => fs.existsSync(root));

assert.ok(roots.length > 0, "Web build output was not found; run the production build first.");

const forbidden = [
  ["server Airtable credential reference", /process\.env\.(?:AIRTABLE_API_KEY|AIRTABLE_PAT|AIRTABLE_TOKEN)/i],
  ["server database/service-role credential reference", /process\.env\.(?:SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|KINGSMEN_DATABASE_URL)/i],
  ["literal bearer Airtable token", /Bearer\s+pat[a-z0-9]{10,}/i],
  ["literal Supabase service-role JWT", /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{10,}/],
];

let checked = 0;
const violations = [];

function walk(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      walk(file);
      continue;
    }
    if (!/\.(?:js|mjs|cjs|css|json|map|html|txt)$/i.test(entry.name)) continue;
    const body = fs.readFileSync(file, "utf8");
    checked++;
    for (const [label, pattern] of forbidden) {
      if (pattern.test(body)) {
        violations.push({ file, label });
      }
    }
  }
}

for (const root of roots) walk(root);
assert.deepEqual(
  violations,
  [],
  `Forbidden server-only credential material found in browser build output: ${violations.map((v) => `${v.label} in ${v.file}`).join("; ")}`,
);
console.log(`N07 browser secret-boundary check passed: scanned ${checked} built assets across ${roots.length} output roots.`);
