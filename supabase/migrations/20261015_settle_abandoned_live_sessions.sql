-- Settle live sessions whose browser never reported the end.
-- Run after 20261014_voice_tester_flag.sql (it is safe to run on its own too:
-- it adds is_tester if that migration has not been applied).
--
-- A session is normally settled by finish_sahra_live_session when the learner
-- ends it or closes the tab. A crash, a locked phone or a dropped connection
-- can skip that, and the session then kept its whole reservation, up to all of
-- a free learner's minutes.
--
-- Now the browser checks in every 30 seconds while a conversation is live
-- (heartbeat_sahra_live_session). A session that has not checked in for two
-- minutes counts as abandoned and is settled at its last check-in: charged up
-- to then, the rest refunded. Abandoned sessions are settled when the learner
-- next loads their balance or starts a conversation, which is the only time
-- the balance matters.
--
-- This trusts the browser no more than finishing does: a modified client could
-- stop checking in and keep talking, but its Gemini token still expires with
-- the reservation, exactly as with finishing early.

alter table public.sahra_voice_entitlements
  add column if not exists is_tester boolean not null default false;

alter table public.sahra_live_sessions
  add column if not exists last_seen_at timestamptz;
update public.sahra_live_sessions set last_seen_at = started_at where last_seen_at is null;
alter table public.sahra_live_sessions alter column last_seen_at set default now();
alter table public.sahra_live_sessions alter column last_seen_at set not null;

create index if not exists sahra_live_sessions_open_idx
  on public.sahra_live_sessions (user_id) where ended_at is null;

-- Charges an open session up to p_end and refunds the rest of its
-- reservation. Internal: callers check ownership first.
create or replace function public.sahra_settle_live_session(p_session_id uuid, p_end timestamptz)
returns table (charged_seconds integer, refunded_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.sahra_live_sessions%rowtype;
  v_charged integer;
  v_refund integer;
begin
  select * into v_session
  from public.sahra_live_sessions
  where id = p_session_id and ended_at is null
  for update;

  if not found then
    return query select 0, 0;
    return;
  end if;

  v_charged := least(
    v_session.reserved_seconds,
    greatest(ceil(extract(epoch from p_end - v_session.started_at))::integer, 0)
  );
  v_refund := v_session.reserved_seconds - v_charged;

  update public.sahra_live_sessions
  set ended_at = p_end, charged_seconds = v_charged
  where id = v_session.id;

  -- A tester's reservation never left their balance, so there is nothing to refund.
  update public.sahra_voice_entitlements as entitlement
  set remaining_credits = least(
        entitlement.remaining_credits + v_refund,
        public.sahra_plan_credits(entitlement.plan)
      ),
      updated_at = now()
  where entitlement.user_id = v_session.user_id
    and not entitlement.is_tester;

  return query select v_charged, v_refund;
end;
$$;

-- Settles the caller's abandoned sessions and reports what is still held by
-- sessions that are genuinely live, so the meter can show it as in use
-- rather than spent.
create or replace function public.settle_my_sahra_live_sessions()
returns table (held_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_stale record;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  for v_stale in
    select id, last_seen_at
    from public.sahra_live_sessions
    where user_id = v_user
      and ended_at is null
      and last_seen_at < now() - interval '2 minutes'
  loop
    perform public.sahra_settle_live_session(v_stale.id, v_stale.last_seen_at);
  end loop;

  return query
  select coalesce(sum(session.reserved_seconds), 0)::integer
  from public.sahra_live_sessions as session
  where session.user_id = v_user and session.ended_at is null;
end;
$$;

create or replace function public.heartbeat_sahra_live_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  update public.sahra_live_sessions
  set last_seen_at = now()
  where id = p_session_id and user_id = auth.uid() and ended_at is null;
end;
$$;

create or replace function public.start_sahra_live_session(p_max_seconds integer)
returns table (session_id uuid, granted_seconds integer, remaining_credits integer, plan text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_plan text;
  v_period timestamptz;
  v_remaining integer;
  v_is_tester boolean;
  v_grant integer;
  v_session uuid;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_max_seconds < 60 or p_max_seconds > 1800 then
    raise exception 'Invalid live-session length.' using errcode = '22023';
  end if;

  -- Give back anything still held by a conversation that was abandoned.
  perform public.settle_my_sahra_live_sessions();

  select entitlement.plan, entitlement.period_start, entitlement.remaining_credits, entitlement.is_tester
    into v_plan, v_period, v_remaining, v_is_tester
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user
  for update;

  if not found then
    return query select null::uuid, 0, 0, 'free'::text;
    return;
  end if;

  if v_plan = 'free' and now() >= v_period + interval '1 month' then
    v_remaining := public.sahra_plan_credits(v_plan);
    update public.sahra_voice_entitlements
    set remaining_credits = v_remaining,
        period_start = now(),
        updated_at = now()
    where user_id = v_user;
  end if;

  -- Testers always get the full session and keep their balance.
  v_grant := case when v_is_tester then p_max_seconds else least(v_remaining, p_max_seconds) end;
  if v_grant < 60 then
    return query select null::uuid, 0, v_remaining, v_plan;
    return;
  end if;

  if not v_is_tester then
    update public.sahra_voice_entitlements
    set remaining_credits = public.sahra_voice_entitlements.remaining_credits - v_grant,
        updated_at = now()
    where user_id = v_user;
    v_remaining := v_remaining - v_grant;
  end if;

  insert into public.sahra_live_sessions (user_id, reserved_seconds)
  values (v_user, v_grant)
  returning id into v_session;

  return query select v_session, v_grant, v_remaining, v_plan;
end;
$$;

create or replace function public.finish_sahra_live_session(p_session_id uuid)
returns table (charged_seconds integer, refunded_seconds integer, remaining_credits integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_charged integer := 0;
  v_refund integer := 0;
  v_remaining integer;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.sahra_live_sessions
    where id = p_session_id and user_id = v_user and ended_at is null
  ) then
    select settled.charged_seconds, settled.refunded_seconds into v_charged, v_refund
    from public.sahra_settle_live_session(p_session_id, now()) as settled;
  end if;

  select entitlement.remaining_credits into v_remaining
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user;

  return query select v_charged, v_refund, coalesce(v_remaining, 0);
end;
$$;

revoke all on function public.sahra_settle_live_session(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.settle_my_sahra_live_sessions() from public;
revoke all on function public.heartbeat_sahra_live_session(uuid) from public;
grant execute on function public.settle_my_sahra_live_sessions() to authenticated;
grant execute on function public.heartbeat_sahra_live_session(uuid) to authenticated;
