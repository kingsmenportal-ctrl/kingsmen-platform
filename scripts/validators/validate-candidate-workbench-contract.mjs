import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const page = readFileSync(new URL("apps/web/src/app/candidate/workbench/page.tsx", root), "utf8");

for (const pathway of [
  "higher_education",
  "tvet",
  "seta_learnership",
  "internship",
  "apprenticeship",
  "employment"
]) {
  assert.ok(page.includes(pathway), `Missing candidate pathway: ${pathway}`);
}

for (const route of [
  "/candidate/opportunity-matches",
  "/candidate/saved-opportunities",
  "/candidate/documents",
  "/personal-job-desk/application-tracker"
]) {
  assert.ok(page.includes(route), `Missing workspace route: ${route}`);
}

for (const trustBoundary of [
  "Prepared does not mean submitted",
  "provider-confirmed receipt",
  "CAO is treated as one Kingsmen parent application",
  "does not guarantee admission"
]) {
  assert.ok(page.includes(trustBoundary), `Missing candidate safety boundary: ${trustBoundary}`);
}

assert.match(page, /data-gate=\{pathway\.code\}/);
assert.match(page, /aria-labelledby="pathways-heading"/);
assert.match(page, /aria-labelledby="workspace-heading"/);

console.log("Candidate workbench contract passed: six pathways, existing workspace routes, CAO parent-child rule, and evidence-bound submission language.");
