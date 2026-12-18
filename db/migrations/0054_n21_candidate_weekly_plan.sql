-- N21 Weekly Plan: candidate-owned weekly plans and task progress.
-- Source migration only until reviewed and applied in Supabase.
begin;
create table if not exists public.candidate_weekly_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  title text not null default 'My Weekly Plan',
  focus text not null,
  tasks jsonb not null default '[]'::jsonb,
  completed_task_ids jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidate_weekly_plans_tasks_array check (jsonb_typeof(tasks) = 'array'),
  constraint candidate_weekly_plans_completed_array check (jsonb_typeof(completed_task_ids) = 'array'),
  constraint candidate_weekly_plans_owner_week_unique unique (owner_id, week_start)
);
alter table public.candidate_weekly_plans enable row level security;
drop policy if exists candidate_weekly_plans_select_own on public.candidate_weekly_plans;
create policy candidate_weekly_plans_select_own on public.candidate_weekly_plans for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists candidate_weekly_plans_insert_own on public.candidate_weekly_plans;
create policy candidate_weekly_plans_insert_own on public.candidate_weekly_plans for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists candidate_weekly_plans_update_own on public.candidate_weekly_plans;
create policy candidate_weekly_plans_update_own on public.candidate_weekly_plans for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.candidate_weekly_plans from anon, public;
grant select, insert, update on public.candidate_weekly_plans to authenticated;
create index if not exists candidate_weekly_plans_week_start_idx on public.candidate_weekly_plans (week_start desc);
commit;
