-- Prepared least-privilege and SECURITY DEFINER hardening.
-- REVIEW ONLY: do not apply until the security audit and API call paths are reviewed.
-- The snapshot records client-role ACLs and prior function search paths so the rollback
-- can restore the exact pre-change direct grants. The snapshot table is private and ungranted.

begin;

create table if not exists private.kingsmen_security_hardening_snapshot_0121 (
  snapshot_key text not null,
  object_kind text not null,
  object_identity text not null,
  grantee text not null default '',
  privilege_type text not null default '',
  is_grantable boolean not null default false,
  search_path_value text,
  primary key (snapshot_key, object_kind, object_identity, grantee, privilege_type)
);

alter table private.kingsmen_security_hardening_snapshot_0121 enable row level security;
revoke all privileges on table private.kingsmen_security_hardening_snapshot_0121 from public, anon, authenticated, service_role;

-- Save every target table even when its ACL only has owner privileges.
insert into private.kingsmen_security_hardening_snapshot_0121
  (snapshot_key, object_kind, object_identity)
select '0121', 'TABLE_OBJECT', format('%I.%I', n.nspname, c.relname)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p')
  and c.relname = any(array[
    'candidates','candidate_profiles','applications','candidate_auth_identity_links',
    'candidate_applications','candidate_master_application_targets','candidate_opportunity_matches',
    'candidate_application_events','candidate_application_submission_jobs','candidate_application_evidence',
    'candidate_outcomes','command_log','approval_requests','workflow_runs','idempotency_keys',
    'evidence_ledger','audit_events','candidate_messages','candidate_identity_review_audit',
    'candidate_identity_review_requests','candidate_private_document_reviews',
    'candidate_private_documents','candidate_private_document_events','cao_choice_items',
    'finance_orders','finance_invoices','finance_payments','finance_ledger_entries',
    'payfast_payment_intents','payfast_itn_receipts','payment_evidence_ledger'
  ])
on conflict do nothing;

-- Preserve the exact existing ACL entries for PUBLIC, anon and authenticated.
insert into private.kingsmen_security_hardening_snapshot_0121
  (snapshot_key, object_kind, object_identity, grantee, privilege_type, is_grantable)
select '0121', 'TABLE_GRANT', format('%I.%I', n.nspname, c.relname),
       case when acl.grantee = 0 then 'PUBLIC' else grantee_role.rolname end,
       acl.privilege_type, acl.is_grantable
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) as acl
left join pg_roles grantee_role on grantee_role.oid = acl.grantee
where n.nspname = 'public' and c.relkind in ('r','p')
  and c.relname = any(array[
    'candidates','candidate_profiles','applications','candidate_auth_identity_links',
    'candidate_applications','candidate_master_application_targets','candidate_opportunity_matches',
    'candidate_application_events','candidate_application_submission_jobs','candidate_application_evidence',
    'candidate_outcomes','command_log','approval_requests','workflow_runs','idempotency_keys',
    'evidence_ledger','audit_events','candidate_messages','candidate_identity_review_audit',
    'candidate_identity_review_requests','candidate_private_document_reviews',
    'candidate_private_documents','candidate_private_document_events','cao_choice_items',
    'finance_orders','finance_invoices','finance_payments','finance_ledger_entries',
    'payfast_payment_intents','payfast_itn_receipts','payment_evidence_ledger'
  ])
  and (acl.grantee = 0 or grantee_role.rolname in ('anon','authenticated'))
on conflict do nothing;

-- Save exact identity arguments, current search_path value and ACLs for reviewed functions.
insert into private.kingsmen_security_hardening_snapshot_0121
  (snapshot_key, object_kind, object_identity, search_path_value)
