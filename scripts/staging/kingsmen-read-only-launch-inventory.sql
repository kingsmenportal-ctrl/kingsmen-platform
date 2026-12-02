-- Kingsmen read-only launch inventory.
-- Run against the intended Supabase project using a read-only/auditor session.
-- This script contains SELECT statements only. It does not create objects, mutate rows,
-- change grants, or apply migrations. Record the project ref and capture time with the output.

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
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND c.relrowsecurity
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
  'scope', 'public schema and launch-critical row counts; read-only',
  'public_base_tables', (SELECT total FROM public_tables),
  'rls_enabled_tables_without_policies', (SELECT total FROM rls_without_policies),
  'direct_browser_grants_on_finance_cao_tables', jsonb_build_object(
    'privilege_rows', (SELECT privilege_rows FROM browser_grants),
    'affected_tables', (SELECT affected_tables FROM browser_grants),
    'browser_roles', (SELECT browser_roles FROM browser_grants)
  ),
  'row_counts', (SELECT counts FROM metrics),
  'interpretation_rules', jsonb_build_array(
    'A nonzero route_programmes count is not proof of verified-open opportunities.',
    'A candidate row is not proof of a verified Auth identity link.',
    'A successful inventory query is not an end-to-end test or deployment proof.',
    'Do not run migrations or grant changes from this report.'
  )
)) AS launch_inventory;
