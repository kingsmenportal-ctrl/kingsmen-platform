-- PayFast ITN transaction-boundary test.
-- Run only against a staging/test database as a privileged operator.
-- Exercises the actual process_payfast_sandbox_itn_atomic RPC with synthetic flags;
-- it does not contact PayFast or prove live signature/IP/provider connectivity.
-- All fixtures and receipts are deliberately rolled back.

do $payfast_atomic_itn_test$
declare
  v_suffix text;
  v_candidate_ref text;
  v_order_ref text;
  v_invoice_ref text;
  v_intent_ref text;
  v_merchant_reference text;
  v_provider_payment_id text;
  v_candidate_refs text[] := array[]::text[];
  v_order_refs text[] := array[]::text[];
  v_invoice_refs text[] := array[]::text[];
  v_intent_refs text[] := array[]::text[];
  v_merchant_refs text[] := array[]::text[];
  v_provider_ids text[] := array[]::text[];
  v_payload jsonb;
  v_first jsonb;
  v_second jsonb;
  v_bad_signature jsonb;
  v_bad_amount jsonb;
  v_non_complete jsonb;
  v_second_payment jsonb;
  v_invalid_replay jsonb;
  v_bad_fee jsonb;
  v_bad_net jsonb;
  v_receipt_count integer;
  v_payment_count integer;
  v_ledger_count integer;
  v_order_status text;
  v_invoice_status text;
  v_intent_status text;
