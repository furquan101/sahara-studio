-- Subscription tiers for Sahra Studio voice credits.
-- Run after 20260917_voice_credits.sql.
--
-- Credits are seconds. Allowances are replaced, never added to, at the start
-- of each billing period — unused credits do not roll over.

alter table public.sahra_voice_entitlements
  add column if not exists plan text not null default 'free',
  add column if not exists period_start timestamptz not null default now(),
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sahra_voice_entitlements_plan_check'
  ) then
    alter table public.sahra_voice_entitlements
      add constraint sahra_voice_entitlements_plan_check
      check (plan in ('free', 'pro', 'max'));
  end if;
end;
$$;

create unique index if not exists sahra_voice_entitlements_stripe_customer_idx
  on public.sahra_voice_entitlements (stripe_customer_id)
  where stripe_customer_id is not null;

-- Single source of truth for how many seconds each tier buys per period.
-- 600 = 10 min free, 6000 = 100 min Pro, 18000 = 300 min Max.
create or replace function public.sahra_plan_credits(p_plan text)
returns integer
language sql
immutable
as $$
  select case p_plan
    when 'pro' then 6000
    when 'max' then 18000
    else 600
  end;
$$;

-- New accounts start on the free tier with its allowance.
create or replace function public.provision_sahra_voice_credits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.sahra_voice_entitlements (user_id, plan, remaining_credits, period_start)
  values (new.id, 'free', public.sahra_plan_credits('free'), now())
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- The reservation RPC gains a lazy period roll, so no cron is required: the
-- first session of a new period resets the balance to the plan allowance.
-- Returning `plan` lets the app show the learner which tier they are on.
drop function if exists public.consume_sahra_voice_credits(integer);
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
  next_balance integer;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_seconds < 1 or p_seconds > 300 then
    raise exception 'Invalid voice-credit reservation.' using errcode = '22023';
  end if;

  -- Lock the row so the period roll and the decrement cannot interleave with
  -- a second session opened from another tab.
  select entitlement.plan, entitlement.period_start
    into v_plan, v_period
  from public.sahra_voice_entitlements as entitlement
  where entitlement.user_id = v_user
  for update;

  if not found then
    return query select 0, 0, 'free'::text;
    return;
  end if;

  -- A learner who returns after several months gets one fresh allowance, not
  -- a backlog: the balance is overwritten and the period restarts from now.
  if now() >= v_period + interval '1 month' then
    update public.sahra_voice_entitlements
    set remaining_credits = public.sahra_plan_credits(v_plan),
        period_start = now(),
        updated_at = now()
    where user_id = v_user;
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

revoke all on function public.consume_sahra_voice_credits(integer) from public;
grant execute on function public.consume_sahra_voice_credits(integer) to authenticated;

-- Called only by the Stripe webhook using the service-role key. A plan change
-- (upgrade, downgrade, or cancellation back to free) starts a fresh period at
-- the new allowance.
create or replace function public.sahra_apply_subscription(
  p_user_id uuid,
  p_plan text,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_plan not in ('free', 'pro', 'max') then
    raise exception 'Unknown plan %', p_plan using errcode = '22023';
  end if;

  insert into public.sahra_voice_entitlements (
    user_id, plan, remaining_credits, period_start,
    stripe_customer_id, stripe_subscription_id, subscription_status
  )
  values (
    p_user_id, p_plan, public.sahra_plan_credits(p_plan), now(),
    p_stripe_customer_id, p_stripe_subscription_id, p_status
  )
  on conflict (user_id) do update set
    plan = excluded.plan,
    remaining_credits = public.sahra_plan_credits(excluded.plan),
    period_start = now(),
    stripe_customer_id = coalesce(excluded.stripe_customer_id, public.sahra_voice_entitlements.stripe_customer_id),
    stripe_subscription_id = excluded.stripe_subscription_id,
    subscription_status = excluded.subscription_status,
    updated_at = now();
end;
$$;

revoke all on function public.sahra_apply_subscription(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.sahra_apply_subscription(uuid, text, text, text, text) to service_role;

-- Backfill rows created by the previous migration.
update public.sahra_voice_entitlements
set plan = 'free'
where plan is null;
