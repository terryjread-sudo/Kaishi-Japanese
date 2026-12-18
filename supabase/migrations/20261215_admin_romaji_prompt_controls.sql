-- Owner-only controls for inspecting and re-enabling a learner's daily Romaji prompt.

create or replace function public.get_kaishi_admin_romaji_prompt_status(
  p_user_id uuid,
  p_day text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  stored_date text;
begin
  if not public.is_app_admin() then raise exception 'Owner access required.'; end if;
  select payload #>> '{meta,romajiQuizPromptDate}' into stored_date
  from public.user_progress
  where user_id = p_user_id;
  return jsonb_build_object('user_id',p_user_id,'day',p_day,'prompt_date',stored_date,'dismissed_today',stored_date=p_day,'has_progress',stored_date is not null);
end;
$$;

create or replace function public.reenable_kaishi_admin_romaji_prompt(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_app_admin() then raise exception 'Owner access required.'; end if;
  update public.user_progress
  set payload = jsonb_set(payload #- '{meta,romajiQuizPromptDate}', '{meta,romajiQuizPromptReenabledAt}', to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint), true), revision = revision + 1, updated_at = now()
  where user_id = p_user_id;
  return jsonb_build_object('user_id',p_user_id,'reenabled',found);
end;
$$;

revoke all on function public.get_kaishi_admin_romaji_prompt_status(uuid,text), public.reenable_kaishi_admin_romaji_prompt(uuid) from public;
grant execute on function public.get_kaishi_admin_romaji_prompt_status(uuid,text), public.reenable_kaishi_admin_romaji_prompt(uuid) to authenticated;