select '0121', 'FUNCTION_PATH', p.oid::regprocedure::text,
       coalesce((
         select case
           when setting = 'search_path=""' then '__EMPTY__'
           else substring(setting from length('search_path=') + 1)
         end
         from unnest(coalesce(p.proconfig, array[]::text[])) as setting
         where setting like 'search_path=%'
         limit 1
       ), '__RESET__')
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname = 'kingsmen_security' and p.proname in (
         'current_authenticated_candidate_id','current_candidate_id'
       ) and pg_get_function_identity_arguments(p.oid) = '')
   or (n.nspname = 'private' and p.proname = 'current_verified_candidate_id'
       and pg_get_function_identity_arguments(p.oid) = '')
   or (n.nspname = 'public' and (
        (p.proname = 'get_candidate_cao_choices' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid')
     or (p.proname = 'list_candidate_cao_parents' and pg_get_function_identity_arguments(p.oid) = '')
     or (p.proname = 'prepare_candidate_application_from_master_target' and pg_get_function_identity_arguments(p.oid) = 'p_target_key text')
     or (p.proname = 'prepare_candidate_manual_portal_submission' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid')
     or (p.proname = 'record_candidate_application_outcome' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid, p_evidence_ref text, p_outcome_type text, p_provider_reference text, p_summary text, p_next_step text')
     or (p.proname = 'save_candidate_cao_choices' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid, p_choices jsonb')
   ))
on conflict do nothing;

insert into private.kingsmen_security_hardening_snapshot_0121
  (snapshot_key, object_kind, object_identity, grantee, privilege_type, is_grantable)
select '0121', 'FUNCTION_GRANT', p.oid::regprocedure::text,
       case when acl.grantee = 0 then 'PUBLIC' else grantee_role.rolname end,
       acl.privilege_type, acl.is_grantable
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
left join pg_roles grantee_role on grantee_role.oid = acl.grantee
where (n.nspname = 'kingsmen_security' and p.proname in (
         'current_authenticated_candidate_id','current_candidate_id'
       ) and pg_get_function_identity_arguments(p.oid) = '')
   or (n.nspname = 'private' and p.proname = 'current_verified_candidate_id'
       and pg_get_function_identity_arguments(p.oid) = '')
   or (n.nspname = 'public' and (
        (p.proname = 'get_candidate_cao_choices' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid')
     or (p.proname = 'list_candidate_cao_parents' and pg_get_function_identity_arguments(p.oid) = '')
     or (p.proname = 'prepare_candidate_application_from_master_target' and pg_get_function_identity_arguments(p.oid) = 'p_target_key text')
     or (p.proname = 'prepare_candidate_manual_portal_submission' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid')
     or (p.proname = 'record_candidate_application_outcome' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid, p_evidence_ref text, p_outcome_type text, p_provider_reference text, p_summary text, p_next_step text')
     or (p.proname = 'save_candidate_cao_choices' and pg_get_function_identity_arguments(p.oid) = 'p_application_id uuid, p_choices jsonb')
   ))
  and (acl.grantee = 0 or grantee_role.rolname in ('anon','authenticated','service_role'))
on conflict do nothing;

-- Candidate-facing tables: only explicitly required SELECT/UPDATE paths remain.
revoke all privileges on table public.candidates, public.candidate_profiles, public.applications,
  public.candidate_master_application_targets, public.approval_requests, public.audit_events,
  public.command_log, public.evidence_ledger, public.workflow_runs,
  public.candidate_private_documents, public.candidate_private_document_events
from public, anon, authenticated;
grant select on table public.candidates, public.applications, public.approval_requests,
  public.audit_events, public.command_log, public.evidence_ledger, public.workflow_runs,
  public.candidate_private_documents, public.candidate_private_document_events
to authenticated;
grant select, update on table public.candidate_profiles to authenticated;
grant select, insert, update on table public.candidate_master_application_targets to authenticated;

-- These objects intentionally expose no direct candidate/anon table access.
revoke all privileges on table
  public.candidate_auth_identity_links,
  public.candidate_applications,
  public.candidate_opportunity_matches,
  public.candidate_application_events,
  public.candidate_application_submission_jobs,
  public.candidate_application_evidence,
  public.candidate_outcomes,
  public.idempotency_keys,
  public.candidate_messages,
  public.candidate_identity_review_audit,
  public.candidate_identity_review_requests,
  public.candidate_private_document_reviews,
  public.cao_choice_items,
  public.finance_orders,
  public.finance_invoices,
  public.finance_payments,
  public.finance_ledger_entries,
  public.payfast_payment_intents,
  public.payfast_itn_receipts,
  public.payment_evidence_ledger
from public, anon, authenticated;

-- Keep all helper/RPC functions executable only by authenticated callers and backend service.
-- Their internal checks remain mandatory; this only removes implicit PUBLIC/anon access.
revoke all privileges on function kingsmen_security.current_authenticated_candidate_id() from public, anon, authenticated, service_role;
grant execute on function kingsmen_security.current_authenticated_candidate_id() to authenticated, service_role;
alter function kingsmen_security.current_authenticated_candidate_id() set search_path = '';

revoke all privileges on function kingsmen_security.current_candidate_id() from public, anon, authenticated, service_role;
grant execute on function kingsmen_security.current_candidate_id() to authenticated, service_role;
alter function kingsmen_security.current_candidate_id() set search_path = '';

revoke all privileges on function private.current_verified_candidate_id() from public, anon, authenticated, service_role;
grant execute on function private.current_verified_candidate_id() to authenticated, service_role;
alter function private.current_verified_candidate_id() set search_path = '';

revoke all privileges on function public.get_candidate_cao_choices(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_candidate_cao_choices(uuid) to authenticated, service_role;
alter function public.get_candidate_cao_choices(uuid) set search_path = '';

revoke all privileges on function public.list_candidate_cao_parents() from public, anon, authenticated, service_role;
grant execute on function public.list_candidate_cao_parents() to authenticated, service_role;
alter function public.list_candidate_cao_parents() set search_path = '';

revoke all privileges on function public.prepare_candidate_application_from_master_target(text) from public, anon, authenticated, service_role;
grant execute on function public.prepare_candidate_application_from_master_target(text) to authenticated, service_role;
alter function public.prepare_candidate_application_from_master_target(text) set search_path = '';

revoke all privileges on function public.prepare_candidate_manual_portal_submission(uuid) from public, anon, authenticated, service_role;
grant execute on function public.prepare_candidate_manual_portal_submission(uuid) to authenticated, service_role;
alter function public.prepare_candidate_manual_portal_submission(uuid) set search_path = '';

revoke all privileges on function public.record_candidate_application_outcome(uuid, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_candidate_application_outcome(uuid, text, text, text, text, text) to authenticated, service_role;
alter function public.record_candidate_application_outcome(uuid, text, text, text, text, text) set search_path = '';

revoke all privileges on function public.save_candidate_cao_choices(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_candidate_cao_choices(uuid, jsonb) to authenticated, service_role;
alter function public.save_candidate_cao_choices(uuid, jsonb) set search_path = '';

commit;

-- Do not mark this migration successful without the catalog contract tests and live A/B/Vault suites.
