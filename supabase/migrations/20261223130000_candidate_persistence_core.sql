-- Candidate persistence core: isolated self-service records protected by auth.uid() RLS.
-- This migration deliberately does not claim provider submission or outcome.
create extension if not exists pgcrypto;

create table if not exists public.candidate_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  email text,
  province text,
  city text,
  profile_data jsonb not null default '{}'::jsonb,
  consent_version text,
  consented_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidate_profiles_profile_data_object check (jsonb_typeof(profile_data) = 'object')
);

create table if not exists public.candidate_saved_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  match_ref text not null,
  opportunity_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, match_ref),
  constraint candidate_saved_opportunities_snapshot_object check (jsonb_typeof(opportunity_snapshot) = 'object')
);

create table if not exists public.candidate_application_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pathway text not null check (pathway in ('higher_education','tvet','seta_learnership','internship','apprenticeship','employment')),
  title text not null,
  provider_name text,
  opportunity_ref text,
  draft_data jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','ready_for_review','candidate_reported_submitted','provider_confirmed_received','provider_decided')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidate_application_drafts_data_object check (jsonb_typeof(draft_data) = 'object')
);

create index if not exists candidate_saved_opportunities_user_created_idx
  on public.candidate_saved_opportunities(user_id, created_at desc);
create index if not exists candidate_application_drafts_user_updated_idx
  on public.candidate_application_drafts(user_id, updated_at desc);

alter table public.candidate_profiles enable row level security;
alter table public.candidate_saved_opportunities enable row level security;
alter table public.candidate_application_drafts enable row level security;

drop policy if exists candidate_profiles_self_select on public.candidate_profiles;
create policy candidate_profiles_self_select on public.candidate_profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists candidate_profiles_self_insert on public.candidate_profiles;
create policy candidate_profiles_self_insert on public.candidate_profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists candidate_profiles_self_update on public.candidate_profiles;
create policy candidate_profiles_self_update on public.candidate_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists candidate_saved_opportunities_self_select on public.candidate_saved_opportunities;
create policy candidate_saved_opportunities_self_select on public.candidate_saved_opportunities for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists candidate_saved_opportunities_self_insert on public.candidate_saved_opportunities;
create policy candidate_saved_opportunities_self_insert on public.candidate_saved_opportunities for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists candidate_saved_opportunities_self_delete on public.candidate_saved_opportunities;
create policy candidate_saved_opportunities_self_delete on public.candidate_saved_opportunities for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists candidate_application_drafts_self_select on public.candidate_application_drafts;
create policy candidate_application_drafts_self_select on public.candidate_application_drafts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists candidate_application_drafts_self_insert on public.candidate_application_drafts;
create policy candidate_application_drafts_self_insert on public.candidate_application_drafts for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists candidate_application_drafts_self_update on public.candidate_application_drafts;
create policy candidate_application_drafts_self_update on public.candidate_application_drafts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists candidate_application_drafts_self_delete on public.candidate_application_drafts;
create policy candidate_application_drafts_self_delete on public.candidate_application_drafts for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update on public.candidate_profiles to authenticated;
grant select, insert, delete on public.candidate_saved_opportunities to authenticated;
grant select, insert, update, delete on public.candidate_application_drafts to authenticated;
revoke all on public.candidate_profiles from anon;
revoke all on public.candidate_saved_opportunities from anon;
revoke all on public.candidate_application_drafts from anon;

create or replace function public.set_candidate_persistence_updated_at()
returns trigger language plpgsql set search_path = pg_catalog
as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists candidate_profiles_updated_at on public.candidate_profiles;
create trigger candidate_profiles_updated_at before update on public.candidate_profiles for each row execute function public.set_candidate_persistence_updated_at();
drop trigger if exists candidate_application_drafts_updated_at on public.candidate_application_drafts;
create trigger candidate_application_drafts_updated_at before update on public.candidate_application_drafts for each row execute function public.set_candidate_persistence_updated_at();


-- Private Document Vault: authenticated users may access only their own objects.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('candidate-documents', 'candidate-documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png'];

create table if not exists public.candidate_documents (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null unique,
 original_filename text not null,
 content_type text not null check (content_type in ('application/pdf','image/jpeg','image/png')),
 size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
 sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
 review_status text not null default 'uploaded' check (review_status in ('uploaded','pending_review','verified','rejected')),
 created_at timestamptz not null default now()
);
alter table public.candidate_documents enable row level security;
drop policy if exists candidate_documents_self_select on public.candidate_documents;
create policy candidate_documents_self_select on public.candidate_documents for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists candidate_documents_self_insert on public.candidate_documents;
create policy candidate_documents_self_insert on public.candidate_documents for insert to authenticated with check (user_id = (select auth.uid()) and storage_path like user_id::text || '/%');
drop policy if exists candidate_documents_self_delete on public.candidate_documents;
create policy candidate_documents_self_delete on public.candidate_documents for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.candidate_documents to authenticated;
revoke all on public.candidate_documents from anon;

drop policy if exists candidate_documents_storage_select on storage.objects;
create policy candidate_documents_storage_select on storage.objects for select to authenticated
 using (bucket_id = 'candidate-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists candidate_documents_storage_insert on storage.objects;
create policy candidate_documents_storage_insert on storage.objects for insert to authenticated
 with check (bucket_id = 'candidate-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists candidate_documents_storage_delete on storage.objects;
create policy candidate_documents_storage_delete on storage.objects for delete to authenticated
 using (bucket_id = 'candidate-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
