import assert from "node:assert/strict";
import routeReadinessModule from "../../apps/api/dist/routes/route-readiness.js";
const { evaluateRouteReadiness } = routeReadinessModule;

const base = {
  routeStatus: "VERIFIED",
  availabilityStatus: "OPEN",
  portalHealthStatus: "OPEN",
  documentReadinessStatus: "READY"
};

const verified = evaluateRouteReadiness({ ...base, sourceConfidenceBand: "A" });
assert.equal(verified.status, "READY");
assert.equal(verified.blockers.length, 0);
assert.equal(verified.mapFallbackRequired, false);

// Official-but-stale band B must never get candidate-facing READY status.
const staleOfficial = evaluateRouteReadiness({ ...base, sourceConfidenceBand: "B" });
assert.equal(staleOfficial.status, "SOURCE_REVIEW_REQUIRED");
assert.ok(staleOfficial.blockers.includes("SOURCE_REVIEW_REQUIRED"));
assert.ok(staleOfficial.nextActions.some((action) => /Refresh official source evidence/.test(action)));

// Third-party/unverified bands C and D must also be blocked.
for (const sourceConfidenceBand of ["C", "D"]) {
  const unverified = evaluateRouteReadiness({ ...base, sourceConfidenceBand });
  assert.equal(unverified.status, "SOURCE_REVIEW_REQUIRED");
  assert.ok(unverified.blockers.includes("SOURCE_REVIEW_REQUIRED"));
}

// Independent blockers continue to hold even when the source itself is verified.
const closed = evaluateRouteReadiness({
  ...base,
  sourceConfidenceBand: "A",
  availabilityStatus: "CLOSED"
});
assert.equal(closed.status, "NOT_READY");
assert.ok(closed.blockers.includes("ROUTE_CLOSED"));

const captcha = evaluateRouteReadiness({
  ...base,
  sourceConfidenceBand: "A",
  portalHealthStatus: "CAPTCHA_BLOCKED"
});
assert.equal(captcha.status, "MANUAL_REQUIRED");
assert.equal(captcha.mapFallbackRequired, true);
assert.ok(captcha.blockers.includes("PORTAL_CAPTCHA_BLOCKED"));

const missingDocs = evaluateRouteReadiness({
  ...base,
  sourceConfidenceBand: "A",
  documentReadinessStatus: "MISSING"
});
assert.equal(missingDocs.status, "NOT_READY");
assert.ok(missingDocs.blockers.includes("DOCUMENT_MISSING"));

console.log("N06 API route-readiness runtime tests passed: only fresh official band A can be READY; route, portal, and document blockers remain enforced.");
