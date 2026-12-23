-- Server-enforced voice credits for Sahra Studio.
-- Run this in Supabase SQL editor before enabling live sessions in production.

create table if not exists public.sahra_voice_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  remaining_credits integer not null default 600 check (remaining_credits >= 0),
  updated_at timestamptz not null default now()
);

alter table public.sahra_voice_entitlements enable row level security;

drop policy if exists "Learners can read their own voice balance" on public.sahra_voice_entitlements;
create policy "Learners can read their own voice balance"
  on public.sahra_voice_entitlements
  for select
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.provision_sahra_voice_credits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.sahra_voice_entitlements (user_id, remaining_credits)
  values (new.id, 600)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_sahra_auth_user_created on auth.users;
create trigger on_sahra_auth_user_created
  after insert on auth.users
  for each row execute procedure public.provision_sahra_voice_credits();

-- Backfill learners who registered before this migration.
insert into public.sahra_voice_entitlements (user_id, remaining_credits)
select id, 600 from auth.users
on conflict (user_id) do nothing;

create or replace function public.consume_sahra_voice_credits(p_seconds integer)
returns table (granted_seconds integer, remaining_credits integer)
language plpgsql
-- The entitlements table deliberately has no client UPDATE policy. The
-- narrowly-scoped, authenticated RPC performs the atomic decrement instead.
security definer
set search_path = public
as $$
declare
  next_balance integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_seconds < 1 or p_seconds > 300 then
    raise exception 'Invalid voice-credit reservation.' using errcode = '22023';
  end if;

  update public.sahra_voice_entitlements
  set remaining_credits = remaining_credits - p_seconds,
      updated_at = now()
  where user_id = auth.uid()
    and remaining_credits >= p_seconds
  returning public.sahra_voice_entitlements.remaining_credits into next_balance;

  if found then
    return query select p_seconds, next_balance;
  else
    return query select 0, coalesce((
      select entitlement.remaining_credits
      from public.sahra_voice_entitlements as entitlement
      where entitlement.user_id = auth.uid()
    ), 0);
  end if;
end;
$$;

revoke all on function public.consume_sahra_voice_credits(integer) from public;
grant execute on function public.consume_sahra_voice_credits(integer) to authenticated;
