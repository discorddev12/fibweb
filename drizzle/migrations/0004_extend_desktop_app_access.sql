alter table public.app_access add column if not exists head_admin boolean not null default false;
alter table public.app_access add column if not exists task_user_id uuid;
create table if not exists public.app_settings (
  id int primary key check (id = 1),
  events int not null default 1,
  hours numeric not null default 4.5,
  trainings int not null default 2
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
-- No policies: only the app-gate function (service role) can read or write it.
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant all on public.app_settings to service_role;