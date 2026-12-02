do $assertions$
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
    if has_table_privilege('anon', format('public.%I', v_table), 'SELECT')
       or has_table_privilege('anon', format('public.%I', v_table), 'INSERT')
       or has_table_privilege('anon', format('public.%I', v_table), 'UPDATE')
       or has_table_privilege('anon', format('public.%I', v_table), 'DELETE')
       or has_table_privilege('anon', format('public.%I', v_table), 'TRUNCATE')
       or has_table_privilege('anon', format('public.%I', v_table), 'REFERENCES')
       or has_table_privilege('anon', format('public.%I', v_table), 'TRIGGER')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'SELECT')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'INSERT')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'UPDATE')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'DELETE')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'TRUNCATE')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'REFERENCES')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'TRIGGER') then
      raise exception 'CLIENT_TABLE_PRIVILEGE_REMAINS: public.%', v_table;
    end if;

    if not has_table_privilege('service_role', format('public.%I', v_table), 'SELECT')
       or not has_table_privilege('service_role', format('public.%I', v_table), 'INSERT')
       or not has_table_privilege('service_role', format('public.%I', v_table), 'UPDATE')
       or not has_table_privilege('service_role', format('public.%I', v_table), 'DELETE') then
      raise exception 'SERVICE_ROLE_ACCESS_MISSING: public.%', v_table;
    end if;
  end loop;
end
$assertions$;

select 'candidate finance/CAO direct-grant regression passed' as result;
