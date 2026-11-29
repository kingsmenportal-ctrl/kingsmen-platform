-- Disposable pre-hardening state to prove the 0019 migration closes the old broad policy.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;

CREATE TABLE public.route_categories (id integer PRIMARY KEY);
ALTER TABLE public.route_categories ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_categories TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_categories ON public.route_categories FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_providers (id integer PRIMARY KEY);
ALTER TABLE public.route_providers ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_providers TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_providers ON public.route_providers FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_programmes (id integer PRIMARY KEY);
ALTER TABLE public.route_programmes ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_programmes TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_programmes ON public.route_programmes FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_requirements (id integer PRIMARY KEY);
ALTER TABLE public.route_requirements ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_requirements TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_requirements ON public.route_requirements FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_deadlines (id integer PRIMARY KEY);
ALTER TABLE public.route_deadlines ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_deadlines TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_deadlines ON public.route_deadlines FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_fees (id integer PRIMARY KEY);
ALTER TABLE public.route_fees ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_fees TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_fees ON public.route_fees FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.portal_dna (id integer PRIMARY KEY);
ALTER TABLE public.portal_dna ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.portal_dna TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_portal_dna ON public.portal_dna FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.portal_health_checks (id integer PRIMARY KEY);
ALTER TABLE public.portal_health_checks ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.portal_health_checks TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_portal_health_checks ON public.portal_health_checks FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.application_workbench_items (id integer PRIMARY KEY);
ALTER TABLE public.application_workbench_items ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.application_workbench_items TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_application_workbench_items ON public.application_workbench_items FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.route_readiness_snapshots (id integer PRIMARY KEY);
ALTER TABLE public.route_readiness_snapshots ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.route_readiness_snapshots TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_route_readiness_snapshots ON public.route_readiness_snapshots FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.cao_choice_items (id integer PRIMARY KEY);
ALTER TABLE public.cao_choice_items ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.cao_choice_items TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_cao_choice_items ON public.cao_choice_items FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.nsfas_support_cases (id integer PRIMARY KEY);
ALTER TABLE public.nsfas_support_cases ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.nsfas_support_cases TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_nsfas_support_cases ON public.nsfas_support_cases FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.map_manual_packages (id integer PRIMARY KEY);
ALTER TABLE public.map_manual_packages ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.map_manual_packages TO PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_role_all_map_manual_packages ON public.map_manual_packages FOR ALL USING (true) WITH CHECK (true);
