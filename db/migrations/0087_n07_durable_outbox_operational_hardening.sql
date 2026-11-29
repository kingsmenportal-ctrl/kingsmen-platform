-- N07 operational hardening over the canonical 0005 airtable_sync_outbox.
-- PostgreSQL remains authoritative; Airtable is an outbound, asynchronous mirror.
-- Apply only through approved migration control after verified isolated restore.
begin;

alter table public.airtable_sync_outbox
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists max_attempts integer not null default 5,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists error_code text,
  add column if not exists source_version text,
  add column if not exists source_version_order bigint,
  add column if not exists airtable_record_id text,
  add column if not exists event_type text not null default 'airtable.mirror.upserted',
  add column if not exists schema_version integer not null default 1,
  add column if not exists correlation_id text;

alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_attempts_nonnegative_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_attempts_nonnegative_chk check (attempts >= 0);
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_max_attempts_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_max_attempts_chk check (max_attempts between 1 and 10);
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_status_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_status_chk check (
    status in ('PENDING', 'LOCKED', 'COMPLETED', 'FAILED', 'DEAD_LETTER', 'SUPERSEDED')
  );
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_payload_object_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_payload_object_chk check (jsonb_typeof(payload) = 'object');
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_schema_version_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_schema_version_chk check (schema_version between 1 and 100);
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_event_type_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_event_type_chk check (
    event_type in ('airtable.mirror.created', 'airtable.mirror.updated', 'airtable.mirror.archived', 'airtable.mirror.upserted')
  );
alter table public.airtable_sync_outbox
  drop constraint if exists airtable_sync_outbox_correlation_id_chk;
alter table public.airtable_sync_outbox
  add constraint airtable_sync_outbox_correlation_id_chk check (
    correlation_id is null or length(correlation_id) between 1 and 240
  );

create index if not exists idx_airtable_outbox_claimable
  on public.airtable_sync_outbox (next_attempt_at, created_at)
  where status in ('PENDING', 'FAILED');
create index if not exists idx_airtable_outbox_expired_lease
  on public.airtable_sync_outbox (lease_expires_at)
  where status = 'LOCKED';
create index if not exists idx_airtable_outbox_source_version
  on public.airtable_sync_outbox (sync_target_id, source_table, source_record_id, source_version_order desc);

