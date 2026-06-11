create table if not exists public.schedule_profiles (
  sync_key text primary key,
  payload jsonb not null default '{"events":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.schedule_profiles enable row level security;

drop policy if exists "Allow anon schedule profile reads" on public.schedule_profiles;
drop policy if exists "Allow anon schedule profile upserts" on public.schedule_profiles;
drop policy if exists "Allow anon schedule profile updates" on public.schedule_profiles;

create policy "Allow anon schedule profile reads"
on public.schedule_profiles
for select
to anon
using (true);

create policy "Allow anon schedule profile upserts"
on public.schedule_profiles
for insert
to anon
with check (true);

create policy "Allow anon schedule profile updates"
on public.schedule_profiles
for update
to anon
using (true)
with check (true);
