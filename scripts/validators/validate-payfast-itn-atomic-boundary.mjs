import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const edge = await readFile(new URL("../../supabase/functions/payfast-sandbox/index.ts", import.meta.url), "utf8");
const helper = await readFile(new URL("../../supabase/functions/payfast-sandbox/itn-policy.mjs", import.meta.url), "utf8");
const migration = await readFile(new URL("../../db/migrations/0115_payfast_atomic_itn_acceptance_2026_12_24.sql", import.meta.url), "utf8");
const numericGuardMigration = await readFile(new URL("../../db/migrations/0116_payfast_atomic_itn_numeric_cast_guard_2026_12_24.sql", import.meta.url), "utf8");
const duplicateSettlementMigration = await readFile(new URL("../../db/migrations/0117_payfast_reject_second_payment_id_2026_12_24.sql", import.meta.url), "utf8");
const piiMigration = await readFile(new URL("../../db/migrations/0118_payfast_itn_payload_minimisation_2026_12_24.sql", import.meta.url), "utf8");
const settlementGuardMigration = await readFile(new URL("../../db/migrations/0119_payfast_settlement_rpc_single_payment_guard_2026_12_24.sql", import.meta.url), "utf8");
const contractTest = await readFile(new URL("../../db/tests/payfast_atomic_itn_transaction_test.sql", import.meta.url), "utf8");
const unitTest = await readFile(new URL("../staging/test-payfast-itn-policy.mjs", import.meta.url), "utf8");

