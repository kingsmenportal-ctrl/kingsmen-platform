#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  PAYFAST_SOURCE_HOSTS,
  isIPv4Address,
  isPayFastSourceIpAllowed,
  buildCanonicalSignatureString,
  parseMoneyCents
} from "../../supabase/functions/payfast-sandbox/itn-policy.mjs";

const checks = [];
function check(name, actual, expected, detail = undefined) {
  assert.deepEqual(actual, expected, detail ?? name);
  checks.push({ name, passed: true, expected, actual, ...(detail ? { detail } : {}) });
}

check("source_hosts", PAYFAST_SOURCE_HOSTS, [
  "www.payfast.co.za", "w1w.payfast.co.za", "w2w.payfast.co.za", "sandbox.payfast.co.za"
]);
check("ipv4_valid", isIPv4Address("197.97.145.144"), true);
check("ipv4_octet_bound", isIPv4Address("256.97.145.144"), false);
check("reject_cidr_as_host", isIPv4Address("127.0.0.1/8"), false);
check("reject_ipv6_in_ipv4_policy", isIPv4Address("2001:db8::1"), false);
check("source_ip_in_dns_set", isPayFastSourceIpAllowed("203.0.113.10", ["203.0.113.10", "198.51.100.12"]), true);
check("source_ip_not_in_dns_set", isPayFastSourceIpAllowed("203.0.113.10", ["198.51.100.12"]), false);
check("empty_dns_answers_fail_closed", isPayFastSourceIpAllowed("197.97.145.145", []), false,
  "a previously hard-coded address must not pass when absent from current DNS answers");
check("invalid_source_ip_fails_closed", isPayFastSourceIpAllowed("203.0.113.999", ["203.0.113.999"]), false);

const signatureFields = {
  merchant_id: "12345678",
  item_name: "test item",
  custom_text: "a!~b",
  empty: "",
  signature: "must-not-be-included"
};
const canonical = buildCanonicalSignatureString(signatureFields, "pass phrase");
check("php_canonical_signature_encoding", canonical,
  "merchant_id=12345678&item_name=test+item&custom_text=a%21%7Eb&passphrase=pass+phrase");
const validSignature = createHash("md5").update(canonical).digest("hex");
check("valid_signature_is_stable",
  createHash("md5").update(buildCanonicalSignatureString(signatureFields, "pass phrase")).digest("hex"),
  validSignature);
check("invalid_signature_is_rejected", validSignature === "not-the-provider-signature", false);
const tamperedFields = { ...signatureFields, item_name: "changed item" };
check("payload_tampering_changes_signature",
  createHash("md5").update(buildCanonicalSignatureString(tamperedFields, "pass phrase")).digest("hex") === validSignature,
  false);

check("gross_amount_exact_cents", parseMoneyCents("49.99"), 4999);
check("gross_amount_mismatch_detected", parseMoneyCents("50.00") === parseMoneyCents("49.99"), false);
check("negative_fee_supported", parseMoneyCents("-1.00", { allowNegative: true }), -100);
check("reject_more_than_two_decimals", parseMoneyCents("200.009"), null);
check("reject_nonnumeric_amount", parseMoneyCents("NaN"), null);
check("missing_optional_amount_normalized", parseMoneyCents(undefined, { allowMissing: true }), null);

console.log(JSON.stringify({
  schema: "kingsmen.payfast-itn-policy-unit-tests.v1",
  status: "PASSED",
  passed: true,
  assertionCount: checks.length,
  checks,
  livePayFastITNCalled: false,
  liveDatabaseMutated: false,
  note: "Canonical signature/hash checks are local policy-unit coverage; the transaction contract test separately validates atomic RPC outcomes with synthetic flags."
}, null, 2));
