create table if not exists public.app_access (
  discord_id text primary key,
  discord_name text,
  status text not null default 'pending' check (status in ('pending','approved','blocked')),
  created_at timestamptz not null default now()
);
-- No policies: only the app-gate function (service role) can read or write it.
alter table public.app_access enable row level security;
revoke all on public.app_access from anon, authenticated;
grant all on public.app_access to service_role;