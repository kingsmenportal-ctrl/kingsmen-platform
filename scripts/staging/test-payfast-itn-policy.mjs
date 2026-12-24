import assert from "node:assert/strict";
import {
  PAYFAST_SOURCE_HOSTS,
  isIPv4Address,
  isPayFastSourceIpAllowed,
  buildCanonicalSignatureString,
  parseMoneyCents
} from "../../supabase/functions/payfast-sandbox/itn-policy.mjs";

assert.deepEqual(PAYFAST_SOURCE_HOSTS, [
  "www.payfast.co.za", "w1w.payfast.co.za", "w2w.payfast.co.za", "sandbox.payfast.co.za"
]);
assert.equal(isIPv4Address("197.97.145.144"), true);
assert.equal(isIPv4Address("256.97.145.144"), false);
assert.equal(isIPv4Address("127.0.0.1/8"), false);
assert.equal(isIPv4Address("2001:db8::1"), false);
assert.equal(isPayFastSourceIpAllowed("203.0.113.10", ["203.0.113.10", "198.51.100.12"]), true);
assert.equal(isPayFastSourceIpAllowed("203.0.113.10", ["198.51.100.12"]), false);
assert.equal(isPayFastSourceIpAllowed("197.97.145.145", []), false,
  "a previously hard-coded address must not pass when it is absent from current DNS answers");
assert.equal(isPayFastSourceIpAllowed("203.0.113.999", ["203.0.113.999"]), false);
assert.equal(
  buildCanonicalSignatureString({
    merchant_id: "12345678",
    item_name: "test item",
    custom_text: "a!~b",
    empty: "",
    signature: "must-not-be-included"
  }, "pass phrase"),
  "merchant_id=12345678&item_name=test+item&custom_text=a%21%7Eb&passphrase=pass+phrase"
);
assert.equal(parseMoneyCents("200.00"), 20000);
assert.equal(parseMoneyCents("-4.60", { allowNegative: true }), -460);
assert.equal(parseMoneyCents("200.009"), null);
assert.equal(parseMoneyCents("NaN"), null);
assert.equal(parseMoneyCents(undefined, { allowMissing: true }), null);
console.log("PASS PayFast ITN policy unit tests (15 assertions).");