create table if not exists public.airtable_sync_attempts (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references public.airtable_sync_outbox(id) on delete cascade,
  attempt_no integer not null check (attempt_no > 0),
  worker_ref text not null,
  status text not null check (status in (
    'PROCESSING', 'DELIVERED', 'RETRYABLE_FAILURE', 'PERMANENT_FAILURE',
    'DEAD_LETTER', 'SUPERSEDED', 'LEASE_EXPIRED'
  )),
  error_code text,
  response_status integer check (response_status between 100 and 599),
  airtable_record_id text,
  retry_after_seconds integer check (retry_after_seconds between 0 and 3600),
  error_detail text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists idx_airtable_sync_attempts_job_started
  on public.airtable_sync_attempts (outbox_id, started_at desc);
create unique index if not exists idx_airtable_sync_attempts_job_attempt
  on public.airtable_sync_attempts (outbox_id, attempt_no);

create table if not exists public.airtable_sync_redrives (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references public.airtable_sync_outbox(id),
  actor_ref text not null,
  reason text not null,
  previous_attempts integer not null,
  redriven_at timestamptz not null default now()
);
create index if not exists idx_airtable_sync_redrives_job_time
  on public.airtable_sync_redrives (outbox_id, redriven_at desc);

create or replace view public.airtable_sync_outbox_health_view as
select
  count(*) filter (where status in ('PENDING', 'FAILED')) as pending_or_retrying_count,
  min(created_at) filter (where status in ('PENDING', 'FAILED')) as oldest_pending_at,
  count(*) filter (where status = 'DEAD_LETTER') as dead_letter_count,
  min(created_at) filter (where status = 'DEAD_LETTER') as oldest_dead_letter_at,
  count(*) filter (where status = 'LOCKED' and lease_expires_at < now()) as expired_lease_count,
  max(attempts) as highest_attempt_count,
  false as production_ready
from public.airtable_sync_outbox;

create or replace view public.airtable_sync_attempt_health_view as
select
  status,
  error_code,
  count(*) as attempt_count,
  max(started_at) as most_recent_attempt_at,
  false as production_ready
from public.airtable_sync_attempts
group by status, error_code;

revoke all on public.airtable_sync_outbox_health_view from public, anon, authenticated;
revoke all on public.airtable_sync_attempt_health_view from public, anon, authenticated;
grant select on public.airtable_sync_outbox_health_view to service_role;
grant select on public.airtable_sync_attempt_health_view to service_role;

alter table public.airtable_sync_attempts enable row level security;
alter table public.airtable_sync_redrives enable row level security;

-- Existing permissive policies are not a privilege boundary. Remove direct
-- access from browser roles; the service-role-only RPCs remain the queue API.
revoke all on table public.airtable_base_registry from public, anon, authenticated;
revoke all on table public.airtable_sync_targets from public, anon, authenticated;
revoke all on table public.airtable_field_mappings from public, anon, authenticated;
revoke all on table public.airtable_sync_runs from public, anon, authenticated;
revoke all on table public.airtable_webhook_receipts from public, anon, authenticated;
revoke all on table public.airtable_sync_outbox from public, anon, authenticated;
revoke all on table public.airtable_sync_attempts from public, anon, authenticated;
revoke all on table public.airtable_sync_redrives from public, anon, authenticated;
grant select on table public.airtable_base_registry to service_role;
grant select on table public.airtable_sync_targets to service_role;
grant select on table public.airtable_field_mappings to service_role;
grant select, insert, update on table public.airtable_sync_runs to service_role;
grant select, insert, update on table public.airtable_webhook_receipts to service_role;
grant select, insert, update on table public.airtable_sync_outbox to service_role;
grant select, insert, update on table public.airtable_sync_attempts to service_role;
grant select, insert on table public.airtable_sync_redrives to service_role;

create or replace function public.n07_airtable_payload_has_sensitive_keys(p_payload jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = pg_catalog, public
as $$
  with recursive nodes(value) as (
    select p_payload
    union all
    select child.value
    from nodes n
    cross join lateral (
      select object_items.value
      from jsonb_each(case when jsonb_typeof(n.value) = 'object' then n.value else '{}'::jsonb end) as object_items(key, value)
      union all
      select array_items.value
      from jsonb_array_elements(case when jsonb_typeof(n.value) = 'array' then n.value else '[]'::jsonb end) as array_items(value)
    ) as child
  ),
  keys(key) as (
    select lower(object_items.key)
    from nodes n
    cross join lateral jsonb_object_keys(
      case when jsonb_typeof(n.value) = 'object' then n.value else '{}'::jsonb end
    ) as object_items(key)
  )
  select exists (
    select 1 from keys
    where key = any(array[
      'candidateemail', 'candidatephone', 'candidatename', 'idnumber',
      'candidate_id_number', 'cvrawtext', 'documentref', 'document_ref',
      'documentcontent', 'accesstoken', 'refreshtoken', 'servicerolekey',
      'apikey', 'password', 'paymenttoken', 'bankaccount', 'cardnumber',
      'privateproof', 'rawdocument', 'email', 'phone', 'birthdate'
    ])
    or key ~ '(email|phone|idnumber|identitynumber|cvraw|rawdocument|documentcontent|access.?token|refresh.?token|service.?role|api.?key|password|paymenttoken|bankaccount|cardnumber|privateproof|birthdate|candidate.?name)'
  );
$$;
revoke all on function public.n07_airtable_payload_has_sensitive_keys(jsonb) from public, anon, authenticated;
grant execute on function public.n07_airtable_payload_has_sensitive_keys(jsonb) to service_role;

create or replace function public.n07_enqueue_airtable_mirror(
  p_idempotency_key text,
  p_sync_target_id uuid,
  p_source_table text,
  p_source_record_id uuid,
  p_source_version text,
  p_operation text,
  p_payload jsonb default '{}'::jsonb
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
  v_inserted boolean;
  v_target public.airtable_sync_targets;
  v_version_order bigint;
  v_identity_field text;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 enqueue requires service role' using errcode = '42501';
  end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) < 12 or length(p_idempotency_key) > 240 then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;
  if p_source_table is null or p_source_table !~ '^[a-z][a-z0-9_]{0,62}$' then
    raise exception 'Invalid source table identifier' using errcode = '22023';
  end if;
  if p_source_record_id is null then
    raise exception 'Source record identity is required' using errcode = '22023';
  end if;
  if p_source_version is null or length(btrim(p_source_version)) = 0 or length(p_source_version) > 120 then
    raise exception 'Source version is required' using errcode = '22023';
  end if;

  if p_source_version ~ '^[0-9]{1,18}$' then
    v_version_order := p_source_version::bigint;
  elsif p_source_version ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}([.]\d+)?(Z|[+-]\d{2}:?\d{2})$' then
    v_version_order := (extract(epoch from p_source_version::timestamptz) * 1000000)::bigint;
  else
    raise exception 'Source version must be an integer or RFC3339 timestamp' using errcode = '22023';
  end if;

  if p_operation is null or p_operation not in ('CREATE_MIRROR', 'UPDATE_MIRROR', 'ARCHIVE_MIRROR', 'UPSERT_MIRROR') then
    raise exception 'Unsupported mirror operation' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_payload::text) > 16384 then
    raise exception 'Mirror payload exceeds the 16 KiB limit' using errcode = '22023';
  end if;
  if public.n07_airtable_payload_has_sensitive_keys(p_payload) then
    raise exception 'Mirror payload contains a disallowed personal or secret field' using errcode = '22023';
  end if;
  if jsonb_object_length(p_payload) <> 1 or jsonb_typeof(p_payload->'fields') is distinct from 'object' then
    raise exception 'Payload must contain only an approved fields object' using errcode = '22023';
  end if;
  if jsonb_object_length(p_payload->'fields') < 1 or jsonb_object_length(p_payload->'fields') > 50 then
    raise exception 'Mirror fields must contain between 1 and 50 entries' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_each(p_payload->'fields') as supplied(field_name, field_value)
    where jsonb_typeof(supplied.field_value) not in ('string', 'number', 'boolean', 'null')
       or (jsonb_typeof(supplied.field_value) = 'string' and length(supplied.field_value #>> '{}') > 2000)
       or not exists (
         select 1
         from public.airtable_field_mappings fm
         where fm.sync_target_id = p_sync_target_id
           and fm.airtable_field_name = supplied.field_name
           and fm.is_active = true
           and fm.write_to_airtable = true
           and fm.sensitive = false
           and fm.field_class in ('mirror', 'computed_status', 'evidence_pointer')
       )
  ) then
    raise exception 'Mirror payload includes an unmapped, sensitive, nested, or oversized field' using errcode = '22023';
  end if;

  select fm.airtable_field_name into v_identity_field
  from public.airtable_field_mappings fm
  where fm.sync_target_id = p_sync_target_id
    and fm.postgres_column = 'id'
    and fm.is_active = true
    and fm.write_to_airtable = true
    and fm.sensitive = false
    and fm.field_class = 'evidence_pointer'
  limit 1;
  if v_identity_field is null then
    raise exception 'Outbound target has no approved stable source identity mapping' using errcode = '22023';
  end if;
  if p_payload->'fields'->>v_identity_field is distinct from p_source_record_id::text then
    raise exception 'Stable identity field must match the source record ID' using errcode = '22023';
  end if;

  select t.* into v_target
  from public.airtable_sync_targets t
  join public.airtable_base_registry b on b.base_key = t.base_key
  where t.id = p_sync_target_id
    and t.is_active = true
    and t.direction = 'POSTGRES_TO_AIRTABLE'
    and t.backend_state_authoritative = true
    and b.is_active = true
    and b.mirror_allowed = true
    and b.outbound_allowed = true
    and b.stores_secrets = false
    and t.postgres_table = p_source_table;
  if not found then
    raise exception 'Sync target is missing, inactive, or not an approved outbound mirror' using errcode = '22023';
  end if;

  insert into public.airtable_sync_outbox
    (idempotency_key, sync_target_id, source_table, source_record_id, operation, payload,
     status, attempts, max_attempts, next_attempt_at, updated_at, source_version, source_version_order,
     event_type, schema_version, correlation_id)
  values
    (p_idempotency_key, p_sync_target_id, p_source_table, p_source_record_id, p_operation, p_payload,
     'PENDING', 0, 5, now(), now(), p_source_version, v_version_order,
     case p_operation
       when 'CREATE_MIRROR' then 'airtable.mirror.created'
       when 'UPDATE_MIRROR' then 'airtable.mirror.updated'
       when 'ARCHIVE_MIRROR' then 'airtable.mirror.archived'
       else 'airtable.mirror.upserted'
     end,
     1,
     p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning * into v_row;
  v_inserted := found;

  if not v_inserted then
    select * into v_row
    from public.airtable_sync_outbox
    where idempotency_key = p_idempotency_key
    for update;
  end if;

  -- Never let one key alias a different entity version or erase an existing result.
  if v_row.id is null
     or v_row.sync_target_id <> p_sync_target_id
     or v_row.source_table <> p_source_table
     or v_row.source_record_id is distinct from p_source_record_id
     or v_row.source_version is distinct from p_source_version
     or v_row.source_version_order is distinct from v_version_order
     or v_row.operation <> p_operation
     or v_row.payload <> p_payload then
    raise exception 'Idempotency key reused for a different mirror event' using errcode = '23505';
  end if;
  return v_row;
end;
$$;

create or replace function public.n07_claim_airtable_mirror_batch(
  p_worker_ref text,
  p_batch_size integer default 25,
  p_lease_seconds integer default 300
)
returns setof public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if current_user <> 'service_role' then
    raise exception 'N07 worker claim requires service role' using errcode = '42501';
  end if;
  if p_worker_ref is null or length(btrim(p_worker_ref)) < 3 or length(p_worker_ref) > 120 then
    raise exception 'Invalid worker reference' using errcode = '22023';
  end if;
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 50 then
    raise exception 'Batch size must be between 1 and 50' using errcode = '22023';
  end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'Lease duration must be between 30 and 900 seconds' using errcode = '22023';
  end if;

  update public.airtable_sync_attempts a
     set status = 'LEASE_EXPIRED',
         error_code = 'LEASE_EXPIRED',
         error_detail = 'Worker lease expired; claim was recovered',
         finished_at = now()
    from public.airtable_sync_outbox o
   where a.outbox_id = o.id
     and a.attempt_no = o.attempts
     and a.status = 'PROCESSING'
     and o.status = 'LOCKED'
     and o.lease_expires_at < now();

  update public.airtable_sync_outbox
     set status = 'DEAD_LETTER',
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         error_code = coalesce(error_code, 'RETRY_LIMIT_EXHAUSTED'),
         last_error = coalesce(last_error, 'Retry limit or maximum event age exceeded'),
         updated_at = now()
   where status not in ('COMPLETED', 'DEAD_LETTER', 'SUPERSEDED')
     and (
       (status = 'LOCKED' and lease_expires_at < now() and attempts >= max_attempts)
       or (status in ('PENDING', 'FAILED') and attempts >= max_attempts)
       or (status in ('PENDING', 'FAILED', 'LOCKED') and created_at < now() - interval '7 days')
     );

  return query
  with picked as (
    select o.id
    from public.airtable_sync_outbox o
    where o.created_at >= now() - interval '7 days'
      and o.attempts < o.max_attempts
      and exists (
        select 1
        from public.airtable_sync_targets t
        join public.airtable_base_registry b on b.base_key = t.base_key
        where t.id = o.sync_target_id
          and t.is_active = true
          and t.direction = 'POSTGRES_TO_AIRTABLE'
          and t.backend_state_authoritative = true
          and b.is_active = true
          and b.mirror_allowed = true
          and b.outbound_allowed = true
          and b.stores_secrets = false
      )
      and (
        (o.status in ('PENDING', 'FAILED') and o.next_attempt_at <= now())
        or (o.status = 'LOCKED' and o.lease_expires_at < now())
      )
    order by
      case when o.status = 'LOCKED' then o.lease_expires_at else o.next_attempt_at end,
      o.created_at
    for update skip locked
    limit p_batch_size
  ),
  claimed as (
    update public.airtable_sync_outbox o
       set status = 'LOCKED',
           attempts = o.attempts + 1,
           locked_at = now(),
           locked_by = p_worker_ref,
           lease_expires_at = now() + make_interval(secs => p_lease_seconds),
           updated_at = now()
      from picked
     where o.id = picked.id
    returning o.*
  ),
  logged as (
    insert into public.airtable_sync_attempts (outbox_id, attempt_no, worker_ref, status, started_at)
    select c.id, c.attempts, p_worker_ref, 'PROCESSING', now()
    from claimed c
    returning outbox_id
  )
  select c.*
  from claimed c
  join logged l on l.outbox_id = c.id;
end;
$$;

create or replace function public.n07_finish_airtable_mirror_job(
  p_job_id uuid,
  p_worker_ref text,
  p_succeeded boolean,
  p_error_code text default null,
  p_redacted_error text default null,
  p_response_status integer default null,
  p_airtable_record_id text default null,
  p_retryable boolean default true,
  p_retry_after_seconds integer default null
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
  v_delay_seconds integer;
  v_final_status text;
  v_attempt_status text;
  v_retry_after integer;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 job completion requires service role' using errcode = '42501';
  end if;
  if p_worker_ref is null or length(btrim(p_worker_ref)) < 3 or length(p_worker_ref) > 120 then
    raise exception 'Invalid worker reference' using errcode = '22023';
  end if;
  if p_error_code is not null and p_error_code !~ '^[A-Z0-9_]{1,80} and p_airtable_record_id !~ '^rec[A-Za-z0-9]{8,30}$' then
    raise exception 'Invalid Airtable record ID' using errcode = '22023';
  end if;
  if p_redacted_error is not null and (
    length(p_redacted_error) > 300
    or p_redacted_error ~* '(bearer[[:space:]]+|pat[a-z0-9]{10,}|token[=:][^[:space:]]+|password[=:])'
    or p_redacted_error ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}'
    or p_redacted_error ~ '(^|[^0-9])[0-9]{10,}([^0-9]|$)'
  ) then
    raise exception 'Error detail is not safely redacted' using errcode = '22023';
  end if;
  v_retry_after := case when p_retry_after_seconds is null then null else greatest(0, least(3600, p_retry_after_seconds)) end;

  update public.airtable_sync_outbox
     set status = case
           when p_succeeded then 'COMPLETED'
           when not coalesce(p_retryable, false)
             or attempts >= max_attempts
             or created_at < now() - interval '7 days' then 'DEAD_LETTER'
           else 'PENDING'
         end,
         next_attempt_at = case
           when p_succeeded or not coalesce(p_retryable, false) or attempts >= max_attempts or created_at < now() - interval '7 days'
             then next_attempt_at
           else now() + make_interval(secs => coalesce(
             v_retry_after,
             least(
               900::numeric,
               30 * power(2::numeric, greatest(0, attempts - 1))
                 + mod(abs(hashtext(id::text || ':' || attempts::text)::bigint), 31)::numeric
             )::integer
           ))
         end,
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         completed_at = case when p_succeeded then now() else completed_at end,
         airtable_record_id = case when p_succeeded then coalesce(p_airtable_record_id, airtable_record_id) else airtable_record_id end,
         error_code = case when p_succeeded then null else left(coalesce(p_error_code, 'MIRROR_FAILED'), 80) end,
         last_error = case when p_succeeded then null else left(coalesce(p_redacted_error, 'Mirror operation failed; details withheld'), 300) end,
         updated_at = now()
   where id = p_job_id
     and status = 'LOCKED'
     and locked_by = p_worker_ref
     and lease_expires_at > now()
  returning * into v_row;

  if not found then
    raise exception 'Job lease is not valid for this worker' using errcode = '42501';
  end if;

  v_attempt_status := case
    when p_succeeded then 'DELIVERED'
    when v_row.status = 'DEAD_LETTER' and coalesce(p_retryable, false) then 'DEAD_LETTER'
    when v_row.status = 'DEAD_LETTER' then 'PERMANENT_FAILURE'
    else 'RETRYABLE_FAILURE'
  end;

  update public.airtable_sync_attempts
     set status = v_attempt_status,
         error_code = case when p_succeeded then null else left(coalesce(p_error_code, 'MIRROR_FAILED'), 80) end,
         response_status = p_response_status,
         airtable_record_id = case when p_succeeded then coalesce(p_airtable_record_id, airtable_record_id) else airtable_record_id end,
         retry_after_seconds = v_retry_after,
         error_detail = case when p_succeeded then null else left(coalesce(p_redacted_error, 'Mirror operation failed; details withheld'), 300) end,
         finished_at = now()
   where outbox_id = p_job_id
     and attempt_no = v_row.attempts
     and worker_ref = p_worker_ref
     and status = 'PROCESSING';

  return v_row;
end;
$$;

create or replace function public.n07_supersede_stale_airtable_mirror_job(
  p_job_id uuid,
  p_worker_ref text
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 stale-event check requires service role' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.airtable_sync_outbox current_job
    join public.airtable_sync_outbox newer
      on newer.sync_target_id = current_job.sync_target_id
     and newer.source_table = current_job.source_table
     and newer.source_record_id = current_job.source_record_id
     and newer.source_version_order > current_job.source_version_order
    where current_job.id = p_job_id
      and current_job.status = 'LOCKED'
      and current_job.locked_by = p_worker_ref
      and current_job.lease_expires_at > now()
  ) then
    return null;
  end if;

  update public.airtable_sync_outbox
     set status = 'SUPERSEDED',
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         error_code = 'NEWER_SOURCE_VERSION_EXISTS',
         last_error = 'Skipped because a newer source version exists',
         updated_at = now()
   where id = p_job_id
     and status = 'LOCKED'
     and locked_by = p_worker_ref
     and lease_expires_at > now()
  returning * into v_row;

  if not found then
    raise exception 'Job lease is not valid for this worker' using errcode = '42501';
  end if;

  update public.airtable_sync_attempts
     set status = 'SUPERSEDED',
         error_code = 'NEWER_SOURCE_VERSION_EXISTS',
         error_detail = 'Skipped because a newer source version exists',
         finished_at = now()
   where outbox_id = p_job_id
     and attempt_no = v_row.attempts
     and worker_ref = p_worker_ref
     and status = 'PROCESSING';
  return v_row;
end;
$$;

create or replace function public.n07_redrive_airtable_mirror_job(
  p_job_id uuid,
  p_actor_ref text,
  p_reason text
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
  v_previous_attempts integer;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 redrive requires service role' using errcode = '42501';
  end if;
  if p_actor_ref is null or length(btrim(p_actor_ref)) < 3 or length(p_actor_ref) > 120 then
    raise exception 'Actor reference is required for audited redrive' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 8 or length(p_reason) > 300 then
    raise exception 'A redrive reason of 8 to 300 characters is required' using errcode = '22023';
  end if;

  select attempts into v_previous_attempts
  from public.airtable_sync_outbox
  where id = p_job_id and status = 'DEAD_LETTER'
  for update;
  if not found then
    raise exception 'Only a dead-letter job can be redriven' using errcode = '22023';
  end if;

  update public.airtable_sync_outbox
     set status = 'PENDING',
         attempts = 0,
         max_attempts = 5,
         next_attempt_at = now(),
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         updated_at = now()
   where id = p_job_id
     and status = 'DEAD_LETTER'
  returning * into v_row;

  insert into public.airtable_sync_redrives (outbox_id, actor_ref, reason, previous_attempts)
  values (p_job_id, btrim(p_actor_ref), btrim(p_reason), v_previous_attempts);
  return v_row;
end;
$$;

revoke all on function public.n07_enqueue_airtable_mirror(text, uuid, text, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.n07_claim_airtable_mirror_batch(text, integer, integer) from public, anon, authenticated;
revoke all on function public.n07_finish_airtable_mirror_job(uuid, text, boolean, text, text, integer, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.n07_supersede_stale_airtable_mirror_job(uuid, text) from public, anon, authenticated;
revoke all on function public.n07_redrive_airtable_mirror_job(uuid, text, text) from public, anon, authenticated;
grant execute on function public.n07_enqueue_airtable_mirror(text, uuid, text, uuid, text, text, jsonb) to service_role;
grant execute on function public.n07_claim_airtable_mirror_batch(text, integer, integer) to service_role;
grant execute on function public.n07_finish_airtable_mirror_job(uuid, text, boolean, text, text, integer, text, boolean, integer) to service_role;
grant execute on function public.n07_supersede_stale_airtable_mirror_job(uuid, text) to service_role;
grant execute on function public.n07_redrive_airtable_mirror_job(uuid, text, text) to service_role;

commit;
 then
    raise exception 'Invalid error classification' using errcode = '22023';
  end if;
  if p_response_status is not null and (p_response_status < 100 or p_response_status > 599) then
    raise exception 'Invalid HTTP status' using errcode = '22023';
  end if;
  if p_airtable_record_id is not null and p_airtable_record_id !~ '^rec[A-Za-z0-9]{8,30}$' then
    raise exception 'Invalid Airtable record ID' using errcode = '22023';
  end if;
  if p_redacted_error is not null and (
    length(p_redacted_error) > 300
    or p_redacted_error ~* '(bearer[[:space:]]+|pat[a-z0-9]{10,}|token[=:][^[:space:]]+|password[=:])'
    or p_redacted_error ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}'
    or p_redacted_error ~ '(^|[^0-9])[0-9]{10,}([^0-9]|$)'
  ) then
    raise exception 'Error detail is not safely redacted' using errcode = '22023';
  end if;
  v_retry_after := case when p_retry_after_seconds is null then null else greatest(0, least(3600, p_retry_after_seconds)) end;

  update public.airtable_sync_outbox
     set status = case
           when p_succeeded then 'COMPLETED'
           when not coalesce(p_retryable, false)
             or attempts >= max_attempts
             or created_at < now() - interval '7 days' then 'DEAD_LETTER'
           else 'PENDING'
         end,
         next_attempt_at = case
           when p_succeeded or not coalesce(p_retryable, false) or attempts >= max_attempts or created_at < now() - interval '7 days'
             then next_attempt_at
           else now() + make_interval(secs => coalesce(
             v_retry_after,
             least(
               900::numeric,
               30 * power(2::numeric, greatest(0, attempts - 1))
                 + mod(abs(hashtext(id::text || ':' || attempts::text)::bigint), 31)::numeric
             )::integer
           ))
         end,
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         completed_at = case when p_succeeded then now() else completed_at end,
         airtable_record_id = case when p_succeeded then coalesce(p_airtable_record_id, airtable_record_id) else airtable_record_id end,
         error_code = case when p_succeeded then null else left(coalesce(p_error_code, 'MIRROR_FAILED'), 80) end,
         last_error = case when p_succeeded then null else left(coalesce(p_redacted_error, 'Mirror operation failed; details withheld'), 300) end,
         updated_at = now()
   where id = p_job_id
     and status = 'LOCKED'
     and locked_by = p_worker_ref
     and lease_expires_at > now()
  returning * into v_row;

  if not found then
    raise exception 'Job lease is not valid for this worker' using errcode = '42501';
  end if;

  v_attempt_status := case
    when p_succeeded then 'DELIVERED'
    when v_row.status = 'DEAD_LETTER' and coalesce(p_retryable, false) then 'DEAD_LETTER'
    when v_row.status = 'DEAD_LETTER' then 'PERMANENT_FAILURE'
    else 'RETRYABLE_FAILURE'
  end;

  update public.airtable_sync_attempts
     set status = v_attempt_status,
         error_code = case when p_succeeded then null else left(coalesce(p_error_code, 'MIRROR_FAILED'), 80) end,
         response_status = p_response_status,
         airtable_record_id = case when p_succeeded then coalesce(p_airtable_record_id, airtable_record_id) else airtable_record_id end,
         retry_after_seconds = v_retry_after,
         error_detail = case when p_succeeded then null else left(coalesce(p_redacted_error, 'Mirror operation failed; details withheld'), 300) end,
         finished_at = now()
   where outbox_id = p_job_id
     and attempt_no = v_row.attempts
     and worker_ref = p_worker_ref
     and status = 'PROCESSING';

  return v_row;
end;
$$;

create or replace function public.n07_supersede_stale_airtable_mirror_job(
  p_job_id uuid,
  p_worker_ref text
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 stale-event check requires service role' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.airtable_sync_outbox current_job
    join public.airtable_sync_outbox newer
      on newer.sync_target_id = current_job.sync_target_id
     and newer.source_table = current_job.source_table
     and newer.source_record_id = current_job.source_record_id
     and newer.source_version_order > current_job.source_version_order
    where current_job.id = p_job_id
      and current_job.status = 'LOCKED'
      and current_job.locked_by = p_worker_ref
      and current_job.lease_expires_at > now()
  ) then
    return null;
  end if;

  update public.airtable_sync_outbox
     set status = 'SUPERSEDED',
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         error_code = 'NEWER_SOURCE_VERSION_EXISTS',
         last_error = 'Skipped because a newer source version exists',
         updated_at = now()
   where id = p_job_id
     and status = 'LOCKED'
     and locked_by = p_worker_ref
     and lease_expires_at > now()
  returning * into v_row;

  if not found then
    raise exception 'Job lease is not valid for this worker' using errcode = '42501';
  end if;

  update public.airtable_sync_attempts
     set status = 'SUPERSEDED',
         error_code = 'NEWER_SOURCE_VERSION_EXISTS',
         error_detail = 'Skipped because a newer source version exists',
         finished_at = now()
   where outbox_id = p_job_id
     and attempt_no = v_row.attempts
     and worker_ref = p_worker_ref
     and status = 'PROCESSING';
  return v_row;
end;
$$;

create or replace function public.n07_redrive_airtable_mirror_job(
  p_job_id uuid,
  p_actor_ref text,
  p_reason text
)
returns public.airtable_sync_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_row public.airtable_sync_outbox;
  v_previous_attempts integer;
begin
  if current_user <> 'service_role' then
    raise exception 'N07 redrive requires service role' using errcode = '42501';
  end if;
  if p_actor_ref is null or length(btrim(p_actor_ref)) < 3 or length(p_actor_ref) > 120 then
    raise exception 'Actor reference is required for audited redrive' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 8 or length(p_reason) > 300 then
    raise exception 'A redrive reason of 8 to 300 characters is required' using errcode = '22023';
  end if;

  select attempts into v_previous_attempts
  from public.airtable_sync_outbox
  where id = p_job_id and status = 'DEAD_LETTER'
  for update;
  if not found then
    raise exception 'Only a dead-letter job can be redriven' using errcode = '22023';
  end if;

  update public.airtable_sync_outbox
     set status = 'PENDING',
         attempts = 0,
         max_attempts = 5,
         next_attempt_at = now(),
         locked_at = null,
         locked_by = null,
         lease_expires_at = null,
         updated_at = now()
   where id = p_job_id
     and status = 'DEAD_LETTER'
  returning * into v_row;

  insert into public.airtable_sync_redrives (outbox_id, actor_ref, reason, previous_attempts)
  values (p_job_id, btrim(p_actor_ref), btrim(p_reason), v_previous_attempts);
  return v_row;
end;
$$;

revoke all on function public.n07_enqueue_airtable_mirror(text, uuid, text, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.n07_claim_airtable_mirror_batch(text, integer, integer) from public, anon, authenticated;
revoke all on function public.n07_finish_airtable_mirror_job(uuid, text, boolean, text, text, integer, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.n07_supersede_stale_airtable_mirror_job(uuid, text) from public, anon, authenticated;
revoke all on function public.n07_redrive_airtable_mirror_job(uuid, text, text) from public, anon, authenticated;
grant execute on function public.n07_enqueue_airtable_mirror(text, uuid, text, uuid, text, text, jsonb) to service_role;
grant execute on function public.n07_claim_airtable_mirror_batch(text, integer, integer) to service_role;
grant execute on function public.n07_finish_airtable_mirror_job(uuid, text, boolean, text, text, integer, text, boolean, integer) to service_role;
grant execute on function public.n07_supersede_stale_airtable_mirror_job(uuid, text) to service_role;
grant execute on function public.n07_redrive_airtable_mirror_job(uuid, text, text) to service_role;

commit;
