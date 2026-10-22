-- Five-item feedback-perception survey shown only after the participant has
-- chosen a final path (keep Version 0 or submit Version 1).

create table if not exists public.feedback_perception_surveys (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  useful smallint check (useful between 1 and 5),
  fairness smallint check (fairness between 1 and 5),
  acceptance smallint check (acceptance between 1 and 5),
  improvement_willingness smallint check (improvement_willingness between 1 and 5),
  understood smallint check (understood between 1 and 5),
  status text not null default 'shown' check (status in ('shown', 'in_progress', 'completed', 'exited')),
  shown_at timestamptz not null default now(),
  last_shown_at timestamptz not null default now(),
  display_count integer not null default 1 check (display_count >= 1),
  last_saved_at timestamptz not null default now(),
  completed_at timestamptz,
  last_exited_at timestamptz,
  exit_count integer not null default 0 check (exit_count >= 0)
);

alter table public.feedback_perception_surveys enable row level security;
revoke all on public.feedback_perception_surveys from anon, authenticated;

create or replace function public.save_feedback_perception_survey(
  p_participant_id uuid, p_session_token_hash text, p_action text,
  p_useful smallint, p_fair smallint, p_acceptance smallint,
  p_improvement_willingness smallint, p_understood smallint
) returns table(
  survey_status text, useful smallint, fair smallint, acceptance smallint,
  improvement_willingness smallint, understood smallint,
  shown_at timestamptz, completed_at timestamptz,
  last_exited_at timestamptz, exit_count integer
)
language plpgsql security definer set search_path = public as $$
declare
  answer_value smallint;
  was_completed boolean := false;
  answered_count integer;
begin
  if p_action is null or p_action not in ('shown', 'save', 'complete', 'exit') then
    raise exception 'invalid survey action';
  end if;
  if not exists (
    select 1 from public.participants p
    where p.id = p_participant_id
      and p.session_token_hash = p_session_token_hash
      and p.final_idea_text is not null
  ) or not exists (
    select 1 from public.round2_decisions d where d.participant_id = p_participant_id
  ) then
    raise exception 'final path required before survey' using errcode = '28000';
  end if;

  foreach answer_value in array array[p_useful, p_fair, p_acceptance, p_improvement_willingness, p_understood]
  loop
    if answer_value is not null and answer_value not between 1 and 5 then
      raise exception 'survey responses must be null or 1-5';
    end if;
  end loop;
  if p_action = 'complete' and (
    p_useful is null or p_fair is null or p_acceptance is null
    or p_improvement_willingness is null or p_understood is null
  ) then
    raise exception 'all survey responses are required';
  end if;

  select fps.status = 'completed' into was_completed
  from public.feedback_perception_surveys fps
  where fps.participant_id = p_participant_id;
  was_completed := coalesce(was_completed, false);

  insert into public.feedback_perception_surveys as fps (
    participant_id, useful, fairness, acceptance, improvement_willingness, understood,
    status, shown_at, last_shown_at, display_count, last_saved_at,
    completed_at, last_exited_at, exit_count
  ) values (
    p_participant_id, p_useful, p_fair, p_acceptance, p_improvement_willingness, p_understood,
    case p_action when 'complete' then 'completed' when 'exit' then 'exited' when 'save' then 'in_progress' else 'shown' end,
    now(), now(), 1, now(),
    case when p_action = 'complete' then now() else null end,
    case when p_action = 'exit' then now() else null end,
    case when p_action = 'exit' then 1 else 0 end
  )
  on conflict (participant_id) do update set
    useful = coalesce(excluded.useful, fps.useful),
    fairness = coalesce(excluded.fairness, fps.fairness),
    acceptance = coalesce(excluded.acceptance, fps.acceptance),
    improvement_willingness = coalesce(excluded.improvement_willingness, fps.improvement_willingness),
    understood = coalesce(excluded.understood, fps.understood),
    status = case
      when fps.status = 'completed' then 'completed'
      when p_action = 'complete' then 'completed'
      when p_action = 'exit' then 'exited'
      else 'in_progress'
    end,
    last_shown_at = case when p_action = 'shown' then now() else fps.last_shown_at end,
    display_count = fps.display_count + case when p_action = 'shown' then 1 else 0 end,
    last_saved_at = now(),
    completed_at = case when p_action = 'complete' then coalesce(fps.completed_at, now()) else fps.completed_at end,
    last_exited_at = case when p_action = 'exit' and fps.status <> 'completed' then now() else fps.last_exited_at end,
    exit_count = fps.exit_count + case when p_action = 'exit' and fps.status <> 'completed' then 1 else 0 end;

  answered_count :=
    case when p_useful is not null then 1 else 0 end
    + case when p_fair is not null then 1 else 0 end
    + case when p_acceptance is not null then 1 else 0 end
    + case when p_improvement_willingness is not null then 1 else 0 end
    + case when p_understood is not null then 1 else 0 end;
  if p_action in ('shown', 'exit') or (p_action = 'complete' and not was_completed) then
    insert into public.experiment_events(participant_id, event_name, event_data)
    values (
      p_participant_id,
      case p_action
        when 'shown' then 'feedback_perception_survey_shown'
        when 'complete' then 'feedback_perception_survey_completed'
        else 'feedback_perception_survey_exited'
      end,
      jsonb_build_object('answeredCount', answered_count)
    );
  end if;

  return query
  select fps.status, fps.useful, fps.fairness, fps.acceptance,
    fps.improvement_willingness, fps.understood, fps.shown_at,
    fps.completed_at, fps.last_exited_at, fps.exit_count
  from public.feedback_perception_surveys fps
  where fps.participant_id = p_participant_id;
end $$;

create or replace function public.get_feedback_perception_survey(
  p_participant_id uuid, p_session_token_hash text
) returns table(
  survey_status text, useful smallint, fair smallint, acceptance smallint,
  improvement_willingness smallint, understood smallint,
  shown_at timestamptz, completed_at timestamptz,
  last_exited_at timestamptz, exit_count integer
)
language sql security definer set search_path = public as $$
  select fps.status, fps.useful, fps.fairness, fps.acceptance,
    fps.improvement_willingness, fps.understood, fps.shown_at,
    fps.completed_at, fps.last_exited_at, fps.exit_count
  from public.feedback_perception_surveys fps
  join public.participants p on p.id = fps.participant_id
  where p.id = p_participant_id and p.session_token_hash = p_session_token_hash;
$$;

create or replace view public.admin_feedback_perception_surveys as
select participant_id, useful, fairness as fair, acceptance,
  improvement_willingness, understood, status as feedback_survey_status,
  shown_at as feedback_survey_shown_at, last_shown_at as feedback_survey_last_shown_at,
  display_count as feedback_survey_display_count, last_saved_at as feedback_survey_last_saved_at,
  completed_at as feedback_survey_completed_at, last_exited_at as feedback_survey_last_exited_at,
  exit_count as feedback_survey_exit_count
from public.feedback_perception_surveys;

revoke all on function public.save_feedback_perception_survey(uuid,text,text,smallint,smallint,smallint,smallint,smallint)
  from public, anon, authenticated;
revoke all on function public.get_feedback_perception_survey(uuid,text)
  from public, anon, authenticated;
grant execute on function public.save_feedback_perception_survey(uuid,text,text,smallint,smallint,smallint,smallint,smallint)
  to service_role;
grant execute on function public.get_feedback_perception_survey(uuid,text)
  to service_role;
revoke all on public.admin_feedback_perception_surveys from public, anon, authenticated;
grant select on public.admin_feedback_perception_surveys to service_role;

notify pgrst, 'reload schema';
