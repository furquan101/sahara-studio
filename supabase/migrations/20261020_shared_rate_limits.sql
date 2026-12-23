-- Share AI rate limits across every server instance.
-- Run after 20261015_settle_abandoned_live_sessions.sql.
--
-- authorizeModelRequest counted requests in each Worker's memory, so every
-- instance had its own allowance and a restart cleared it. This keeps one
-- fixed-window counter per learner and route in the database instead.
--
-- consume_sahra_rate_limit runs as the signed-in learner (auth.uid), so the
-- AI routes need no service-role key. A learner calling it directly can only
-- spend their own allowance: the window and limit passed in never shorten a
-- window that is already running, and the bucket must be one of the routes.

create table if not exists public.sahra_rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  request_count integer not null,
  reset_at timestamptz not null,
  primary key (user_id, bucket)
);

-- Only the security-definer function below touches this table.
alter table public.sahra_rate_limits enable row level security;
revoke all on public.sahra_rate_limits from anon, authenticated;

create or replace function public.consume_sahra_rate_limit(
  p_bucket text,
  p_max_requests integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
  v_reset timestamptz;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_bucket not in (
    'live-session', 'gemini-billing', 'gemini-billing-update', 'elevenlabs-tts',
    'final-transcript', 'phrase-turn', 'live-metrics', 'lesson-audit',
    'suggest-replies', 'translate-turn'
  ) then
    raise exception 'Unknown rate-limit bucket.' using errcode = '22023';
  end if;
  if p_max_requests < 1 or p_max_requests > 1000 or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit.' using errcode = '22023';
  end if;

  insert into public.sahra_rate_limits as rate (user_id, bucket, request_count, reset_at)
  values (v_user, p_bucket, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (user_id, bucket) do update
  set request_count = case when rate.reset_at <= now() then 1 else rate.request_count + 1 end,
      reset_at = case when rate.reset_at <= now() then excluded.reset_at else rate.reset_at end
  returning rate.request_count, rate.reset_at into v_count, v_reset;

  if v_count > p_max_requests then
    return query select false, greatest(1, ceil(extract(epoch from v_reset - now()))::integer);
  else
    return query select true, 0;
  end if;
end;
$$;

revoke all on function public.consume_sahra_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.consume_sahra_rate_limit(text, integer, integer) to authenticated;
