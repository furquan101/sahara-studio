-- Tie the final-transcript check to a live session the learner paid for.
-- Run after 20261020_shared_rate_limits.sql.
--
-- /api/final-transcript only checked that the caller was signed in. Sign-up
-- is free, so any account could script it as a free Gemini transcription
-- service (24 parts of up to 4.5 MB per ten minutes).
--
-- Now every part names a live session, and claim_sahra_final_transcript_part
-- accepts it only when:
--   * the session belongs to the caller (auth.uid);
--   * it arrives within 15 minutes of the session ending (or of its
--     reservation running out, if it was never finished);
--   * the session's parts stay under 16 and its bytes under the audio the
--     conversation could have produced: 16 kHz 16-bit mono (32,000 bytes a
--     second) for the time it lasted plus 30 seconds, and never more than
--     24 MB, the browser's own cap. Each part's WAV header fits in the
--     64 KB of slack.
--
-- Transcription is therefore bounded by minutes the learner actually spent.
-- Calling the function directly can only use up the caller's own allowance.

alter table public.sahra_live_sessions
  add column if not exists transcript_parts integer not null default 0,
  add column if not exists transcript_bytes bigint not null default 0;

create or replace function public.claim_sahra_final_transcript_part(p_session_id uuid, p_bytes integer)
returns table (allowed boolean, reason text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_session public.sahra_live_sessions%rowtype;
  v_end timestamptz;
  v_max_bytes bigint;
begin
  if v_user is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_bytes is null or p_bytes < 1 or p_bytes > 5 * 1024 * 1024 then
    return query select false, 'invalid_part'::text;
    return;
  end if;

  select * into v_session
  from public.sahra_live_sessions
  where id = p_session_id and user_id = v_user
  for update;

  if not found then
    -- Unknown or someone else's: the same answer, so ids cannot be probed.
    return query select false, 'unknown_session'::text;
    return;
  end if;

  v_end := coalesce(
    v_session.ended_at,
    least(now(), v_session.started_at + make_interval(secs => v_session.reserved_seconds))
  );
  if now() > v_end + interval '15 minutes' then
    return query select false, 'expired'::text;
    return;
  end if;

  v_max_bytes := least(
    24 * 1024 * 1024,
    (greatest(extract(epoch from v_end - v_session.started_at), 0) + 30) * 32000
  )::bigint + 64 * 1024;
  if v_session.transcript_parts >= 16 or v_session.transcript_bytes + p_bytes > v_max_bytes then
    return query select false, 'over_limit'::text;
    return;
  end if;

  update public.sahra_live_sessions
  set transcript_parts = transcript_parts + 1,
      transcript_bytes = transcript_bytes + p_bytes
  where id = v_session.id;

  return query select true, null::text;
end;
$$;

revoke all on function public.claim_sahra_final_transcript_part(uuid, integer) from public, anon;
grant execute on function public.claim_sahra_final_transcript_part(uuid, integer) to authenticated;
