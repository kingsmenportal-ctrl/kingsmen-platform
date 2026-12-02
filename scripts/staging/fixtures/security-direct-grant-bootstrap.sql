-- Disposable PostgreSQL fixture for direct-grant hardening regression.
do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end
$roles$;

create table public.candidate_communications (id uuid primary key);
create table public.cao_choice_items (id uuid primary key);
create table public.finance_invoices (id uuid primary key);
create table public.finance_orders (id uuid primary key);
create table public.finance_payments (id uuid primary key);
create table public.payfast_payment_intents (id uuid primary key);

grant all privileges on all tables in schema public to anon, authenticated;
