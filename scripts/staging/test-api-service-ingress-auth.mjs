import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const modulePath = path.join(root, "apps/api/dist/security/service-ingress-auth.js");
const { authorizeServiceIngress } = require(modulePath);

const token = "kingsmen-test-ingress-token-0123456789abcdef";
assert.deepEqual(authorizeServiceIngress("Bearer " + token, token), { allowed: true });
assert.deepEqual(authorizeServiceIngress("bearer " + token, token), { allowed: true });
assert.equal(authorizeServiceIngress(undefined, token).statusCode, 401);
assert.equal(authorizeServiceIngress("Basic " + token, token).statusCode, 401);
assert.equal(authorizeServiceIngress("Bearer " + token.slice(1), token).statusCode, 401);
assert.equal(authorizeServiceIngress("Bearer " + token, undefined).statusCode, 503);
assert.equal(authorizeServiceIngress("Bearer " + token, "short").statusCode, 503);
assert.equal(authorizeServiceIngress("Bearer " + token, " " + token).statusCode, 503);
assert.equal(authorizeServiceIngress("Bearer " + token + "x".repeat(3000), token).statusCode, 401);

console.log("PASS: API ingress auth rejects missing/invalid configuration and caller credentials, and accepts only the configured high-entropy secret.");
console.log("NOTE: tests use a synthetic token and never access a live secret or database.");
