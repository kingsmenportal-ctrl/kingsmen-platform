-- Prepared exact rollback for 0121. REVIEW ONLY; do not execute on production.
-- Restores each client-facing ACL and each SECURITY DEFINER search_path captured
-- before 0121. Requires migration 0121's private snapshot table to exist.

begin;

do $rollback_0121$
declare
  item record;
  grant_item record;
  target_role text;
  grant_suffix text;
begin
  if to_regclass('private.kingsmen_security_hardening_snapshot_0121') is null then
    raise exception 'Rollback blocked: 0121 ACL/search_path snapshot is missing.';
  end if;
  if not exists (
    select 1 from private.kingsmen_security_hardening_snapshot_0121
    where snapshot_key = '0121' and object_kind = 'TABLE_OBJECT'
  ) or not exists (
    select 1 from private.kingsmen_security_hardening_snapshot_0121
    where snapshot_key = '0121' and object_kind = 'FUNCTION_PATH'
  ) then
    raise exception 'Rollback blocked: 0121 snapshot is incomplete.';
  end if;

  for item in
    select object_identity
    from private.kingsmen_security_hardening_snapshot_0121
    where snapshot_key = '0121' and object_kind = 'TABLE_OBJECT'
  loop
    execute format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated', item.object_identity);
  end loop;

  for grant_item in
    select object_identity, grantee, privilege_type, is_grantable
    from private.kingsmen_security_hardening_snapshot_0121
    where snapshot_key = '0121' and object_kind = 'TABLE_GRANT'
    order by object_identity, grantee, privilege_type
  loop
    target_role := case when grant_item.grantee = 'PUBLIC' then 'PUBLIC' else quote_ident(grant_item.grantee) end;
    grant_suffix := case when grant_item.is_grantable then ' WITH GRANT OPTION' else '' end;
    execute format('GRANT %s ON TABLE %s TO %s%s',
      grant_item.privilege_type, grant_item.object_identity, target_role, grant_suffix);
  end loop;

  for item in
    select object_identity, search_path_value
    from private.kingsmen_security_hardening_snapshot_0121
    where snapshot_key = '0121' and object_kind = 'FUNCTION_PATH'
  loop
    execute format('REVOKE ALL PRIVILEGES ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', item.object_identity);
    for grant_item in
      select grantee, privilege_type, is_grantable
      from private.kingsmen_security_hardening_snapshot_0121
      where snapshot_key = '0121'
        and object_kind = 'FUNCTION_GRANT'
        and object_identity = item.object_identity
      order by grantee, privilege_type
    loop
      target_role := case when grant_item.grantee = 'PUBLIC' then 'PUBLIC' else quote_ident(grant_item.grantee) end;
      grant_suffix := case when grant_item.is_grantable then ' WITH GRANT OPTION' else '' end;
      execute format('GRANT %s ON FUNCTION %s TO %s%s',
        grant_item.privilege_type, item.object_identity, target_role, grant_suffix);
    end loop;

    if item.search_path_value = '__RESET__' then
      execute format('ALTER FUNCTION %s RESET search_path', item.object_identity);
    elsif item.search_path_value = '__EMPTY__' then
      execute format('ALTER FUNCTION %s SET search_path = %L', item.object_identity, '');
    else
      execute format('ALTER FUNCTION %s SET search_path TO %L',
        item.object_identity, item.search_path_value);
    end if;
  end loop;
end
$rollback_0121$;

drop table private.kingsmen_security_hardening_snapshot_0121;

commit;
