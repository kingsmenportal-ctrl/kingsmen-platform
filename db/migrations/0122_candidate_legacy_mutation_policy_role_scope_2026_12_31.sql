-- Candidate-only mutation policy scope for legacy candidate workspace tables.
-- Removes direct PUBLIC/anon table privileges and narrows mutating RLS policies to authenticated.
-- No candidate data is inserted, updated, or deleted by this migration.

begin;

do $preflight$
declare
  item record;
begin
  for item in
    select * from (values
      ('candidate_application_preparation_items', 'candidate_application_preparation_items_delete_own'),
      ('candidate_application_preparation_items', 'candidate_application_preparation_items_insert_own'),
      ('candidate_application_preparation_items', 'candidate_application_preparation_items_update_own'),
      ('candidate_application_tracker', 'candidate_application_tracker_delete_own'),
      ('candidate_application_tracker', 'candidate_application_tracker_insert_own'),
      ('candidate_application_tracker', 'candidate_application_tracker_update_own'),
      ('candidate_workspace_readiness', 'candidate_workspace_readiness_insert_own'),
      ('candidate_workspace_readiness', 'candidate_workspace_readiness_update_own'),
      ('candidate_workspace_saved_opportunities', 'candidate_workspace_saved_opportunities_delete_own'),
      ('candidate_workspace_saved_opportunities', 'candidate_workspace_saved_opportunities_insert_own')
    ) as expected(table_name, policy_name)
  loop
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = item.table_name
        and c.relrowsecurity = true
    ) then
      raise exception 'CANDIDATE_LEGACY_TABLE_RLS_REQUIRED: %', item.table_name;
    end if;

    if not exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = item.table_name
        and p.policyname = item.policy_name
        and p.roles @> array['public']::name[]
    ) then
      raise exception 'CANDIDATE_LEGACY_PUBLIC_POLICY_NOT_FOUND: %.%', item.table_name, item.policy_name;
    end if;
  end loop;
end
$preflight$;

alter policy candidate_application_preparation_items_delete_own
  on public.candidate_application_preparation_items to authenticated;
alter policy candidate_application_preparation_items_insert_own
  on public.candidate_application_preparation_items to authenticated;
alter policy candidate_application_preparation_items_update_own
  on public.candidate_application_preparation_items to authenticated;

alter policy candidate_application_tracker_delete_own
  on public.candidate_application_tracker to authenticated;
alter policy candidate_application_tracker_insert_own
  on public.candidate_application_tracker to authenticated;
alter policy candidate_application_tracker_update_own
  on public.candidate_application_tracker to authenticated;

alter policy candidate_workspace_readiness_insert_own
  on public.candidate_workspace_readiness to authenticated;
alter policy candidate_workspace_readiness_update_own
  on public.candidate_workspace_readiness to authenticated;

alter policy candidate_workspace_saved_opportunities_delete_own
  on public.candidate_workspace_saved_opportunities to authenticated;
alter policy candidate_workspace_saved_opportunities_insert_own
  on public.candidate_workspace_saved_opportunities to authenticated;

-- Remove inherited and explicit anonymous grants while preserving the existing
-- authenticated and service_role grants. Authenticated access remains constrained by RLS.
revoke all privileges on table
  public.candidate_application_preparation_items,
  public.candidate_application_tracker,
  public.candidate_workspace_readiness,
  public.candidate_workspace_saved_opportunities
from public, anon;

commit;

-- Required live postconditions:
-- 1. anon has no SELECT/INSERT/UPDATE/DELETE privileges on these four tables.
-- 2. Authenticated users retain only their existing grants and must satisfy candidate-own RLS.
-- 3. The four SELECT-own policies remain authenticated-only.
-- 4. No candidate data changes as part of this migration.
