-- Stop non-billing Stripe events from refilling credits.
-- Run after 20260925_subscription_tiers.sql, and before the webhook that
-- passes p_reset_period goes live.
--
-- The previous sahra_apply_subscription reset the balance to a full allowance
-- on every call. The webhook calls it for every subscription event, and Stripe
-- sends `customer.subscription.updated` for things like a card change or
-- scheduling a cancellation, so each of those handed out a fresh month of
-- minutes. Cancelling and un-cancelling would have been unlimited credits.
--
-- Now the balance only resets when:
--   * the plan changes (upgrade, downgrade, or a lapse back to free), or
--   * the webhook says a new billing period has started (p_reset_period),
--     which it does only for a paid renewal invoice.
-- Every other event just records the latest Stripe status.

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
    remaining_credits = case
      when public.sahra_voice_entitlements.plan is distinct from excluded.plan or p_reset_period
        then public.sahra_plan_credits(excluded.plan)
      else public.sahra_voice_entitlements.remaining_credits
    end,
    period_start = case
      when public.sahra_voice_entitlements.plan is distinct from excluded.plan or p_reset_period
        then now()
      else public.sahra_voice_entitlements.period_start
    end,
    plan = excluded.plan,
    stripe_customer_id = coalesce(excluded.stripe_customer_id, public.sahra_voice_entitlements.stripe_customer_id),
    stripe_subscription_id = excluded.stripe_subscription_id,
    subscription_status = excluded.subscription_status,
    updated_at = now();
end;
$$;

revoke all on function public.sahra_apply_subscription(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.sahra_apply_subscription(uuid, text, text, text, text, boolean) to service_role;
