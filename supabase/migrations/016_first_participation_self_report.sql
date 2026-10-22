-- Record whether a participant reports that this is their first attempt.
-- This is descriptive research data only: it does not block participation,
-- alter condition assignment, or affect prize eligibility.

alter table public.participants
  add column if not exists first_participation_self_report text;

alter table public.participants
  drop constraint if exists participants_first_participation_self_report_check;
alter table public.participants
  add constraint participants_first_participation_self_report_check
  check (first_participation_self_report is null
    or first_participation_self_report in ('yes', 'no', 'unsure'));

drop function if exists public.create_experiment_participant(
  text, text, text, timestamptz, text, text, text, text
);

create or replace function public.create_experiment_participant(
  p_session_token_hash text, p_role text, p_interface_language text,
  p_consent_at timestamptz, p_user_agent text, p_age_group text,
  p_prior_venture_experience text, p_prior_ai_use text,
  p_first_participation_self_report text
) returns table(participant_id uuid, short_code text)
language plpgsql security definer set search_path = public as $$
declare new_id uuid := gen_random_uuid(); new_code text;
begin
  if p_first_participation_self_report is null
    or p_first_participation_self_report not in ('yes', 'no', 'unsure') then
    raise exception 'invalid first participation response';
  end if;

  new_code := upper(substr(replace(new_id::text, '-', ''), 1, 6));
  insert into public.participants(
    id, short_code, session_token_hash, condition, role, interface_language,
    consent_at, user_agent, age_group, prior_venture_experience, prior_ai_use,
    first_participation_self_report, device_type
  ) values (
    new_id, new_code, p_session_token_hash, null, trim(p_role), p_interface_language,
    p_consent_at, p_user_agent, trim(p_age_group), trim(p_prior_venture_experience), trim(p_prior_ai_use),
    p_first_participation_self_report,
    case when coalesce(p_user_agent, '') ~* '(mobile|android|iphone|ipad)' then 'mobile' else 'desktop' end
  );
  return query select new_id, new_code;
end $$;

create or replace view public.admin_participation_history as
select id as participant_id, first_participation_self_report
from public.participants;

revoke all on function public.create_experiment_participant(
  text, text, text, timestamptz, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.create_experiment_participant(
  text, text, text, timestamptz, text, text, text, text, text
) to service_role;
revoke all on public.admin_participation_history from public, anon, authenticated;
grant select on public.admin_participation_history to service_role;

notify pgrst, 'reload schema';
