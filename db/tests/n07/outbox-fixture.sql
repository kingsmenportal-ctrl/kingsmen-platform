-- Synthetic disposable PostgreSQL schema for testing migration 0087.
-- This is not a source backup and cannot satisfy the required verified-restore gate.
create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create table public.airtable_base_registry (
  id uuid primary key default gen_random_uuid(),
  base_key text not null unique,
  base_name text not null,
  purpose text not null default 'disposable integration fixture',
  mirror_allowed boolean not null default true,
  inbound_allowed boolean not null default false,
  outbound_allowed boolean not null default true,
  stores_secrets boolean not null default false check (stores_secrets = false),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.airtable_sync_targets (
  id uuid primary key default gen_random_uuid(),
  base_key text not null references public.airtable_base_registry(base_key),
  table_key text not null,
  table_name text not null,
  postgres_table text not null,
  direction text not null check (direction in (
    'POSTGRES_TO_AIRTABLE', 'AIRTABLE_TO_POSTGRES_INTAKE_ONLY',
    'AIRTABLE_TO_POSTGRES_OPERATOR_NOTES_ONLY', 'BIDIRECTIONAL_REVIEWED'
  )),
  sync_priority integer not null default 50,
  mirror_frequency_seconds integer not null default 300,
  inbound_requires_operator_review boolean not null default true,
  backend_state_authoritative boolean not null default true check (backend_state_authoritative = true),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (base_key, table_key)
);

create table public.airtable_field_mappings (
  id uuid primary key default gen_random_uuid(),
  sync_target_id uuid not null references public.airtable_sync_targets(id),
  postgres_column text not null,
  airtable_field_name text not null,
  field_class text not null default 'mirror',
  transform_rule text not null default 'copy',
  confidence_required text not null default 'medium',
  sensitive boolean not null default false,
  write_to_airtable boolean not null default true,
  read_from_airtable boolean not null default false,
  requires_operator_review boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.airtable_sync_runs (
  id uuid primary key default gen_random_uuid(),
  sync_target_id uuid references public.airtable_sync_targets(id),
  status text not null default 'PENDING',
  created_at timestamptz not null default now()
);

create table public.airtable_webhook_receipts (
  id uuid primary key default gen_random_uuid(),
  sync_target_id uuid references public.airtable_sync_targets(id),
  event_type text not null default 'UNCLASSIFIED',
  status text not null default 'RECEIVED',
  created_at timestamptz not null default now()
);

create table public.airtable_sync_outbox (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  sync_target_id uuid not null references public.airtable_sync_targets(id),
  source_table text not null,
  source_record_id uuid,
  source_external_ref text,
  operation text not null check (operation in ('CREATE_MIRROR', 'UPDATE_MIRROR', 'ARCHIVE_MIRROR', 'UPSERT_MIRROR')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING',
  constraint airtable_sync_outbox_status_chk check (
    status in ('PENDING', 'LOCKED', 'COMPLETED', 'FAILED', 'DEAD_LETTER')
  ),
  constraint airtable_sync_outbox_operation_chk check (
    operation in ('CREATE_MIRROR', 'UPDATE_MIRROR', 'ARCHIVE_MIRROR', 'UPSERT_MIRROR')
  ),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- Match the row-level security model from canonical migration 0005.
alter table public.airtable_base_registry enable row level security;
alter table public.airtable_sync_targets enable row level security;
alter table public.airtable_field_mappings enable row level security;
alter table public.airtable_sync_outbox enable row level security;
alter table public.airtable_sync_runs enable row level security;
alter table public.airtable_webhook_receipts enable row level security;

create policy airtable_base_registry_service_all
  on public.airtable_base_registry for all to service_role using (true) with check (true);
create policy airtable_sync_targets_service_all
  on public.airtable_sync_targets for all to service_role using (true) with check (true);
create policy airtable_field_mappings_service_all
  on public.airtable_field_mappings for all to service_role using (true) with check (true);
create policy airtable_sync_outbox_service_all
  on public.airtable_sync_outbox for all to service_role using (true) with check (true);
create policy airtable_sync_runs_service_all
  on public.airtable_sync_runs for all to service_role using (true) with check (true);
create policy airtable_webhook_receipts_service_all
  on public.airtable_webhook_receipts for all to service_role using (true) with check (true);

insert into public.airtable_base_registry
  (id, base_key, base_name, purpose, mirror_allowed, inbound_allowed, outbound_allowed, stores_secrets, is_active)
values
  ('11111111-1111-4111-8111-111111111111', 'applications_hub', 'Disposable Applications Hub', 'synthetic migration fixture', true, false, true, false, true)
on conflict (base_key) do nothing;

insert into public.airtable_sync_targets
  (id, base_key, table_key, table_name, postgres_table, direction, backend_state_authoritative, is_active)
values
  ('22222222-2222-4222-8222-222222222222', 'applications_hub', 'applications', 'Applications', 'applications', 'POSTGRES_TO_AIRTABLE', true, true)
on conflict (base_key, table_key) do nothing;

insert into public.airtable_field_mappings
  (sync_target_id, postgres_column, airtable_field_name, field_class, transform_rule, sensitive, write_to_airtable, read_from_airtable, is_active)
values
  ('22222222-2222-4222-8222-222222222222', 'id', 'Backend Application ID', 'evidence_pointer', 'copy', false, true, false, true),
  ('22222222-2222-4222-8222-222222222222', 'current_state', 'Backend State', 'computed_status', 'status_label', false, true, false, true);

grant usage on schema public to anon, authenticated, service_role;
grant select on public.airtable_base_registry, public.airtable_sync_targets, public.airtable_field_mappings to service_role;
grant insert, update, select on public.airtable_base_registry, public.airtable_sync_targets, public.airtable_field_mappings to service_role;
