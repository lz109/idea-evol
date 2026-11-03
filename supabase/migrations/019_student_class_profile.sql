-- Student-class variant: collect only prior venture experience and a
-- self-rated coding level. Existing Info Day participant creation remains
-- available so this additive migration does not break the main experience.

alter table public.participants
  add column if not exists coding_level smallint;

alter table public.participants
  drop constraint if exists participants_coding_level_check;
alter table public.participants
  add constraint participants_coding_level_check
  check (coding_level is null or coding_level between 1 and 5);

create or replace function public.create_class_participant(
  p_session_token_hash text,
  p_interface_language text,
  p_consent_at timestamptz,
  p_user_agent text,
  p_prior_venture_experience text,
  p_coding_level smallint
) returns table(participant_id uuid, short_code text)
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid := gen_random_uuid();
  new_code text;
begin
  if p_interface_language not in ('zh-Hans', 'en', 'zh-Hant') then
    raise exception 'invalid interface language';
  end if;
  if p_prior_venture_experience not in ('沒有', '有一些', '有較多經驗') then
    raise exception 'invalid venture experience';
  end if;
  if p_coding_level is null or p_coding_level not between 1 and 5 then
    raise exception 'invalid coding level';
  end if;

  new_code := upper(substr(replace(new_id::text, '-', ''), 1, 6));
  insert into public.participants(
    id, short_code, session_token_hash, condition, role, interface_language,
    consent_at, user_agent, prior_venture_experience, coding_level, device_type
  ) values (
    new_id, new_code, p_session_token_hash, null, '學生', p_interface_language,
    p_consent_at, p_user_agent, p_prior_venture_experience, p_coding_level,
    case when coalesce(p_user_agent, '') ~* '(mobile|android|iphone|ipad)' then 'mobile' else 'desktop' end
  );

  return query select new_id, new_code;
end $$;

create or replace view public.admin_class_profiles as
select id as participant_id, coding_level
from public.participants;

revoke all on function public.create_class_participant(
  text, text, timestamptz, text, text, smallint
) from public, anon, authenticated;
grant execute on function public.create_class_participant(
  text, text, timestamptz, text, text, smallint
) to service_role;
revoke all on public.admin_class_profiles from public, anon, authenticated;
grant select on public.admin_class_profiles to service_role;

notify pgrst, 'reload schema';