begin
  begin
    for i in 1..6 loop
      v_suffix := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
      v_candidate_ref := 'KM-ATOMIC-ITN-CANDIDATE-' || v_suffix;
      v_order_ref := 'KM-ATOMIC-ITN-ORDER-' || v_suffix;
      v_invoice_ref := 'KM-ATOMIC-ITN-INVOICE-' || v_suffix;
      v_intent_ref := 'KM-ATOMIC-ITN-INTENT-' || v_suffix;
      v_merchant_reference := 'KM-ATOMIC-ITN-MERCHANT-' || v_suffix;
      v_provider_payment_id := 'KM-ATOMIC-ITN-PAYMENT-' || v_suffix;

      insert into public.finance_orders (
        order_ref, candidate_ref, plan_code, order_status, amount_cents, currency,
        catalogue_version, service_term_days, managed_application_count,
        accommodation_route_count, cv_versions, motivation_letters,
        acknowledgement_target_business_hours, first_response_target_business_hours,
        upgrade_bonus_routes, service_scope, entitlement_snapshot
      ) values (
        v_order_ref, v_candidate_ref, 'CV_REVAMP_R49_99', 'PENDING_PAYMENT', 4999, 'ZAR',
        'test-only', 0, 0, 0, 0, 0, 0, 0, 0,
        'transaction-rolled-back atomic ITN test', '{}'::jsonb
      );

      insert into public.finance_invoices (
        invoice_ref, order_ref, candidate_ref, invoice_status, amount_cents, currency, evidence_ref
      ) values (
        v_invoice_ref, v_order_ref, v_candidate_ref, 'OPEN', 4999, 'ZAR',
        'KM-ATOMIC-ITN-INVOICE-EVIDENCE-' || v_suffix
      );

      insert into public.payfast_payment_intents (
        intent_ref, order_ref, invoice_ref, candidate_ref, merchant_reference,
        amount_cents, currency, item_name, item_description, notify_url,
        payfast_environment, payment_url, signed_payload, signature, intent_status,
        idempotency_key, evidence_ref
      ) values (
        v_intent_ref, v_order_ref, v_invoice_ref, v_candidate_ref, v_merchant_reference,
        4999, 'ZAR', 'Kingsmen atomic ITN test', 'No real transaction',
        'https://test.invalid/kingsmen-atomic-itn', 'sandbox',
        'https://sandbox.payfast.co.za/eng/process',
        jsonb_build_object('testOnly', true, 'fixture', v_suffix),
        'test-only-signature-not-sent-to-provider', 'CREATED',
        'KM-ATOMIC-ITN-KEY-' || v_suffix, 'KM-ATOMIC-ITN-INTENT-EVIDENCE-' || v_suffix
      );

      v_candidate_refs := array_append(v_candidate_refs, v_candidate_ref);
      v_order_refs := array_append(v_order_refs, v_order_ref);
      v_invoice_refs := array_append(v_invoice_refs, v_invoice_ref);
      v_intent_refs := array_append(v_intent_refs, v_intent_ref);
      v_merchant_refs := array_append(v_merchant_refs, v_merchant_reference);
      v_provider_ids := array_append(v_provider_ids, v_provider_payment_id);
    end loop;


    -- PII beyond the payment-only allowlist must be rejected by the database boundary.
    begin
      perform public.process_payfast_sandbox_itn_atomic(
        v_merchant_refs[2], v_provider_ids[2], 'COMPLETE', '49.99', '-1.00', '48.99',
        jsonb_build_object(
          'm_payment_id', v_merchant_refs[2],
          'pf_payment_id', v_provider_ids[2],
          'payment_status', 'COMPLETE',
          'amount_gross', '49.99',
          'amount_fee', '-1.00',
          'amount_net', '48.99',
          'merchant_id', 'TEST-MERCHANT',
          'email_address', 'synthetic@example.invalid'
        ),
        repeat('p',32), repeat('p',32), true, true, true, true, true, 'test-canonical-hash'
      );
      raise exception 'PAYFAST_ATOMIC_ITN_PII_FIELD_NOT_REJECTED';
    exception
      when sqlstate '22023' then
        null;
    end;

    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[1],
      'pf_payment_id', v_provider_ids[1],
      'payment_status', 'COMPLETE',
      'amount_gross', '49.99',
      'amount_fee', '-1.00',
      'amount_net', '48.99'
    );

    v_first := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[1], v_provider_ids[1], 'COMPLETE', '49.99', '-1.00', '48.99',
      v_payload, repeat('a',32), repeat('a',32), true, true, true, true, true, 'test-canonical-hash'
    );
    v_second := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[1], v_provider_ids[1], 'COMPLETE', '49.99', '-1.00', '48.99',
      v_payload, repeat('a',32), repeat('a',32), true, true, true, true, true, 'test-canonical-hash'
    );

    if v_first->>'accepted' is distinct from 'true'
       or v_first->>'duplicate' is distinct from 'false'
       or v_first->>'settlement_status' is distinct from 'settled'
       or v_second->>'accepted' is distinct from 'true'
       or v_second->>'duplicate' is distinct from 'true'
       or v_second->>'settlement_status' is distinct from 'already_settled' then
      raise exception 'PAYFAST_ATOMIC_ITN_ACCEPTED_DUPLICATE_ASSERTION_FAILED first=% second=%', v_first, v_second;
    end if;



    -- A repeated accepted payload with any failed validation flag is not re-accepted.
    v_invalid_replay := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[1], v_provider_ids[1], 'COMPLETE', '49.99', '-1.00', '48.99',
      v_payload, repeat('a',32), repeat('a',32), false, false, false, true, true, 'test-canonical-hash'
    );
    if v_invalid_replay->>'accepted' is distinct from 'false'
       or v_invalid_replay->>'rejection_reason' is distinct from 'idempotency_replay_mismatch' then
      raise exception 'PAYFAST_ATOMIC_ITN_INVALID_DUPLICATE_REJECTED_ASSERTION_FAILED result=%', v_invalid_replay;
    end if;

    -- The low-level settlement RPC independently rejects an alternate provider payment ID.
    begin
      perform public.payfast_settle_sandbox_payment(
        v_merchant_refs[1], v_provider_ids[1] || '-LOWLEVEL-ALT',
        4999, -100, 4899,
        'pay_' || replace(gen_random_uuid()::text, '-', ''),
        'pay_ev_' || replace(gen_random_uuid()::text, '-', ''),
        'itn_' || replace(gen_random_uuid()::text, '-', ''),
        v_candidate_refs[1]
      );
      raise exception 'PAYFAST_ATOMIC_ITN_LOW_LEVEL_SECOND_PAYMENT_ALLOWED';
    exception
      when sqlstate '23514' then
        null;
    end;

    -- A second, distinct provider payment ID for an already-paid intent is rejected.
    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[1],
      'pf_payment_id', v_provider_ids[1] || '-ALT',
      'payment_status', 'COMPLETE',
      'amount_gross', '49.99',
      'amount_fee', '-1.00',
      'amount_net', '48.99'
    );
    v_second_payment := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[1], v_provider_ids[1] || '-ALT', 'COMPLETE', '49.99', '-1.00', '48.99',
      v_payload, repeat('z',32), repeat('z',32), true, true, true, true, true, 'test-canonical-hash'
    );
    if v_second_payment->>'accepted' is distinct from 'false'
       or v_second_payment->>'rejection_reason' is distinct from 'payment_intent_already_paid' then
      raise exception 'PAYFAST_ATOMIC_ITN_SECOND_PROVIDER_PAYMENT_REJECTED_ASSERTION_FAILED result=%', v_second_payment;
    end if;
    if exists (
      select 1 from public.finance_payments
      where provider='PAYFAST' and provider_payment_id = v_provider_ids[1] || '-ALT'
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_SECOND_PROVIDER_PAYMENT_SETTLED';
    end if;

    select count(*) into v_receipt_count
      from public.payfast_itn_receipts
     where provider_payment_id = v_provider_ids[1] and accepted is true;
    select count(*) into v_payment_count
      from public.finance_payments
     where provider = 'PAYFAST' and provider_payment_id = v_provider_ids[1];
    select count(*) into v_ledger_count
      from public.payment_evidence_ledger
     where source_ref = v_first->>'itn_ref';

    if v_receipt_count <> 1 or v_payment_count <> 1 or v_ledger_count <> 1 then
      raise exception 'PAYFAST_ATOMIC_ITN_DUPLICATE_COUNTS_FAILED receipts=% payments=% ledger=%',
        v_receipt_count, v_payment_count, v_ledger_count;
    end if;

    select order_status into v_order_status from public.finance_orders where order_ref = v_order_refs[1];
    select invoice_status into v_invoice_status from public.finance_invoices where invoice_ref = v_invoice_refs[1];
    select intent_status into v_intent_status from public.payfast_payment_intents where intent_ref = v_intent_refs[1];

    if v_order_status is distinct from 'PAID'
       or v_invoice_status is distinct from 'PAID'
       or v_intent_status is distinct from 'PAID' then
      raise exception 'PAYFAST_ATOMIC_ITN_FULFILMENT_ASSERTION_FAILED order=% invoice=% intent=%',
        v_order_status, v_invoice_status, v_intent_status;
    end if;

    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[2],
      'pf_payment_id', v_provider_ids[2],
      'payment_status', 'COMPLETE',
      'amount_gross', '49.99',
      'amount_fee', '-1.00',
      'amount_net', '48.99'
    );
    v_bad_signature := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[2], v_provider_ids[2], 'COMPLETE', '49.99', '-1.00', '48.99',
      v_payload, repeat('b',32), repeat('c',32), false, true, true, true, true, 'test-canonical-hash'
    );
    if v_bad_signature->>'accepted' is distinct from 'false'
       or v_bad_signature->>'rejection_reason' is distinct from 'invalid_signature' then
      raise exception 'PAYFAST_ATOMIC_ITN_BAD_SIGNATURE_ASSERTION_FAILED result=%', v_bad_signature;
    end if;

    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[3],
      'pf_payment_id', v_provider_ids[3],
      'payment_status', 'COMPLETE',
      'amount_gross', '50.00',
      'amount_fee', '-1.00',
      'amount_net', '49.00'
    );
    v_bad_amount := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[3], v_provider_ids[3], 'COMPLETE', '50.00', '-1.00', '49.00',
      v_payload, repeat('d',32), repeat('d',32), true, true, true, false, true, 'test-canonical-hash'
    );
    if v_bad_amount->>'accepted' is distinct from 'false'
       or v_bad_amount->>'rejection_reason' is distinct from 'amount_mismatch' then
      raise exception 'PAYFAST_ATOMIC_ITN_BAD_AMOUNT_ASSERTION_FAILED result=%', v_bad_amount;
    end if;

    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[4],
      'pf_payment_id', v_provider_ids[4],
      'payment_status', 'PENDING',
      'amount_gross', '49.99',
      'amount_fee', '-1.00',
      'amount_net', '48.99'
    );
    v_non_complete := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[4], v_provider_ids[4], 'PENDING', '49.99', '-1.00', '48.99',
      v_payload, repeat('e',32), repeat('e',32), true, true, true, true, true, 'test-canonical-hash'
    );
    if v_non_complete->>'accepted' is distinct from 'false'
       or v_non_complete->>'rejection_reason' is distinct from 'payment_not_complete' then
      raise exception 'PAYFAST_ATOMIC_ITN_NON_COMPLETE_ASSERTION_FAILED result=%', v_non_complete;
    end if;


    -- A malformed fee must be rejected without trying to cast nonnumeric text.
    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[5],
      'pf_payment_id', v_provider_ids[5],
      'payment_status', 'COMPLETE',
      'amount_gross', '49.99',
      'amount_fee', 'not-a-number',
      'amount_net', '48.99'
    );
    v_bad_fee := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[5], v_provider_ids[5], 'COMPLETE', '49.99', 'not-a-number', '48.99',
      v_payload, repeat('f',32), repeat('f',32), true, true, true, true, true, 'test-canonical-hash'
    );
    if v_bad_fee->>'accepted' is distinct from 'false'
       or v_bad_fee->>'rejection_reason' is distinct from 'amount_mismatch' then
      raise exception 'PAYFAST_ATOMIC_ITN_BAD_FEE_ASSERTION_FAILED result=%', v_bad_fee;
    end if;

    -- A malformed net must be rejected without trying to cast nonnumeric text.
    v_payload := jsonb_build_object(
      'merchant_id', 'TEST-MERCHANT',
      'm_payment_id', v_merchant_refs[6],
      'pf_payment_id', v_provider_ids[6],
      'payment_status', 'COMPLETE',
      'amount_gross', '49.99',
      'amount_fee', '-1.00',
      'amount_net', 'not-a-number'
    );
    v_bad_net := public.process_payfast_sandbox_itn_atomic(
      v_merchant_refs[6], v_provider_ids[6], 'COMPLETE', '49.99', '-1.00', 'not-a-number',
      v_payload, repeat('g',32), repeat('g',32), true, true, true, true, true, 'test-canonical-hash'
    );
    if v_bad_net->>'accepted' is distinct from 'false'
       or v_bad_net->>'rejection_reason' is distinct from 'amount_mismatch' then
      raise exception 'PAYFAST_ATOMIC_ITN_BAD_NET_ASSERTION_FAILED result=%', v_bad_net;
    end if;

    if exists (
      select 1 from public.finance_payments
      where provider='PAYFAST' and provider_payment_id = any(array[v_provider_ids[2],v_provider_ids[3],v_provider_ids[4],v_provider_ids[5],v_provider_ids[6]])
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_INVALID_CASE_SETTLED_PAYMENT';
    end if;

    -- Rejected cases may retain rejection receipts, but must never partially fulfill an order,
    -- invoice, intent, payment, or accepted-evidence ledger entry.
    if exists (
      select 1 from public.finance_orders
      where order_ref = any(v_order_refs[2:6]) and order_status <> 'PENDING_PAYMENT'
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_REJECTED_PATH_ORDER_FULFILMENT_LEAK';
    end if;
    if exists (
      select 1 from public.finance_invoices
      where invoice_ref = any(v_invoice_refs[2:6]) and invoice_status <> 'OPEN'
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_REJECTED_PATH_INVOICE_FULFILMENT_LEAK';
    end if;
    if exists (
      select 1 from public.payfast_payment_intents
      where intent_ref = any(v_intent_refs[2:6]) and intent_status <> 'CREATED'
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_REJECTED_PATH_INTENT_FULFILMENT_LEAK';
    end if;
    if exists (
      select 1 from public.payfast_itn_receipts
      where provider_payment_id = any(v_provider_ids[2:6]) and accepted is true
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_REJECTED_PATH_ACCEPTED_RECEIPT_LEAK';
    end if;
    if exists (
      select 1 from public.payment_evidence_ledger
      where source_ref like 'itn\\_%' escape '\\'
        and candidate_ref = any(v_candidate_refs[2:6])
        and event_name = 'PAYFAST_SANDBOX_PAYMENT_VERIFIED'
    ) then
      raise exception 'PAYFAST_ATOMIC_ITN_REJECTED_PATH_LEDGER_LEAK';
    end if;

    raise exception using errcode='ZX003', message='ROLLBACK_PAYFAST_ATOMIC_ITN_FIXTURES';
  exception
    when sqlstate 'ZX003' then
      raise notice 'PAYFAST_ATOMIC_ITN_TEST_PASSED: first ITN settled once; duplicate idempotent; invalid signature/amount/non-COMPLETE/malformed fee/net, mismatched replay, PII and second provider payment ID rejected; invalid paths left order/invoice/intent unpaid, created no accepted receipt/settlement ledger, and fixtures were rolled back.';
  end;
end
$payfast_atomic_itn_test$;
