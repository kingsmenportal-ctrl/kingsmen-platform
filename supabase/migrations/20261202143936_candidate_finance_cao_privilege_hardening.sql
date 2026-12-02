-- Candidate-facing finance and CAO state must be accessed through ownership-checking RPCs,
-- not direct table grants. Keep service_role as the backend data-access role.
-- This migration intentionally does not revoke EXECUTE from candidate-facing RPCs:
-- those functions enforce auth.uid(), verified candidate linkage and parent ownership.
begin;

do $hardening$
declare
  v_table text;
  v_tables text[] := array[
    'candidate_communications',
    'cao_choice_items',
    'finance_invoices',
    'finance_orders',
    'finance_payments',
    'payfast_payment_intents'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'REQUIRED_SECURITY_TABLE_MISSING: public.%', v_table
        using errcode = '42P01';
    end if;

    execute format(
      'revoke all privileges on table public.%I from public, anon, authenticated',
      v_table
    );
    execute format(
      'grant all privileges on table public.%I to service_role',
      v_table
    );
  end loop;
end
$hardening$;

commit;
