-- Usage analytics for the admin dashboard: who uses the app, on which
-- days, and for how long. The app sends a small "still here" ping every
-- 30 seconds while a signed-in user has Rulla open on screen; each ping
-- adds those seconds to that user's row for the day (Lagos time).

create table if not exists public.user_daily_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  seconds integer not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, day)
);

create index if not exists user_daily_activity_day_idx on public.user_daily_activity (day);
create index if not exists user_daily_activity_last_seen_idx on public.user_daily_activity (last_seen_at);

alter table public.user_daily_activity enable row level security;

-- Only admins read it. Nobody writes it directly; only track_activity().
drop policy if exists user_daily_activity_select_admin on public.user_daily_activity;
create policy user_daily_activity_select_admin on public.user_daily_activity
  for select to authenticated
  using (public.is_admin());

create or replace function public.track_activity(p_seconds integer default 0)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  secs integer := greatest(0, least(coalesce(p_seconds, 0), 60));
begin
  if auth.uid() is null then
    return;
  end if;
  insert into public.user_daily_activity as a (user_id, day, seconds)
  values (auth.uid(), (now() at time zone 'Africa/Lagos')::date, secs)
  on conflict (user_id, day) do update
    set seconds = least(a.seconds + excluded.seconds, 86400),
        last_seen_at = now();
end;
$$;

revoke all on function public.track_activity(integer) from public, anon;
grant execute on function public.track_activity(integer) to authenticated;
