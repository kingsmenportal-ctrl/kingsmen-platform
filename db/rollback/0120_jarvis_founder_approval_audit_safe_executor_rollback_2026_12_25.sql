-- Reverses 0120_jarvis_founder_approval_audit_safe_executor_2026_12_25.sql.
-- Prepared rollback only. It refuses to delete approval/audit evidence.
-- Do not run on a live database until a reviewed maintenance window is authorized.

begin;

do $rollback_guard$
begin
  if to_regclass('public.command_audit') is not null
     and exists (select 1 from public.command_audit) then
    raise exception 'Rollback blocked: command_audit contains approval evidence.';
  end if;

  if exists (
    select 1
      from public.command_log
     where status in ('APPROVED', 'DENIED')
        or approved_by is not null
        or approved_at is not null
        or executed_at is not null
        or execution_result is not null
  ) then
    raise exception 'Rollback blocked: command_log contains approval/execution metadata.';
  end if;
end
$rollback_guard$;

drop table if exists public.command_audit;

alter table public.command_log
  drop constraint if exists command_log_status_check;

alter table public.command_log
  add constraint command_log_status_check check (
    status in ('ACCEPTED', 'REJECTED', 'COMPLETED', 'FAILED', 'APPROVAL_REQUIRED')
  );

alter table public.command_log
  drop column if exists approved_by,
  drop column if exists approved_at,
  drop column if exists executed_at,
  drop column if exists execution_result;

commit;
