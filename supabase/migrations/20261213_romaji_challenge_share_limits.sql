-- Atomically reserve challenge-email sends so concurrent requests cannot bypass
-- the per-account rolling 24-hour limit.
create index if not exists kaishi_email_challenge_sender_recent
  on public.kaishi_email_send_log (sent_by, created_at)
  where template_key = 'romaji_daily_challenge_share';

create or replace function public.claim_romaji_challenge_share(
  p_sender_id uuid,
  p_date date,
  p_friend_ids uuid[]
)
returns table(friend_id uuid, log_id uuid, outcome text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_friend_id uuid;
  v_existing_id uuid;
  v_log_id uuid;
  v_campaign_key text;
  v_recent_count integer;
begin
  if p_sender_id is null
    or p_date is null
    or p_date < (pg_catalog.timezone('utc', pg_catalog.now())::date - 1)
    or p_date > (pg_catalog.timezone('utc', pg_catalog.now())::date + 1)
    or p_friend_ids is null
    or pg_catalog.cardinality(p_friend_ids) < 1
    or pg_catalog.cardinality(p_friend_ids) > 5
  then
    raise exception 'Invalid challenge share claim.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_sender_id::text, 0)
  );

  v_campaign_key := 'romaji-daily:' || p_sender_id::text || ':' || p_date::text;

  for v_friend_id in
    select distinct requested.friend_id
    from pg_catalog.unnest(p_friend_ids) as requested(friend_id)
  loop
    if v_friend_id = p_sender_id then
      friend_id := v_friend_id;
      log_id := null;
      outcome := 'skipped';
      return next;
      continue;
    end if;

    select email_log.id
      into v_existing_id
      from public.kaishi_email_send_log as email_log
      where email_log.recipient_id = v_friend_id
        and email_log.template_key = 'romaji_daily_challenge_share'
        and email_log.campaign_key = v_campaign_key;

    if found then
      friend_id := v_friend_id;
      log_id := v_existing_id;
      outcome := 'already_attempted';
      return next;
      continue;
    end if;

    select pg_catalog.count(*)::integer
      into v_recent_count
      from public.kaishi_email_send_log as email_log
      where email_log.sent_by = p_sender_id
        and email_log.template_key = 'romaji_daily_challenge_share'
        and email_log.created_at >= pg_catalog.clock_timestamp() - interval '24 hours';

    if v_recent_count >= 5 then
      friend_id := v_friend_id;
      log_id := null;
      outcome := 'limit_reached';
      return next;
      continue;
    end if;

    insert into public.kaishi_email_send_log (
      recipient_id,
      sent_by,
      template_key,
      campaign_key,
      status,
      created_at
    )
    values (
      v_friend_id,
      p_sender_id,
      'romaji_daily_challenge_share',
      v_campaign_key,
      'attempting',
      pg_catalog.clock_timestamp()
    )
    returning id into v_log_id;

    friend_id := v_friend_id;
    log_id := v_log_id;
    outcome := 'claimed';
    return next;
  end loop;
end;
$$;

revoke all on function public.claim_romaji_challenge_share(uuid, date, uuid[]) from public, anon, authenticated;
grant execute on function public.claim_romaji_challenge_share(uuid, date, uuid[]) to service_role;
