-- Stop plan switches and stale Stripe events from refilling credits.
-- Run after 20261003_subscription_refill_guard.sql.
--
-- 20261003 still reset the balance to a full allowance on every plan change.
-- The billing portal lets subscribers switch plans freely with proration, so
-- Pro -> Max -> Pro cost almost nothing and refilled the month each time.
--
-- Now:
--   * A paid renewal (p_reset_period, sent only for a subscription_cycle
--     invoice) starts a new period at the full allowance.
--   * Starting a paid plan from free starts a new period at the full allowance.
--     That needs a new subscription and a full first charge.
--   * Switching between plans keeps the minutes already used this period:
--     new balance = new allowance - minutes used, never below zero. Upgrading
--     adds the difference; downgrading or lapsing to free can't refill.
--   * Any other event only records the latest Stripe status.
--   * An event for an old, dead subscription can't override a live one.
--
-- consume_sahra_voice_credits also stops rolling paid periods on its own, so
-- renewals happen once, when Stripe confirms the payment.

drop function if exists public.sahra_apply_subscription(uuid, text, text, text, text);

create or replace function public.sahra_apply_subscription(
  p_user_id uuid,
  p_plan text,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_status text,
  p_reset_period boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.sahra_voice_entitlements%rowtype;
  v_used integer;
begin
  if p_plan not in ('free', 'pro', 'max') then
    raise exception 'Unknown plan %', p_plan using errcode = '22023';
  end if;

  -- Lock the row so two webhook deliveries can't interleave.
  select * into v_current
  from public.sahra_voice_entitlements
  where user_id = p_user_id
  for update;

  if not found then
    insert into public.sahra_voice_entitlements (
      user_id, plan, remaining_credits, period_start,
      stripe_customer_id, stripe_subscription_id, subscription_status
    )
    values (
      p_user_id, p_plan, public.sahra_plan_credits(p_plan), now(),
      p_stripe_customer_id, p_stripe_subscription_id, p_status
    );
    return;
  end if;

  -- A learner can briefly have two subscriptions, for example an unpaid one
  -- and the replacement they bought. When Stripe later cancels the old one,
  -- its event must not drop them to free while the new one is paid for.
  if p_plan = 'free'
    and v_current.stripe_subscription_id is not null
    and v_current.stripe_subscription_id is distinct from p_stripe_subscription_id
    and v_current.subscription_status in ('active', 'trialing', 'past_due')
  then
    return;
  end if;

  if p_reset_period or (v_current.plan = 'free' and p_plan <> 'free') then
    -- New paid period: full allowance, and the period starts now.
    update public.sahra_voice_entitlements
    set remaining_credits = public.sahra_plan_credits(p_plan),
        period_start = now()
    where user_id = p_user_id;
  elsif v_current.plan is distinct from p_plan then
    -- Plan switch mid-period: carry over the minutes already used.
    v_used := greatest(public.sahra_plan_credits(v_current.plan) - v_current.remaining_credits, 0);
    update public.sahra_voice_entitlements
    set remaining_credits = greatest(public.sahra_plan_credits(p_plan) - v_used, 0)
    where user_id = p_user_id;
  end if;

  update public.sahra_voice_entitlements
  set plan = p_plan,
      stripe_customer_id = coalesce(p_stripe_customer_id, v_current.stripe_customer_id),
      stripe_subscription_id = p_stripe_subscription_id,
      subscription_status = p_status,
      updated_at = now()
  where user_id = p_user_id;
end;
$$;

revoke all on function public.sahra_apply_subscription(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.sahra_apply_subscription(uuid, text, text, text, text, boolean) to service_role;

-- Same as 20260925, except the lazy period roll now only applies to the free
-- plan. Paid plans renew when the webhook sees a paid renewal invoice; rolling
-- here too would refill them twice, and would hand out a month before the
-- renewal payment had gone through.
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

  select entitlement.plan, entitlement.period_start
    into v_plan, v_period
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