const checks = [
  ["resolves PayFast source hostnames at request time", edge.includes('Deno.resolveDns(hostname, "A")') && helper.includes("PAYFAST_SOURCE_HOSTS")],
  ["does not rely on a hard-coded PayFast source IP allowlist", !edge.includes("PAYFAST_SOURCE_IPV4_RANGES") && !edge.includes("PAYFAST_SOURCE_IPV4_EXACT")],
  ["does not accept forwarded IP headers as source evidence", edge.includes('request.headers.get("cf-connecting-ip")') && !edge.includes('request.headers.get("x-forwarded-for")')],
  ["uses PHP-compatible URL encoding for signature canonicalisation", helper.includes("replace(/%20/g, \"+\")") && helper.includes("replace(/[!'()*~]/g")],
  ["rejects invalid amounts before accepting an ITN", helper.includes("parseMoneyCents") && edge.includes("parseMoneyCents(fields.amount_gross)")],
  ["sends receipt and settlement through one atomic database RPC", edge.includes('rest("rpc/process_payfast_sandbox_itn_atomic"')],
  ["posts the original ITN form bytes to PayFast validation", edge.includes("body: textBody") && !edge.includes("body: validationBody.toString()")],
  ["rejects malformed, invalid-signature and untrusted-IP ITNs before DB writes", edge.indexOf("required fields absent") < edge.indexOf('rest("rpc/process_payfast_sandbox_itn_atomic"') && edge.indexOf("if (!signatureValid)") < edge.indexOf('rest("rpc/process_payfast_sandbox_itn_atomic"') && edge.indexOf("if (!ipValid)") < edge.indexOf('rest("rpc/process_payfast_sandbox_itn_atomic"')],
  ["does not write ITN receipts directly from the Edge Function", !edge.includes('rest("payfast_itn_receipts?') && !edge.includes('rest("payfast_signature_audit?')],
  ["does not invoke the old settlement RPC outside the transaction", !edge.includes('rest("rpc/payfast_settle_sandbox_payment"')],
  ["atomic SQL stores the receipt then calls the settlement RPC in the same function", migration.includes("insert into public.payfast_itn_receipts") && migration.includes("public.payfast_settle_sandbox_payment")],
  ["accepted provider payment IDs and idempotency keys retain unique indexes", migration.includes("uq_payfast_itn_receipts_accepted_provider_payment_id") && migration.includes("uq_payfast_itn_receipts_accepted_idempotency_key")],
  ["atomic RPC is executable by service_role only", migration.includes("from public, anon, authenticated") && migration.includes("to service_role")],
  ["transaction contract test covers duplicate, signature, amount, non-COMPLETE, malformed fee and malformed net cases", contractTest.includes("PAYFAST_ATOMIC_ITN_ACCEPTED_DUPLICATE_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_BAD_SIGNATURE_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_BAD_AMOUNT_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_NON_COMPLETE_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_BAD_FEE_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_BAD_NET_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_SECOND_PROVIDER_PAYMENT_REJECTED_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_PII_FIELD_NOT_REJECTED") && contractTest.includes("PAYFAST_ATOMIC_ITN_INVALID_DUPLICATE_REJECTED_ASSERTION_FAILED") && contractTest.includes("PAYFAST_ATOMIC_ITN_LOW_LEVEL_SECOND_PAYMENT_ALLOWED")],
  ["malformed fee and net text are never used in an AND-guarded numeric cast", numericGuardMigration.includes("elsif p_amount_fee ~") && numericGuardMigration.includes("if (p_amount_fee::numeric * 100) between") && numericGuardMigration.includes("elsif p_amount_net ~") && numericGuardMigration.includes("if (p_amount_net::numeric * 100) between")],
  ["different provider payment IDs cannot settle an already-paid intent", duplicateSettlementMigration.includes("payment_intent_already_paid") && duplicateSettlementMigration.includes("v_intent.intent_status = 'PAID'")],
  ["ITN database payload allowlist excludes PII fields", piiMigration.includes("payfast_itn_payload_contains_unapproved_fields") && piiMigration.includes("'merchant_id'") && !piiMigration.includes("'email_address'")],
  ["persisted ITN payload is allowlisted to payment fields only", edge.includes("ITN_PERSISTED_FIELDS") && edge.includes('"merchant_id"') && edge.includes("return safe;")],
  ["an accepted duplicate replay requires current validation flags", piiMigration.includes("coalesce(p_signature_valid, false)") && piiMigration.includes("coalesce(p_ip_valid, false)") && piiMigration.includes("coalesce(p_provider_valid, false)")],
  ["low-level settlement RPC rejects new provider IDs for a paid order", settlementGuardMigration.includes("payment_intent_already_settled_with_different_provider_payment") && settlementGuardMigration.includes("set search_path to ''") && settlementGuardMigration.includes("from public, anon, authenticated")],
  ["invalid ITN paths cannot partially fulfil order/invoice/intent or create accepted settlement evidence", contractTest.includes("PAYFAST_ATOMIC_ITN_REJECTED_PATH_ORDER_FULFILMENT_LEAK") && contractTest.includes("PAYFAST_ATOMIC_ITN_REJECTED_PATH_INVOICE_FULFILMENT_LEAK") && contractTest.includes("PAYFAST_ATOMIC_ITN_REJECTED_PATH_INTENT_FULFILMENT_LEAK") && contractTest.includes("PAYFAST_ATOMIC_ITN_REJECTED_PATH_ACCEPTED_RECEIPT_LEAK") && contractTest.includes("PAYFAST_ATOMIC_ITN_REJECTED_PATH_LEDGER_LEAK")],
  ["unit suite emits structured signature/amount evidence and checks tamper detection", unitTest.includes("kingsmen.payfast-itn-policy-unit-tests.v1") && unitTest.includes("createHash(\"md5\")") && unitTest.includes("payload_tampering_changes_signature") && unitTest.includes("gross_amount_mismatch_detected")],

];
const failed = checks.filter(([, passed]) => !passed);
console.log(JSON.stringify({
  schema: "kingsmen.payfast-itn-atomic-boundary.v1",
  status: failed.length ? "FAILED" : "PASSED",
  passed: failed.length === 0,
  checks: checks.map(([name, passed]) => ({ name, passed })),
  failures: failed.map(([name]) => name),
  livePayFastITNInvokedByThisValidator: false,
  liveDatabaseQueriedByThisValidator: false
}, null, 2));
if (failed.length) process.exit(1);
