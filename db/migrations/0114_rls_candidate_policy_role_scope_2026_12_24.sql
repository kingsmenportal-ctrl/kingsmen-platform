-- Scope candidate-owned RLS policies to authenticated sessions and backend-only
-- policies to service_role. The predicate functions remain the ownership boundary;
-- this change additionally removes unnecessary PUBLIC policy eligibility.
-- Explicit public read policies for verified public listings/routes are intentionally untouched.

alter policy candidate_application_preparation_events_read_own
  on public.candidate_application_preparation_events to authenticated;
alter policy candidate_application_preparation_items_read_own
  on public.candidate_application_preparation_items to authenticated;
alter policy candidate_application_tracker_read_own
  on public.candidate_application_tracker to authenticated;
alter policy candidate_application_tracker_events_read_own
  on public.candidate_application_tracker_events to authenticated;

alter policy candidate_auth_identity_links_backend_all
  on public.candidate_auth_identity_links to service_role;
alter policy candidate_credentials_founder_operator_read
  on public.candidate_credentials to authenticated;
alter policy candidate_credentials_service_role_backend_all
  on public.candidate_credentials to service_role;

alter policy candidate_private_document_events_read_own
  on public.candidate_private_document_events to authenticated;
alter policy candidate_private_documents_read_own
  on public.candidate_private_documents to authenticated;

alter policy candidate_sessions_candidate_read_own
  on public.candidate_sessions to authenticated;
alter policy candidate_sessions_founder_operator_read
  on public.candidate_sessions to authenticated;
alter policy candidate_sessions_service_role_backend_all
  on public.candidate_sessions to service_role;

alter policy candidate_workspace_readiness_read_own
  on public.candidate_workspace_readiness to authenticated;
alter policy candidate_workspace_saved_opportunities_read_own
  on public.candidate_workspace_saved_opportunities to authenticated;

do $$
declare
  expected record;
begin
  for expected in
    select * from (values
      ('candidate_application_preparation_events','candidate_application_preparation_events_read_own','authenticated'),
      ('candidate_application_preparation_items','candidate_application_preparation_items_read_own','authenticated'),
      ('candidate_application_tracker','candidate_application_tracker_read_own','authenticated'),
      ('candidate_application_tracker_events','candidate_application_tracker_events_read_own','authenticated'),
      ('candidate_auth_identity_links','candidate_auth_identity_links_backend_all','service_role'),
      ('candidate_credentials','candidate_credentials_founder_operator_read','authenticated'),
      ('candidate_credentials','candidate_credentials_service_role_backend_all','service_role'),
      ('candidate_private_document_events','candidate_private_document_events_read_own','authenticated'),
      ('candidate_private_documents','candidate_private_documents_read_own','authenticated'),
      ('candidate_sessions','candidate_sessions_candidate_read_own','authenticated'),
      ('candidate_sessions','candidate_sessions_founder_operator_read','authenticated'),
      ('candidate_sessions','candidate_sessions_service_role_backend_all','service_role'),
      ('candidate_workspace_readiness','candidate_workspace_readiness_read_own','authenticated'),
      ('candidate_workspace_saved_opportunities','candidate_workspace_saved_opportunities_read_own','authenticated')
    ) as policies(tablename, policyname, role_name)
  loop
    if not exists (
      select 1 from pg_policies p
      where p.schemaname='public'
        and p.tablename=expected.tablename
        and p.policyname=expected.policyname
        and p.roles = array[expected.role_name]::name[]
    ) then
      raise exception 'RLS policy role scope postcondition failed for %.% expected TO %',
        expected.tablename, expected.policyname, expected.role_name;
    end if;
  end loop;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='route_programmes'
      and policyname='route_programmes_public_verified_read'
      and roles @> array['anon','authenticated']::name[]
  ) then
    raise exception 'Intentional public verified-route read policy was unexpectedly changed';
  end if;

  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and not c.relrowsecurity
  ) then
    raise exception 'RLS policy role scope postcondition failed: public table has RLS disabled';
  end if;
end $$;
