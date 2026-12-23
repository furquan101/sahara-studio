-- Tester accounts practise without spending voice credits.
--
-- Learners can only read their own entitlement row (RLS has no update
-- policy), so the flag can only be set from the database, never from the app.
-- Each metering function still runs its normal checks and records sessions;
-- it just skips the balance change for testers.

alter table public.sahra_voice_entitlements
  add column if not exists is_tester boolean not null default false;

-- To make someone a tester, run this by hand with their email:
--   update public.sahra_voice_entitlements as e set is_tester = true
--   from auth.users as a where a.id = e.user_id and lower(a.email) = 'you@example.com';

create or replace function public.consume_sahra_voice_credits(p_seconds integer)
returns table (granted_seconds integer, remaining_credits integer, plan text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_plan text;
  v_period timestamptz;
  v_is_tester boolean;
  next_balance integer;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_seconds < 1 or p_seconds > 300 then
    raise exception 'Invalid voice-credit reservation.' using errcode = '22023';
  end if;

  select entitlement.plan, entitlement.period_start, entitlement.is_tester
    into v_plan, v_period, v_is_tester
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user
  for update;

  if not found then
    return query select 0, 0, 'free'::text;
    return;
  end if;

  if v_plan = 'free' and now() >= v_period + interval '1 month' then
    update public.sahra_voice_entitlements
    set remaining_credits = public.sahra_plan_credits(v_plan),
        period_start = now(),
        updated_at = now()
    where user_id = v_user;
  end if;

  if v_is_tester then
    return query select p_seconds, entitlement.remaining_credits, v_plan
    from public.sahra_voice_entitlements as entitlement
    where entitlement.user_id = v_user;
    return;
  end if;

  update public.sahra_voice_entitlements
  set remaining_credits = public.sahra_voice_entitlements.remaining_credits - p_seconds,
      updated_at = now()
  where user_id = v_user
    and public.sahra_voice_entitlements.remaining_credits >= p_seconds
  returning public.sahra_voice_entitlements.remaining_credits into next_balance;

  if found then
    return query select p_seconds, next_balance, v_plan;
  else
    return query select 0, coalesce((
      select entitlement.remaining_credits
      from public.sahra_voice_entitlements as entitlement
      where entitlement.user_id = v_user
    ), 0), v_plan;
  end if;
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
  v_session public.sahra_live_sessions%rowtype;
  v_charged integer;
  v_refund integer;
  v_remaining integer;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  select * into v_session
  from public.sahra_live_sessions
  where id = p_session_id and user_id = v_user and ended_at is null
  for update;

  if not found then
    return query select 0, 0, coalesce((
      select entitlement.remaining_credits
      from public.sahra_voice_entitlements as entitlement
      where entitlement.user_id = v_user
    ), 0);
    return;
  end if;

  v_charged := least(
    v_session.reserved_seconds,
    greatest(ceil(extract(epoch from now() - v_session.started_at))::integer, 0)
  );
  v_refund := v_session.reserved_seconds - v_charged;

  update public.sahra_live_sessions
  set ended_at = now(), charged_seconds = v_charged
  where id = v_session.id;

  -- A tester's reservation never left their balance, so there is nothing to refund.
  update public.sahra_voice_entitlements as entitlement
  set remaining_credits = least(
        entitlement.remaining_credits + v_refund,
        public.sahra_plan_credits(entitlement.plan)
      ),
      updated_at = now()
  where entitlement.user_id = v_user
    and not entitlement.is_tester;

  select entitlement.remaining_credits into v_remaining
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user;

  return query select v_charged, v_refund, coalesce(v_remaining, 0);
end;
$$;
