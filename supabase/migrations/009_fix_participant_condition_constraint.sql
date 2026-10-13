-- Repair databases where migration 008 created the new participant RPC but
-- left the legacy three-condition constraint in place.

alter table public.participants
  drop constraint if exists participants_condition_check;

-- Preserve any records created under the prototype assignment scheme.
update public.participants
set condition = case
  when condition = 'question_led' then 'inquiry'
  when condition in ('directive', 'supportive') then 'conclusion'
  else condition
end
where condition in ('question_led', 'directive', 'supportive');

-- Participants remain unassigned until their Version 0 evaluation completes.
alter table public.participants
  alter column condition drop not null;

alter table public.participants
  add constraint participants_condition_check
  check (condition is null or condition in ('inquiry', 'conclusion'));

create or replace function public.create_experiment_participant(
  p_session_token_hash text, p_role text, p_interface_language text,
  p_consent_at timestamptz, p_user_agent text, p_age_group text,
  p_prior_venture_experience text, p_prior_ai_use text
) returns table(participant_id uuid, short_code text)
language plpgsql security definer set search_path = public as $$
declare new_id uuid := gen_random_uuid(); new_code text;
begin
  new_code := upper(substr(replace(new_id::text, '-', ''), 1, 6));
  insert into public.participants(
    id, short_code, session_token_hash, condition, role, interface_language,
    consent_at, user_agent, age_group, prior_venture_experience, prior_ai_use, device_type
  ) values (
    new_id, new_code, p_session_token_hash, null, trim(p_role), p_interface_language,
    p_consent_at, p_user_agent, trim(p_age_group), trim(p_prior_venture_experience), trim(p_prior_ai_use),
    case when coalesce(p_user_agent, '') ~* '(mobile|android|iphone|ipad)' then 'mobile' else 'desktop' end
  );
  return query select new_id, new_code;
end $$;

revoke all on function public.create_experiment_participant(text,text,text,timestamptz,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.create_experiment_participant(text,text,text,timestamptz,text,text,text,text)
  to service_role;

notify pgrst, 'reload schema';
