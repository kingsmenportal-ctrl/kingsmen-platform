-- Harden invalid PayFast fee/net parsing: no untrusted text reaches a numeric cast
-- until lexical and length checks have already passed in a nested PL/pgSQL branch.
-- The original atomic receipt/audit/settlement contract and service_role-only grants remain.
create or replace function public.process_payfast_sandbox_itn_atomic(
  p_merchant_reference text,
  p_provider_payment_id text,
  p_payment_status text,
  p_amount_gross text,
  p_amount_fee text,
  p_amount_net text,
  p_received_payload jsonb,
  p_received_signature text,
  p_calculated_signature text,
  p_signature_valid boolean,
  p_ip_valid boolean,
  p_provider_valid boolean,
  p_amount_valid boolean,
  p_merchant_valid boolean,
  p_canonical_string_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_intent public.payfast_payment_intents%rowtype;
  v_prior public.payfast_itn_receipts%rowtype;
  v_intent_found boolean := false;
  v_amount_fields_valid boolean := true;
  v_gross_cents integer;
  v_fee_cents integer := 0;
  v_net_cents integer;
  v_amount_valid boolean := false;
  v_accepted boolean := false;
  v_duplicate boolean := false;
  v_rejection_reason text;
  v_merchant_reference text := nullif(trim(coalesce(p_merchant_reference, '')), '');
  v_provider_payment_id text := nullif(trim(coalesce(p_provider_payment_id, '')), '');
  v_payment_status text := nullif(trim(coalesce(p_payment_status, '')), '');
  v_idempotency_key text;
  v_receipt_ref text;
  v_receipt_evidence_ref text;
  v_payment_ref text;
  v_payment_evidence_ref text;
  v_audit_ref text;
  v_saved_itn_ref text;
  v_settlement jsonb;
  v_now timestamptz := clock_timestamp();
begin
  if jsonb_typeof(p_received_payload) is distinct from 'object'
     or p_received_payload ? 'merchant_key'
     or p_received_payload ? 'passphrase'
     or p_received_payload ? 'signature'
     or p_received_payload ? 'SUPABASE_SERVICE_ROLE_KEY' then
    raise exception 'payfast_itn_sanitized_payload_required' using errcode = '22023';
  end if;

  v_idempotency_key :=
    'payfast-itn:' || coalesce(v_merchant_reference, '(unknown)') || ':' ||
    coalesce(v_provider_payment_id, '(unknown)') || ':' ||
    coalesce(v_payment_status, '(unknown)');

  if coalesce(p_amount_gross, '') ~ '^[0-9]+([.][0-9]{1,2})?$'
     and length(p_amount_gross) <= 16 then
    if (p_amount_gross::numeric * 100) between 0 and 2147483647 then
      v_gross_cents := round(p_amount_gross::numeric * 100)::integer;
    else
      v_amount_fields_valid := false;
    end if;
  else
    v_amount_fields_valid := false;
  end if;

  if coalesce(p_amount_fee, '') = '' then
    v_fee_cents := 0;
  elsif p_amount_fee ~ '^-?[0-9]+([.][0-9]{1,2})?

  if coalesce(p_amount_net, '') = '' then
    if v_gross_cents is not null then
      v_net_cents := v_gross_cents + v_fee_cents;
    end if;
  elsif p_amount_net ~ '^[0-9]+([.][0-9]{1,2})?

  if v_merchant_reference is not null then
    select * into v_intent
      from public.payfast_payment_intents
     where merchant_reference = v_merchant_reference
     for update;
    v_intent_found := found;
  end if;

  v_amount_valid := coalesce(p_amount_valid, false)
    and v_amount_fields_valid
    and v_intent_found
    and v_intent.currency = 'ZAR'
    and v_gross_cents is not null
    and v_gross_cents = v_intent.amount_cents
    and v_net_cents is not null
    and v_net_cents = v_gross_cents + v_fee_cents;

  -- Exact accepted replays acknowledge idempotently. The transactionally coupled
  -- settlement RPC is invoked again only as an idempotent recovery for older receipts.
  select * into v_prior
    from public.payfast_itn_receipts r
   where r.accepted = true
     and r.idempotency_key = v_idempotency_key
   order by r.received_at
   limit 1
   for update;

  if found then
    if v_prior.merchant_reference = coalesce(v_merchant_reference, '(unknown)')
       and v_prior.provider_payment_id is not distinct from v_provider_payment_id
       and v_prior.payment_status is not distinct from v_payment_status
       and v_prior.amount_gross is not distinct from p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      if v_intent_found and v_amount_valid then
        v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
        v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
        v_settlement := public.payfast_settle_sandbox_payment(
          v_merchant_reference, v_provider_payment_id, v_gross_cents,
          v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
          v_prior.itn_ref, v_intent.candidate_ref::text
        );
      else
        v_settlement := jsonb_build_object('status', 'already_accepted');
      end if;

      v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn_duplicate',
        true, p_canonical_string_hash,
        'accepted duplicate acknowledged; duplicate=true; no second receipt; settlement_status=' ||
          coalesce(v_settlement->>'status', 'unknown')
      );

      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_duplicate := true;
    v_rejection_reason := 'idempotency_replay_mismatch';
  else
    -- A provider payment ID may not be reused for a different merchant reference,
    -- even if an attacker alters the idempotency tuple.
    if v_provider_payment_id is not null then
      select * into v_prior
        from public.payfast_itn_receipts r
       where r.accepted = true and r.provider_payment_id = v_provider_payment_id
       order by r.received_at
       limit 1
       for update;
      if found then
        v_duplicate := true;
        v_rejection_reason := 'provider_payment_id_conflict';
      end if;
    end if;
  end if;

  if v_rejection_reason is null then
    if not v_intent_found then
      v_rejection_reason := 'unknown_payment_reference';
    elsif not coalesce(p_signature_valid, false) then
      v_rejection_reason := 'invalid_signature';
    elsif not coalesce(p_provider_valid, false) then
      v_rejection_reason := 'provider_validation_failed';
    elsif not coalesce(p_ip_valid, false) then
      v_rejection_reason := 'source_ip_not_allowlisted';
    elsif not v_amount_valid then
      v_rejection_reason := 'amount_mismatch';
    elsif not coalesce(p_merchant_valid, false) then
      v_rejection_reason := 'merchant_mismatch';
    elsif v_payment_status is distinct from 'COMPLETE' then
      v_rejection_reason := 'payment_not_complete';
    elsif v_provider_payment_id is null then
      v_rejection_reason := 'provider_payment_id_required';
    end if;
  end if;

  v_accepted := v_rejection_reason is null;
  v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
  v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');

  if not v_accepted then
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, coalesce(v_merchant_reference, '(unknown)'), v_provider_payment_id,
      v_payment_status, p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, coalesce(p_signature_valid, false),
      coalesce(p_ip_valid, false), v_amount_valid, v_duplicate, false,
      v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn',
      coalesce(p_signature_valid, false), p_canonical_string_hash,
      'provider_valid=' || coalesce(p_provider_valid, false)::text ||
      ';ip_valid=' || coalesce(p_ip_valid, false)::text ||
      ';amount_valid=' || v_amount_valid::text ||
      ';accepted=false;reason=' || coalesce(v_rejection_reason, 'rejected') ||
      ';duplicate=' || v_duplicate::text
    );

    return jsonb_build_object(
      'accepted', false, 'duplicate', v_duplicate, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_itn_receipts (
    itn_ref, merchant_reference, provider_payment_id, payment_status,
    amount_gross, amount_fee, amount_net, received_payload,
    received_signature, calculated_signature, signature_valid, ip_valid,
    amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
  ) values (
    v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
    p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
    p_received_signature, p_calculated_signature, true, true,
    true, false, true, null, v_idempotency_key, v_receipt_evidence_ref
  )
  on conflict do nothing
  returning itn_ref into v_saved_itn_ref;

  if v_saved_itn_ref is null then
    select * into v_prior
      from public.payfast_itn_receipts r
     where r.accepted = true
       and (r.idempotency_key = v_idempotency_key or r.provider_payment_id = v_provider_payment_id)
     order by r.received_at
     limit 1
     for update;

    if found
       and v_prior.merchant_reference = v_merchant_reference
       and v_prior.provider_payment_id = v_provider_payment_id
       and v_prior.payment_status = v_payment_status
       and v_prior.amount_gross = p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
      v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
      v_settlement := public.payfast_settle_sandbox_payment(
        v_merchant_reference, v_provider_payment_id, v_gross_cents,
        v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
        v_prior.itn_ref, v_intent.candidate_ref::text
      );
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, v_merchant_reference, 'sandbox_itn_duplicate', true,
        p_canonical_string_hash,
        'accepted duplicate acknowledged after concurrent insert; duplicate=true; no second receipt'
      );
      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_rejection_reason := 'provider_payment_id_conflict';
    v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
    v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
      p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, true, true,
      true, true, false, v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, v_merchant_reference, 'sandbox_itn',
      true, p_canonical_string_hash,
      'provider_valid=true;ip_valid=true;amount_valid=true;accepted=false;reason=' ||
        v_rejection_reason || ';duplicate=true'
    );
    return jsonb_build_object(
      'accepted', false, 'duplicate', true, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_signature_audit (
    audit_ref, merchant_reference, verification_stage, signature_valid,
    canonical_string_hash, notes
  ) values (
    v_audit_ref, v_merchant_reference, 'sandbox_itn',
    true, p_canonical_string_hash,
    'provider_valid=true;ip_valid=true;amount_valid=true;accepted=true;reason=none;duplicate=false'
  );

  v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_settlement := public.payfast_settle_sandbox_payment(
    v_merchant_reference, v_provider_payment_id, v_gross_cents,
    v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
    v_receipt_ref, v_intent.candidate_ref::text
  );

  return jsonb_build_object(
    'accepted', true, 'duplicate', false, 'itn_ref', v_receipt_ref,
    'settlement_status', coalesce(v_settlement->>'status', 'settled')
  );
end;
$function$;
 and length(p_amount_fee) <= 16 then
    -- Cast only after the lexical guard, inside a nested branch. SQL AND operands
    -- may be reordered by the planner and must not be used as cast guards.
    if (p_amount_fee::numeric * 100) between -2147483648 and 2147483647 then
      v_fee_cents := round(p_amount_fee::numeric * 100)::integer;
    else
      v_amount_fields_valid := false;
    end if;
  else
    v_amount_fields_valid := false;
  end if;

  if coalesce(p_amount_net, '') = '' then
    if v_gross_cents is not null then
      v_net_cents := v_gross_cents + v_fee_cents;
    end if;
  elsif p_amount_net ~ '^[0-9]+([.][0-9]{1,2})?$'
        and length(p_amount_net) <= 16
        and (p_amount_net::numeric * 100) between 0 and 2147483647 then
    v_net_cents := round(p_amount_net::numeric * 100)::integer;
  else
    v_amount_fields_valid := false;
  end if;

  if v_merchant_reference is not null then
    select * into v_intent
      from public.payfast_payment_intents
     where merchant_reference = v_merchant_reference
     for update;
    v_intent_found := found;
  end if;

  v_amount_valid := coalesce(p_amount_valid, false)
    and v_amount_fields_valid
    and v_intent_found
    and v_intent.currency = 'ZAR'
    and v_gross_cents is not null
    and v_gross_cents = v_intent.amount_cents
    and v_net_cents is not null
    and v_net_cents = v_gross_cents + v_fee_cents;

  -- Exact accepted replays acknowledge idempotently. The transactionally coupled
  -- settlement RPC is invoked again only as an idempotent recovery for older receipts.
  select * into v_prior
    from public.payfast_itn_receipts r
   where r.accepted = true
     and r.idempotency_key = v_idempotency_key
   order by r.received_at
   limit 1
   for update;

  if found then
    if v_prior.merchant_reference = coalesce(v_merchant_reference, '(unknown)')
       and v_prior.provider_payment_id is not distinct from v_provider_payment_id
       and v_prior.payment_status is not distinct from v_payment_status
       and v_prior.amount_gross is not distinct from p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      if v_intent_found and v_amount_valid then
        v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
        v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
        v_settlement := public.payfast_settle_sandbox_payment(
          v_merchant_reference, v_provider_payment_id, v_gross_cents,
          v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
          v_prior.itn_ref, v_intent.candidate_ref::text
        );
      else
        v_settlement := jsonb_build_object('status', 'already_accepted');
      end if;

      v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn_duplicate',
        true, p_canonical_string_hash,
        'accepted duplicate acknowledged; duplicate=true; no second receipt; settlement_status=' ||
          coalesce(v_settlement->>'status', 'unknown')
      );

      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_duplicate := true;
    v_rejection_reason := 'idempotency_replay_mismatch';
  else
    -- A provider payment ID may not be reused for a different merchant reference,
    -- even if an attacker alters the idempotency tuple.
    if v_provider_payment_id is not null then
      select * into v_prior
        from public.payfast_itn_receipts r
       where r.accepted = true and r.provider_payment_id = v_provider_payment_id
       order by r.received_at
       limit 1
       for update;
      if found then
        v_duplicate := true;
        v_rejection_reason := 'provider_payment_id_conflict';
      end if;
    end if;
  end if;

  if v_rejection_reason is null then
    if not v_intent_found then
      v_rejection_reason := 'unknown_payment_reference';
    elsif not coalesce(p_signature_valid, false) then
      v_rejection_reason := 'invalid_signature';
    elsif not coalesce(p_provider_valid, false) then
      v_rejection_reason := 'provider_validation_failed';
    elsif not coalesce(p_ip_valid, false) then
      v_rejection_reason := 'source_ip_not_allowlisted';
    elsif not v_amount_valid then
      v_rejection_reason := 'amount_mismatch';
    elsif not coalesce(p_merchant_valid, false) then
      v_rejection_reason := 'merchant_mismatch';
    elsif v_payment_status is distinct from 'COMPLETE' then
      v_rejection_reason := 'payment_not_complete';
    elsif v_provider_payment_id is null then
      v_rejection_reason := 'provider_payment_id_required';
    end if;
  end if;

  v_accepted := v_rejection_reason is null;
  v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
  v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');

  if not v_accepted then
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, coalesce(v_merchant_reference, '(unknown)'), v_provider_payment_id,
      v_payment_status, p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, coalesce(p_signature_valid, false),
      coalesce(p_ip_valid, false), v_amount_valid, v_duplicate, false,
      v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn',
      coalesce(p_signature_valid, false), p_canonical_string_hash,
      'provider_valid=' || coalesce(p_provider_valid, false)::text ||
      ';ip_valid=' || coalesce(p_ip_valid, false)::text ||
      ';amount_valid=' || v_amount_valid::text ||
      ';accepted=false;reason=' || coalesce(v_rejection_reason, 'rejected') ||
      ';duplicate=' || v_duplicate::text
    );

    return jsonb_build_object(
      'accepted', false, 'duplicate', v_duplicate, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_itn_receipts (
    itn_ref, merchant_reference, provider_payment_id, payment_status,
    amount_gross, amount_fee, amount_net, received_payload,
    received_signature, calculated_signature, signature_valid, ip_valid,
    amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
  ) values (
    v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
    p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
    p_received_signature, p_calculated_signature, true, true,
    true, false, true, null, v_idempotency_key, v_receipt_evidence_ref
  )
  on conflict do nothing
  returning itn_ref into v_saved_itn_ref;

  if v_saved_itn_ref is null then
    select * into v_prior
      from public.payfast_itn_receipts r
     where r.accepted = true
       and (r.idempotency_key = v_idempotency_key or r.provider_payment_id = v_provider_payment_id)
     order by r.received_at
     limit 1
     for update;

    if found
       and v_prior.merchant_reference = v_merchant_reference
       and v_prior.provider_payment_id = v_provider_payment_id
       and v_prior.payment_status = v_payment_status
       and v_prior.amount_gross = p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
      v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
      v_settlement := public.payfast_settle_sandbox_payment(
        v_merchant_reference, v_provider_payment_id, v_gross_cents,
        v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
        v_prior.itn_ref, v_intent.candidate_ref::text
      );
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, v_merchant_reference, 'sandbox_itn_duplicate', true,
        p_canonical_string_hash,
        'accepted duplicate acknowledged after concurrent insert; duplicate=true; no second receipt'
      );
      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_rejection_reason := 'provider_payment_id_conflict';
    v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
    v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
      p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, true, true,
      true, true, false, v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, v_merchant_reference, 'sandbox_itn',
      true, p_canonical_string_hash,
      'provider_valid=true;ip_valid=true;amount_valid=true;accepted=false;reason=' ||
        v_rejection_reason || ';duplicate=true'
    );
    return jsonb_build_object(
      'accepted', false, 'duplicate', true, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_signature_audit (
    audit_ref, merchant_reference, verification_stage, signature_valid,
    canonical_string_hash, notes
  ) values (
    v_audit_ref, v_merchant_reference, 'sandbox_itn',
    true, p_canonical_string_hash,
    'provider_valid=true;ip_valid=true;amount_valid=true;accepted=true;reason=none;duplicate=false'
  );

  v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_settlement := public.payfast_settle_sandbox_payment(
    v_merchant_reference, v_provider_payment_id, v_gross_cents,
    v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
    v_receipt_ref, v_intent.candidate_ref::text
  );

  return jsonb_build_object(
    'accepted', true, 'duplicate', false, 'itn_ref', v_receipt_ref,
    'settlement_status', coalesce(v_settlement->>'status', 'settled')
  );
end;
$function$;
 and length(p_amount_net) <= 16 then
    -- Keep invalid text away from numeric casts. A bad net remains a rejected ITN.
    if (p_amount_net::numeric * 100) between 0 and 2147483647 then
      v_net_cents := round(p_amount_net::numeric * 100)::integer;
    else
      v_amount_fields_valid := false;
    end if;
  else
    v_amount_fields_valid := false;
  end if;

  if v_merchant_reference is not null then
    select * into v_intent
      from public.payfast_payment_intents
     where merchant_reference = v_merchant_reference
     for update;
    v_intent_found := found;
  end if;

  v_amount_valid := coalesce(p_amount_valid, false)
    and v_amount_fields_valid
    and v_intent_found
    and v_intent.currency = 'ZAR'
    and v_gross_cents is not null
    and v_gross_cents = v_intent.amount_cents
    and v_net_cents is not null
    and v_net_cents = v_gross_cents + v_fee_cents;

  -- Exact accepted replays acknowledge idempotently. The transactionally coupled
  -- settlement RPC is invoked again only as an idempotent recovery for older receipts.
  select * into v_prior
    from public.payfast_itn_receipts r
   where r.accepted = true
     and r.idempotency_key = v_idempotency_key
   order by r.received_at
   limit 1
   for update;

  if found then
    if v_prior.merchant_reference = coalesce(v_merchant_reference, '(unknown)')
       and v_prior.provider_payment_id is not distinct from v_provider_payment_id
       and v_prior.payment_status is not distinct from v_payment_status
       and v_prior.amount_gross is not distinct from p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      if v_intent_found and v_amount_valid then
        v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
        v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
        v_settlement := public.payfast_settle_sandbox_payment(
          v_merchant_reference, v_provider_payment_id, v_gross_cents,
          v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
          v_prior.itn_ref, v_intent.candidate_ref::text
        );
      else
        v_settlement := jsonb_build_object('status', 'already_accepted');
      end if;

      v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn_duplicate',
        true, p_canonical_string_hash,
        'accepted duplicate acknowledged; duplicate=true; no second receipt; settlement_status=' ||
          coalesce(v_settlement->>'status', 'unknown')
      );

      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_duplicate := true;
    v_rejection_reason := 'idempotency_replay_mismatch';
  else
    -- A provider payment ID may not be reused for a different merchant reference,
    -- even if an attacker alters the idempotency tuple.
    if v_provider_payment_id is not null then
      select * into v_prior
        from public.payfast_itn_receipts r
       where r.accepted = true and r.provider_payment_id = v_provider_payment_id
       order by r.received_at
       limit 1
       for update;
      if found then
        v_duplicate := true;
        v_rejection_reason := 'provider_payment_id_conflict';
      end if;
    end if;
  end if;

  if v_rejection_reason is null then
    if not v_intent_found then
      v_rejection_reason := 'unknown_payment_reference';
    elsif not coalesce(p_signature_valid, false) then
      v_rejection_reason := 'invalid_signature';
    elsif not coalesce(p_provider_valid, false) then
      v_rejection_reason := 'provider_validation_failed';
    elsif not coalesce(p_ip_valid, false) then
      v_rejection_reason := 'source_ip_not_allowlisted';
    elsif not v_amount_valid then
      v_rejection_reason := 'amount_mismatch';
    elsif not coalesce(p_merchant_valid, false) then
      v_rejection_reason := 'merchant_mismatch';
    elsif v_payment_status is distinct from 'COMPLETE' then
      v_rejection_reason := 'payment_not_complete';
    elsif v_provider_payment_id is null then
      v_rejection_reason := 'provider_payment_id_required';
    end if;
  end if;

  v_accepted := v_rejection_reason is null;
  v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
  v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');

  if not v_accepted then
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, coalesce(v_merchant_reference, '(unknown)'), v_provider_payment_id,
      v_payment_status, p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, coalesce(p_signature_valid, false),
      coalesce(p_ip_valid, false), v_amount_valid, v_duplicate, false,
      v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn',
      coalesce(p_signature_valid, false), p_canonical_string_hash,
      'provider_valid=' || coalesce(p_provider_valid, false)::text ||
      ';ip_valid=' || coalesce(p_ip_valid, false)::text ||
      ';amount_valid=' || v_amount_valid::text ||
      ';accepted=false;reason=' || coalesce(v_rejection_reason, 'rejected') ||
      ';duplicate=' || v_duplicate::text
    );

    return jsonb_build_object(
      'accepted', false, 'duplicate', v_duplicate, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_itn_receipts (
    itn_ref, merchant_reference, provider_payment_id, payment_status,
    amount_gross, amount_fee, amount_net, received_payload,
    received_signature, calculated_signature, signature_valid, ip_valid,
    amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
  ) values (
    v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
    p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
    p_received_signature, p_calculated_signature, true, true,
    true, false, true, null, v_idempotency_key, v_receipt_evidence_ref
  )
  on conflict do nothing
  returning itn_ref into v_saved_itn_ref;

  if v_saved_itn_ref is null then
    select * into v_prior
      from public.payfast_itn_receipts r
     where r.accepted = true
       and (r.idempotency_key = v_idempotency_key or r.provider_payment_id = v_provider_payment_id)
     order by r.received_at
     limit 1
     for update;

    if found
       and v_prior.merchant_reference = v_merchant_reference
       and v_prior.provider_payment_id = v_provider_payment_id
       and v_prior.payment_status = v_payment_status
       and v_prior.amount_gross = p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
      v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
      v_settlement := public.payfast_settle_sandbox_payment(
        v_merchant_reference, v_provider_payment_id, v_gross_cents,
        v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
        v_prior.itn_ref, v_intent.candidate_ref::text
      );
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, v_merchant_reference, 'sandbox_itn_duplicate', true,
        p_canonical_string_hash,
        'accepted duplicate acknowledged after concurrent insert; duplicate=true; no second receipt'
      );
      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_rejection_reason := 'provider_payment_id_conflict';
    v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
    v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
      p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, true, true,
      true, true, false, v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, v_merchant_reference, 'sandbox_itn',
      true, p_canonical_string_hash,
      'provider_valid=true;ip_valid=true;amount_valid=true;accepted=false;reason=' ||
        v_rejection_reason || ';duplicate=true'
    );
    return jsonb_build_object(
      'accepted', false, 'duplicate', true, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_signature_audit (
    audit_ref, merchant_reference, verification_stage, signature_valid,
    canonical_string_hash, notes
  ) values (
    v_audit_ref, v_merchant_reference, 'sandbox_itn',
    true, p_canonical_string_hash,
    'provider_valid=true;ip_valid=true;amount_valid=true;accepted=true;reason=none;duplicate=false'
  );

  v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_settlement := public.payfast_settle_sandbox_payment(
    v_merchant_reference, v_provider_payment_id, v_gross_cents,
    v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
    v_receipt_ref, v_intent.candidate_ref::text
  );

  return jsonb_build_object(
    'accepted', true, 'duplicate', false, 'itn_ref', v_receipt_ref,
    'settlement_status', coalesce(v_settlement->>'status', 'settled')
  );
end;
$function$;
 and length(p_amount_fee) <= 16 then
    -- Cast only after the lexical guard, inside a nested branch. SQL AND operands
    -- may be reordered by the planner and must not be used as cast guards.
    if (p_amount_fee::numeric * 100) between -2147483648 and 2147483647 then
      v_fee_cents := round(p_amount_fee::numeric * 100)::integer;
    else
      v_amount_fields_valid := false;
    end if;
  else
    v_amount_fields_valid := false;
  end if;

  if coalesce(p_amount_net, '') = '' then
    if v_gross_cents is not null then
      v_net_cents := v_gross_cents + v_fee_cents;
    end if;
  elsif p_amount_net ~ '^[0-9]+([.][0-9]{1,2})?$'
        and length(p_amount_net) <= 16
        and (p_amount_net::numeric * 100) between 0 and 2147483647 then
    v_net_cents := round(p_amount_net::numeric * 100)::integer;
  else
    v_amount_fields_valid := false;
  end if;

  if v_merchant_reference is not null then
    select * into v_intent
      from public.payfast_payment_intents
     where merchant_reference = v_merchant_reference
     for update;
    v_intent_found := found;
  end if;

  v_amount_valid := coalesce(p_amount_valid, false)
    and v_amount_fields_valid
    and v_intent_found
    and v_intent.currency = 'ZAR'
    and v_gross_cents is not null
    and v_gross_cents = v_intent.amount_cents
    and v_net_cents is not null
    and v_net_cents = v_gross_cents + v_fee_cents;

  -- Exact accepted replays acknowledge idempotently. The transactionally coupled
  -- settlement RPC is invoked again only as an idempotent recovery for older receipts.
  select * into v_prior
    from public.payfast_itn_receipts r
   where r.accepted = true
     and r.idempotency_key = v_idempotency_key
   order by r.received_at
   limit 1
   for update;

  if found then
    if v_prior.merchant_reference = coalesce(v_merchant_reference, '(unknown)')
       and v_prior.provider_payment_id is not distinct from v_provider_payment_id
       and v_prior.payment_status is not distinct from v_payment_status
       and v_prior.amount_gross is not distinct from p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      if v_intent_found and v_amount_valid then
        v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
        v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
        v_settlement := public.payfast_settle_sandbox_payment(
          v_merchant_reference, v_provider_payment_id, v_gross_cents,
          v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
          v_prior.itn_ref, v_intent.candidate_ref::text
        );
      else
        v_settlement := jsonb_build_object('status', 'already_accepted');
      end if;

      v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn_duplicate',
        true, p_canonical_string_hash,
        'accepted duplicate acknowledged; duplicate=true; no second receipt; settlement_status=' ||
          coalesce(v_settlement->>'status', 'unknown')
      );

      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_duplicate := true;
    v_rejection_reason := 'idempotency_replay_mismatch';
  else
    -- A provider payment ID may not be reused for a different merchant reference,
    -- even if an attacker alters the idempotency tuple.
    if v_provider_payment_id is not null then
      select * into v_prior
        from public.payfast_itn_receipts r
       where r.accepted = true and r.provider_payment_id = v_provider_payment_id
       order by r.received_at
       limit 1
       for update;
      if found then
        v_duplicate := true;
        v_rejection_reason := 'provider_payment_id_conflict';
      end if;
    end if;
  end if;

  if v_rejection_reason is null then
    if not v_intent_found then
      v_rejection_reason := 'unknown_payment_reference';
    elsif not coalesce(p_signature_valid, false) then
      v_rejection_reason := 'invalid_signature';
    elsif not coalesce(p_provider_valid, false) then
      v_rejection_reason := 'provider_validation_failed';
    elsif not coalesce(p_ip_valid, false) then
      v_rejection_reason := 'source_ip_not_allowlisted';
    elsif not v_amount_valid then
      v_rejection_reason := 'amount_mismatch';
    elsif not coalesce(p_merchant_valid, false) then
      v_rejection_reason := 'merchant_mismatch';
    elsif v_payment_status is distinct from 'COMPLETE' then
      v_rejection_reason := 'payment_not_complete';
    elsif v_provider_payment_id is null then
      v_rejection_reason := 'provider_payment_id_required';
    end if;
  end if;

  v_accepted := v_rejection_reason is null;
  v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
  v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_audit_ref := 'pfa_' || replace(gen_random_uuid()::text, '-', '');

  if not v_accepted then
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, coalesce(v_merchant_reference, '(unknown)'), v_provider_payment_id,
      v_payment_status, p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, coalesce(p_signature_valid, false),
      coalesce(p_ip_valid, false), v_amount_valid, v_duplicate, false,
      v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, coalesce(v_merchant_reference, '(unknown)'), 'sandbox_itn',
      coalesce(p_signature_valid, false), p_canonical_string_hash,
      'provider_valid=' || coalesce(p_provider_valid, false)::text ||
      ';ip_valid=' || coalesce(p_ip_valid, false)::text ||
      ';amount_valid=' || v_amount_valid::text ||
      ';accepted=false;reason=' || coalesce(v_rejection_reason, 'rejected') ||
      ';duplicate=' || v_duplicate::text
    );

    return jsonb_build_object(
      'accepted', false, 'duplicate', v_duplicate, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_itn_receipts (
    itn_ref, merchant_reference, provider_payment_id, payment_status,
    amount_gross, amount_fee, amount_net, received_payload,
    received_signature, calculated_signature, signature_valid, ip_valid,
    amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
  ) values (
    v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
    p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
    p_received_signature, p_calculated_signature, true, true,
    true, false, true, null, v_idempotency_key, v_receipt_evidence_ref
  )
  on conflict do nothing
  returning itn_ref into v_saved_itn_ref;

  if v_saved_itn_ref is null then
    select * into v_prior
      from public.payfast_itn_receipts r
     where r.accepted = true
       and (r.idempotency_key = v_idempotency_key or r.provider_payment_id = v_provider_payment_id)
     order by r.received_at
     limit 1
     for update;

    if found
       and v_prior.merchant_reference = v_merchant_reference
       and v_prior.provider_payment_id = v_provider_payment_id
       and v_prior.payment_status = v_payment_status
       and v_prior.amount_gross = p_amount_gross
       and v_prior.received_signature is not distinct from p_received_signature
       and v_prior.received_payload = p_received_payload then
      v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
      v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
      v_settlement := public.payfast_settle_sandbox_payment(
        v_merchant_reference, v_provider_payment_id, v_gross_cents,
        v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
        v_prior.itn_ref, v_intent.candidate_ref::text
      );
      insert into public.payfast_signature_audit (
        audit_ref, merchant_reference, verification_stage, signature_valid,
        canonical_string_hash, notes
      ) values (
        v_audit_ref, v_merchant_reference, 'sandbox_itn_duplicate', true,
        p_canonical_string_hash,
        'accepted duplicate acknowledged after concurrent insert; duplicate=true; no second receipt'
      );
      return jsonb_build_object(
        'accepted', true, 'duplicate', true, 'itn_ref', v_prior.itn_ref,
        'settlement_status', coalesce(v_settlement->>'status', 'already_accepted')
      );
    end if;

    v_rejection_reason := 'provider_payment_id_conflict';
    v_receipt_ref := 'itn_' || replace(gen_random_uuid()::text, '-', '');
    v_receipt_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.payfast_itn_receipts (
      itn_ref, merchant_reference, provider_payment_id, payment_status,
      amount_gross, amount_fee, amount_net, received_payload,
      received_signature, calculated_signature, signature_valid, ip_valid,
      amount_valid, duplicate, accepted, rejection_reason, idempotency_key, evidence_ref
    ) values (
      v_receipt_ref, v_merchant_reference, v_provider_payment_id, v_payment_status,
      p_amount_gross, p_amount_fee, p_amount_net, p_received_payload,
      p_received_signature, p_calculated_signature, true, true,
      true, true, false, v_rejection_reason, v_idempotency_key, v_receipt_evidence_ref
    );

    insert into public.payfast_signature_audit (
      audit_ref, merchant_reference, verification_stage, signature_valid,
      canonical_string_hash, notes
    ) values (
      v_audit_ref, v_merchant_reference, 'sandbox_itn',
      true, p_canonical_string_hash,
      'provider_valid=true;ip_valid=true;amount_valid=true;accepted=false;reason=' ||
        v_rejection_reason || ';duplicate=true'
    );
    return jsonb_build_object(
      'accepted', false, 'duplicate', true, 'itn_ref', v_receipt_ref,
      'rejection_reason', v_rejection_reason
    );
  end if;

  insert into public.payfast_signature_audit (
    audit_ref, merchant_reference, verification_stage, signature_valid,
    canonical_string_hash, notes
  ) values (
    v_audit_ref, v_merchant_reference, 'sandbox_itn',
    true, p_canonical_string_hash,
    'provider_valid=true;ip_valid=true;amount_valid=true;accepted=true;reason=none;duplicate=false'
  );

  v_payment_ref := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  v_payment_evidence_ref := 'pay_ev_' || replace(gen_random_uuid()::text, '-', '');
  v_settlement := public.payfast_settle_sandbox_payment(
    v_merchant_reference, v_provider_payment_id, v_gross_cents,
    v_fee_cents, v_net_cents, v_payment_ref, v_payment_evidence_ref,
    v_receipt_ref, v_intent.candidate_ref::text
  );

  return jsonb_build_object(
    'accepted', true, 'duplicate', false, 'itn_ref', v_receipt_ref,
    'settlement_status', coalesce(v_settlement->>'status', 'settled')
  );
end;
$function$;

revoke all on function public.process_payfast_sandbox_itn_atomic(
  text,text,text,text,text,text,jsonb,text,text,boolean,boolean,boolean,boolean,boolean,text
) from public, anon, authenticated;
grant execute on function public.process_payfast_sandbox_itn_atomic(
  text,text,text,text,text,text,jsonb,text,text,boolean,boolean,boolean,boolean,boolean,text
) to service_role;

do $postconditions$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='process_payfast_sandbox_itn_atomic'
      and p.prosecdef is true
      and position('pg_catalog' in coalesce(array_to_string(p.proconfig, ','), '')) > 0
  ) then
    raise exception 'PayFast atomic ITN function security/search_path postcondition failed';
  end if;

  if has_function_privilege('anon', 'public.process_payfast_sandbox_itn_atomic(text,text,text,text,text,text,jsonb,text,text,boolean,boolean,boolean,boolean,boolean,text)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.process_payfast_sandbox_itn_atomic(text,text,text,text,text,text,jsonb,text,text,boolean,boolean,boolean,boolean,boolean,text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.process_payfast_sandbox_itn_atomic(text,text,text,text,text,text,jsonb,text,text,boolean,boolean,boolean,boolean,boolean,text)'::regprocedure, 'EXECUTE') then
    raise exception 'PayFast atomic ITN function grants postcondition failed';
  end if;

  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='uq_payfast_itn_receipts_accepted_idempotency_key')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='uq_payfast_itn_receipts_accepted_provider_payment_id')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='uq_finance_payments_payfast_provider_payment_id') then
    raise exception 'PayFast accepted ITN idempotency/provider payment unique-index postcondition failed';
  end if;
end;
$postconditions$;
