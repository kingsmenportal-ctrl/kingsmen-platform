-- Safe rollback for 0122.
-- Restores the original PUBLIC role labels for the ten mutation policies only.
-- Direct table grants to PUBLIC/anon are intentionally NOT restored: restoring them
-- would re-open the anonymous mutation boundary this migration closes.

begin;

alter policy candidate_application_preparation_items_delete_own
  on public.candidate_application_preparation_items to public;
alter policy candidate_application_preparation_items_insert_own
  on public.candidate_application_preparation_items to public;
alter policy candidate_application_preparation_items_update_own
  on public.candidate_application_preparation_items to public;

alter policy candidate_application_tracker_delete_own
  on public.candidate_application_tracker to public;
alter policy candidate_application_tracker_insert_own
  on public.candidate_application_tracker to public;
alter policy candidate_application_tracker_update_own
  on public.candidate_application_tracker to public;

alter policy candidate_workspace_readiness_insert_own
  on public.candidate_workspace_readiness to public;
alter policy candidate_workspace_readiness_update_own
  on public.candidate_workspace_readiness to public;

alter policy candidate_workspace_saved_opportunities_delete_own
  on public.candidate_workspace_saved_opportunities to public;
alter policy candidate_workspace_saved_opportunities_insert_own
  on public.candidate_workspace_saved_opportunities to public;

commit;
