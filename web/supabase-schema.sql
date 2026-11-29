-- Run once in Supabase: SQL Editor > New query > Run.
-- One row per user. The whole invoice document (settings, clients, invoices) is stored in data.
-- Row Level Security: a logged-in user can read and write only their own row.

create table if not exists public.user_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_data_size check (octet_length(data::text) < 8000000)
);

alter table public.user_data enable row level security;

create policy "user_data_select_own" on public.user_data
  for select to authenticated using (auth.uid() = user_id);

create policy "user_data_insert_own" on public.user_data
  for insert to authenticated with check (auth.uid() = user_id);

create policy "user_data_update_own" on public.user_data
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- No delete policy: users cannot delete their row from the browser. Add one if you want account self-delete.

revoke all on public.user_data from anon;
grant select, insert, update on public.user_data to authenticated;
