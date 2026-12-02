-- Kingsmen read-only launch inventory.
-- Run against the intended Supabase project using a read-only/auditor session.
-- SELECT statements only: no DDL, row mutation, grants, or migration application.

WITH
public_tables AS (
  SELECT count(*)::int AS total
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
),
rls_without_policies AS (
  SELECT count(*)::int AS total
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = n.nspname AND p.tablename = c.relname
    )
),
browser_grants AS (
  SELECT count(*)::int AS privilege_rows,
         count(DISTINCT table_name)::int AS affected_tables,
         count(DISTINCT grantee)::int AS browser_roles
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public'
    AND grantee IN ('anon', 'authenticated')
    AND table_name IN (
      'candidate_communications', 'cao_choice_items', 'finance_invoices',
      'finance_orders', 'finance_payments', 'payfast_payment_intents'
    )
),
security_definer_functions AS (
  SELECT
    count(*)::int AS total,
    count(*) FILTER (WHERE has_function_privilege('authenticated', p.oid, 'EXECUTE'))::int
      AS executable_by_authenticated
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prosecdef
),
core_policies AS (
  SELECT
    count(*)::int AS total,
    count(*) FILTER (WHERE 'public' = ANY(roles))::int AS policies_applying_to_public_role,
    count(*) FILTER (WHERE cmd IN ('INSERT', 'UPDATE', 'ALL'))::int AS write_capable_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (
      'candidates', 'candidate_profiles', 'candidate_auth_identity_links',
      'applications', 'candidate_private_documents', 'cao_choice_items',
      'candidate_communications'
    )
),
metrics AS (
  SELECT jsonb_build_object(
    'candidates', (SELECT count(*) FROM public.candidates),
    'candidate_profiles', (SELECT count(*) FROM public.candidate_profiles),
    'verified_auth_candidate_links', (
      SELECT count(*) FROM public.candidate_auth_identity_links
      WHERE link_status = 'VERIFIED'
        AND verified_at IS NOT NULL
        AND verified_by IS NOT NULL
    ),
    'applications', (SELECT count(*) FROM public.applications),
    'private_documents', (SELECT count(*) FROM public.candidate_private_documents),
    'route_categories', (SELECT count(*) FROM public.route_categories),
    'route_providers', (SELECT count(*) FROM public.route_providers),
    'route_programmes', (SELECT count(*) FROM public.route_programmes),
    'candidate_communications', (SELECT count(*) FROM public.candidate_communications),
    'finance_orders', (SELECT count(*) FROM public.finance_orders),
    'finance_payments', (SELECT count(*) FROM public.finance_payments),
    'airtable_sync_outbox', (SELECT count(*) FROM public.airtable_sync_outbox)
  ) AS counts
)
SELECT jsonb_pretty(jsonb_build_object(
  'report', 'kingsmen_read_only_launch_inventory',
  'captured_at', clock_timestamp(),
  'database', current_database(),
  'current_role', current_user,
  'scope', 'public schema, selected security metadata, and launch-critical row counts; read-only',
  'public_base_tables', (SELECT total FROM public_tables),
  'rls_enabled_tables_without_policies', (SELECT total FROM rls_without_policies),
  'direct_browser_grants_on_finance_cao_tables', jsonb_build_object(
    'privilege_rows', (SELECT privilege_rows FROM browser_grants),
    'affected_tables', (SELECT affected_tables FROM browser_grants),
    'browser_roles', (SELECT browser_roles FROM browser_grants)
  ),
  'security_definer_functions', jsonb_build_object(
    'public_schema_total', (SELECT total FROM security_definer_functions),
    'executable_by_authenticated', (SELECT executable_by_authenticated FROM security_definer_functions)
  ),
  'candidate_core_policy_summary', jsonb_build_object(
    'policies', (SELECT total FROM core_policies),
    'policies_applying_to_public_role', (SELECT policies_applying_to_public_role FROM core_policies),
    'write_capable_policies', (SELECT write_capable_policies FROM core_policies)
  ),
  'candidate_core_policies', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'table', tablename, 'policy', policyname, 'command', cmd,
      'roles', roles, 'using', qual, 'check', with_check
    ) ORDER BY tablename, policyname), '[]'::jsonb)
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'candidates', 'candidate_profiles', 'candidate_auth_identity_links',
        'applications', 'candidate_private_documents', 'cao_choice_items',
        'candidate_communications'
      )
  ),
  'authenticated_executable_security_definer_functions', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'function', p.proname,
      'arguments', pg_get_function_identity_arguments(p.oid),
      'search_path', p.proconfig
    ) ORDER BY p.proname), '[]'::jsonb)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ),
  'row_counts', (SELECT counts FROM metrics),
  'interpretation_rules', jsonb_build_array(
    'A nonzero route_programmes count is not proof of verified-open opportunities.',
    'A candidate row is not proof of a verified Auth identity link.',
    'A policy or function inventory is diagnostic evidence, not proof of isolation.',
    'A successful inventory query is not an end-to-end test or deployment proof.',
    'Do not run migrations or grant changes from this report.'
  )
)) AS launch_inventory;
