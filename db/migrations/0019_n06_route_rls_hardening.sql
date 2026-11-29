-- 0019 - N06 Route Universe RLS/privilege hardening
-- Repairs databases where 0004 was already applied with unscoped permissive policies.
-- Do not apply to production until the verified-backup restore and change-control gates pass.
BEGIN;

DO $$
DECLARE
  required_table text;
BEGIN
  FOREACH required_table IN ARRAY ARRAY[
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
    IF to_regclass('public.' || required_table) IS NULL THEN
      RAISE EXCEPTION 'N06 RLS hardening blocked: missing required table public.%', required_table;
    END IF;
  END LOOP;
END $$;

ALTER TABLE route_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_deadlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_dna ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_workbench_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_readiness_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE cao_choice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE nsfas_support_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE map_manual_packages ENABLE ROW LEVEL SECURITY;

-- No browser-facing role receives direct table privileges. Candidate-specific
-- reads are served only by a verified backend adapter with candidate linkage.
REVOKE ALL ON TABLE
  route_categories,
  route_providers,
  route_programmes,
  route_requirements,
  route_deadlines,
  route_fees,
  portal_dna,
  portal_health_checks,
  application_workbench_items,
  route_readiness_snapshots,
  cao_choice_items,
  nsfas_support_cases,
  map_manual_packages
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  route_categories,
  route_providers,
  route_programmes,
  route_requirements,
  route_deadlines,
  route_fees,
  portal_dna,
  portal_health_checks,
  application_workbench_items,
  route_readiness_snapshots,
  cao_choice_items,
  nsfas_support_cases,
  map_manual_packages
TO service_role;

DROP POLICY IF EXISTS service_role_all_route_categories ON route_categories;
DROP POLICY IF EXISTS service_role_all_route_providers ON route_providers;
DROP POLICY IF EXISTS service_role_all_route_programmes ON route_programmes;
DROP POLICY IF EXISTS service_role_all_route_requirements ON route_requirements;
DROP POLICY IF EXISTS service_role_all_route_deadlines ON route_deadlines;
DROP POLICY IF EXISTS service_role_all_route_fees ON route_fees;
DROP POLICY IF EXISTS service_role_all_portal_dna ON portal_dna;
DROP POLICY IF EXISTS service_role_all_portal_health_checks ON portal_health_checks;
DROP POLICY IF EXISTS service_role_all_application_workbench_items ON application_workbench_items;
DROP POLICY IF EXISTS service_role_all_route_readiness_snapshots ON route_readiness_snapshots;
DROP POLICY IF EXISTS service_role_all_cao_choice_items ON cao_choice_items;
DROP POLICY IF EXISTS service_role_all_nsfas_support_cases ON nsfas_support_cases;
DROP POLICY IF EXISTS service_role_all_map_manual_packages ON map_manual_packages;
DROP POLICY IF EXISTS service_role_backend_all_route_categories ON route_categories;
DROP POLICY IF EXISTS service_role_backend_all_route_providers ON route_providers;
DROP POLICY IF EXISTS service_role_backend_all_route_programmes ON route_programmes;
DROP POLICY IF EXISTS service_role_backend_all_route_requirements ON route_requirements;
DROP POLICY IF EXISTS service_role_backend_all_route_deadlines ON route_deadlines;
DROP POLICY IF EXISTS service_role_backend_all_route_fees ON route_fees;
DROP POLICY IF EXISTS service_role_backend_all_portal_dna ON portal_dna;
DROP POLICY IF EXISTS service_role_backend_all_portal_health_checks ON portal_health_checks;
DROP POLICY IF EXISTS service_role_backend_all_application_workbench_items ON application_workbench_items;
DROP POLICY IF EXISTS service_role_backend_all_route_readiness_snapshots ON route_readiness_snapshots;
DROP POLICY IF EXISTS service_role_backend_all_cao_choice_items ON cao_choice_items;
DROP POLICY IF EXISTS service_role_backend_all_nsfas_support_cases ON nsfas_support_cases;
DROP POLICY IF EXISTS service_role_backend_all_map_manual_packages ON map_manual_packages;

CREATE POLICY service_role_backend_all_route_categories ON route_categories
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_providers ON route_providers
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_programmes ON route_programmes
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_requirements ON route_requirements
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_deadlines ON route_deadlines
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_fees ON route_fees
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_portal_dna ON portal_dna
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_portal_health_checks ON portal_health_checks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_application_workbench_items ON application_workbench_items
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_route_readiness_snapshots ON route_readiness_snapshots
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_cao_choice_items ON cao_choice_items
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_nsfas_support_cases ON nsfas_support_cases
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY service_role_backend_all_map_manual_packages ON map_manual_packages
  FOR ALL TO service_role USING (true) WITH CHECK (true);

COMMENT ON TABLE route_categories IS 'N06 route metadata. Backend-only access; candidate reads require a verified scoped read-model adapter.';
COMMENT ON TABLE route_providers IS 'N06 route metadata. Backend-only access; candidate reads require a verified scoped read-model adapter.';
COMMENT ON TABLE route_programmes IS 'N06 route metadata. Backend-only access; candidate reads require a verified scoped read-model adapter.';
COMMENT ON TABLE application_workbench_items IS 'N06 candidate-scoped workbench records; browser direct access is prohibited.';
COMMENT ON TABLE route_readiness_snapshots IS 'N06 candidate-scoped readiness records; browser direct access is prohibited.';
COMMENT ON TABLE cao_choice_items IS 'N06 CAO child-choice records; browser direct access is prohibited.';
COMMENT ON TABLE nsfas_support_cases IS 'N06 candidate support records; browser direct access is prohibited.';
COMMENT ON TABLE map_manual_packages IS 'N06 manual application packages; browser direct access is prohibited.';

COMMIT;
