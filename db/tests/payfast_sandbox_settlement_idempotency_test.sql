-- PayFast sandbox settlement idempotency contract test.
-- Run only against a staging/test database as a privileged test operator.
-- All inserted payment/order/intent/ledger fixtures are deliberately rolled back.
-- This exercises the actual SECURITY DEFINER settlement RPC without contacting PayFast.
DO $payfast_idempotency_test$
DECLARE
  v_suffix text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  v_candidate_ref text;
  v_order_ref text;
  v_invoice_ref text;
  v_intent_ref text;
  v_merchant_reference text;
  v_provider_payment_id text;
  v_first jsonb;
  v_second jsonb;
  v_payment_count integer;
  v_ledger_count integer;
  v_order_status text;
  v_invoice_status text;
  v_intent_status text;
BEGIN
  v_candidate_ref := 'KM-IDEMPOTENCY-TEST-CANDIDATE-' || v_suffix;
  v_order_ref := 'KM-IDEMPOTENCY-TEST-ORDER-' || v_suffix;
  v_invoice_ref := 'KM-IDEMPOTENCY-TEST-INVOICE-' || v_suffix;
  v_intent_ref := 'KM-IDEMPOTENCY-TEST-INTENT-' || v_suffix;
  v_merchant_reference := 'KM-IDEMPOTENCY-TEST-MERCHANT-' || v_suffix;
  v_provider_payment_id := 'KM-IDEMPOTENCY-TEST-PAYMENT-' || v_suffix;

  BEGIN
    INSERT INTO public.finance_orders (
      order_ref, candidate_ref, plan_code, order_status, amount_cents, currency,
      catalogue_version, service_term_days, managed_application_count,
      accommodation_route_count, cv_versions, motivation_letters,
      acknowledgement_target_business_hours, first_response_target_business_hours,
      upgrade_bonus_routes, service_scope, entitlement_snapshot
    ) VALUES (
      v_order_ref, v_candidate_ref, 'CV_REVAMP_R49_99', 'PENDING_PAYMENT', 4999, 'ZAR',
      'test-only', 0, 0, 0, 0, 0, 0, 0, 0, 'transaction-rolled-back contract test', '{}'::jsonb
    );

    INSERT INTO public.finance_invoices (
      invoice_ref, order_ref, candidate_ref, invoice_status, amount_cents, currency,
      evidence_ref
    ) VALUES (
      v_invoice_ref, v_order_ref, v_candidate_ref, 'OPEN', 4999, 'ZAR',
      'KM-IDEMPOTENCY-TEST-INVOICE-EVIDENCE-' || v_suffix
    );

    INSERT INTO public.payfast_payment_intents (
      intent_ref, order_ref, invoice_ref, candidate_ref, merchant_reference,
      amount_cents, currency, item_name, item_description, notify_url,
      payfast_environment, payment_url, signed_payload, signature, intent_status,
      idempotency_key, evidence_ref
    ) VALUES (
      v_intent_ref, v_order_ref, v_invoice_ref, v_candidate_ref, v_merchant_reference,
      4999, 'ZAR', 'Kingsmen test fixture', 'Not a real order or payment',
      'https://test.invalid/kingsmen-itn', 'sandbox',
      'https://sandbox.payfast.co.za/eng/process',
      jsonb_build_object('testOnly', true, 'fixture', v_suffix), 'test-only-not-a-signature',
      'CREATED', 'KM-IDEMPOTENCY-TEST-KEY-' || v_suffix,
      'KM-IDEMPOTENCY-TEST-INTENT-EVIDENCE-' || v_suffix
    );

    v_first := public.payfast_settle_sandbox_payment(
      v_merchant_reference, v_provider_payment_id, 4999, 100, 4899,
      'KM-IDEMPOTENCY-TEST-SETTLEMENT-' || v_suffix,
      'KM-IDEMPOTENCY-TEST-SETTLEMENT-EVIDENCE-' || v_suffix,
      'KM-IDEMPOTENCY-TEST-RECEIPT-' || v_suffix, v_candidate_ref
    );

    v_second := public.payfast_settle_sandbox_payment(
      v_merchant_reference, v_provider_payment_id, 4999, 100, 4899,
      'KM-IDEMPOTENCY-TEST-DUPLICATE-SETTLEMENT-' || v_suffix,
      'KM-IDEMPOTENCY-TEST-DUPLICATE-EVIDENCE-' || v_suffix,
      'KM-IDEMPOTENCY-TEST-DUPLICATE-RECEIPT-' || v_suffix, v_candidate_ref
    );

    SELECT count(*) INTO v_payment_count
      FROM public.finance_payments
      WHERE provider = 'PAYFAST' AND provider_payment_id = v_provider_payment_id;
    SELECT count(*) INTO v_ledger_count
      FROM public.payment_evidence_ledger
      WHERE source_ref = 'KM-IDEMPOTENCY-TEST-RECEIPT-' || v_suffix;
    SELECT order_status INTO v_order_status FROM public.finance_orders WHERE order_ref = v_order_ref;
    SELECT invoice_status INTO v_invoice_status FROM public.finance_invoices WHERE invoice_ref = v_invoice_ref;
    SELECT intent_status INTO v_intent_status FROM public.payfast_payment_intents WHERE intent_ref = v_intent_ref;

    IF v_first->>'status' IS DISTINCT FROM 'settled'
      OR v_second->>'status' IS DISTINCT FROM 'already_settled'
      OR v_payment_count <> 1
      OR v_ledger_count <> 1
      OR v_order_status IS DISTINCT FROM 'PAID'
      OR v_invoice_status IS DISTINCT FROM 'PAID'
      OR v_intent_status IS DISTINCT FROM 'PAID' THEN
      RAISE EXCEPTION 'PAYFAST_IDEMPOTENCY_ASSERTION_FAILED first=% second=% payment_count=% ledger_count=% order=% invoice=% intent=%',
        v_first, v_second, v_payment_count, v_ledger_count, v_order_status, v_invoice_status, v_intent_status;
    END IF;

    -- Deliberate custom error rolls back every synthetic fixture written above.
    RAISE EXCEPTION USING ERRCODE = 'ZX001', MESSAGE = 'ROLLBACK_PAYFAST_IDEMPOTENCY_FIXTURES';
  EXCEPTION
    WHEN SQLSTATE 'ZX001' THEN
      RAISE NOTICE 'PAYFAST_IDEMPOTENCY_TEST_PASSED: first settlement accepted, retry returned already_settled, one payment and one ledger event, order/invoice/intent paid inside test subtransaction; all test fixtures rolled back.';
  END;
END
$payfast_idempotency_test$;
