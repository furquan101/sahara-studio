-- Charge live practice for the time actually used.
-- Run after 20261004_billing_plan_switch_guard.sql.
--
-- consume_sahra_voice_credits took a flat five minutes per session, while the
-- Gemini token behind it stayed usable for 30. A long conversation cost the
-- same as a short one, and Pro's 100 minutes bought hours of tutoring.
--
-- Now:
--   * start_sahra_live_session reserves up to p_max_seconds of the learner's
--     balance (never more than they have) and records when it started. The
--     live-session route then issues a Gemini token that expires when that
--     reservation runs out, so the conversation cannot outlast what was paid.
--   * finish_sahra_live_session charges the seconds that passed on the
--     database clock and refunds the rest. A session that is never finished
--     keeps its full reservation, so failing to report can only cost the
--     learner, never the business.
--
-- The refund trusts the learner's browser to say when they stopped. Gemini
-- tokens cannot be revoked, so a modified client could finish early and keep
-- talking until its token expires; the token lifetime bounds that.

create table if not exists public.sahra_live_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reserved_seconds integer not null check (reserved_seconds > 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  charged_seconds integer
);

create index if not exists sahra_live_sessions_user_idx
  on public.sahra_live_sessions (user_id, started_at desc);

-- Only the security-definer functions below touch this table.
alter table public.sahra_live_sessions enable row level security;
revoke all on public.sahra_live_sessions from anon, authenticated;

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
  v_grant integer;
  v_session uuid;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_max_seconds < 60 or p_max_seconds > 1800 then
    raise exception 'Invalid live-session length.' using errcode = '22023';
  end if;

  select entitlement.plan, entitlement.period_start, entitlement.remaining_credits
    into v_plan, v_period, v_remaining
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user
  for update;

  if not found then
    return query select null::uuid, 0, 0, 'free'::text;
    return;
  end if;

  -- Free allowances refill monthly on first use; paid ones renew from the
  -- Stripe webhook, as in consume_sahra_voice_credits.
  if v_plan = 'free' and now() >= v_period + interval '1 month' then
    v_remaining := public.sahra_plan_credits(v_plan);
    update public.sahra_voice_entitlements
    set remaining_credits = v_remaining,
        period_start = now(),
        updated_at = now()
    where user_id = v_user;
  end if;

  -- Less than a minute left is not worth starting a conversation for.
  v_grant := least(v_remaining, p_max_seconds);
  if v_grant < 60 then
    return query select null::uuid, 0, v_remaining, v_plan;
    return;
  end if;

  update public.sahra_voice_entitlements
  set remaining_credits = public.sahra_voice_entitlements.remaining_credits - v_grant,
      updated_at = now()
  where user_id = v_user;

  insert into public.sahra_live_sessions (user_id, reserved_seconds)
  values (v_user, v_grant)
  returning id into v_session;

  return query select v_session, v_grant, v_remaining - v_grant, v_plan;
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
    -- Unknown, someone else's, or already finished: never refund twice.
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

  -- Capped at the plan's allowance: a renewal can land mid-session, and the
  -- refund must not stack on top of a fresh month.
  update public.sahra_voice_entitlements as entitlement
  set remaining_credits = least(
        entitlement.remaining_credits + v_refund,
        public.sahra_plan_credits(entitlement.plan)
      ),
      updated_at = now()
  where entitlement.user_id = v_user
  returning entitlement.remaining_credits into v_remaining;

  return query select v_charged, v_refund, coalesce(v_remaining, 0);
end;
$$;

revoke all on function public.start_sahra_live_session(integer) from public;
revoke all on function public.finish_sahra_live_session(uuid) from public;
grant execute on function public.start_sahra_live_session(integer) to authenticated;
grant execute on function public.finish_sahra_live_session(uuid) to authenticated;
