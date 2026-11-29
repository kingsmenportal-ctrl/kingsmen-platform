DO $$
DECLARE
  t text;
  table_oid regclass;
  policy_count integer;
  has_rls boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'route_categories',
    'route_providers',
    'route_programmes',
    'route_requirements',
    'route_deadlines',
    'route_fees',
    'portal_dna',
    'portal_health_checks',
    'application_workbench_items',
    'route_readiness_snapshots',
    'cao_choice_items',
    'nsfas_support_cases',
    'map_manual_packages'
  ]
  LOOP
    table_oid := to_regclass(format('public.%I', t));
    IF table_oid IS NULL THEN
      RAISE EXCEPTION 'Expected N06 table % to exist', t;
    END IF;

    SELECT relrowsecurity INTO has_rls FROM pg_class WHERE oid = table_oid;
    IF has_rls IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'RLS is not enabled for N06 table %', t;
    END IF;

    IF has_table_privilege('anon', table_oid, 'SELECT')
       OR has_table_privilege('anon', table_oid, 'INSERT')
       OR has_table_privilege('anon', table_oid, 'UPDATE')
       OR has_table_privilege('anon', table_oid, 'DELETE') THEN
      RAISE EXCEPTION 'anon retains direct privileges on N06 table %', t;
    END IF;

    IF has_table_privilege('authenticated', table_oid, 'SELECT')
       OR has_table_privilege('authenticated', table_oid, 'INSERT')
       OR has_table_privilege('authenticated', table_oid, 'UPDATE')
       OR has_table_privilege('authenticated', table_oid, 'DELETE') THEN
      RAISE EXCEPTION 'authenticated retains direct privileges on N06 table %', t;
    END IF;

    IF NOT has_table_privilege('service_role', table_oid, 'SELECT')
       OR NOT has_table_privilege('service_role', table_oid, 'INSERT')
       OR NOT has_table_privilege('service_role', table_oid, 'UPDATE')
       OR NOT has_table_privilege('service_role', table_oid, 'DELETE') THEN
      RAISE EXCEPTION 'service_role lacks required backend privileges on N06 table %', t;
    END IF;

    SELECT count(*) INTO policy_count
    FROM pg_policy p
    WHERE p.polrelid = table_oid
      AND (
        0 = ANY(p.polroles)
        OR (SELECT oid FROM pg_roles WHERE rolname = 'anon') = ANY(p.polroles)
        OR (SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles)
      );
    IF policy_count <> 0 THEN
      RAISE EXCEPTION 'N06 table % contains a policy exposed to PUBLIC/anon/authenticated', t;
    END IF;

    SELECT count(*) INTO policy_count
    FROM pg_policy p
    WHERE p.polrelid = table_oid
      AND p.polname = 'service_role_backend_all_' || t
      AND (SELECT oid FROM pg_roles WHERE rolname = 'service_role') = ANY(p.polroles);
    IF policy_count <> 1 THEN
      RAISE EXCEPTION 'N06 table % lacks exactly one backend-only policy', t;
    END IF;
  END LOOP;
END $$;

SELECT 'N06 Route Universe privilege/RLS regression passed on disposable PostgreSQL fixture.' AS result;
