-- Pre-feedback measures for the student-class variant. The survey is shown
-- after Version 0 is evaluated but before its score or written feedback is
-- displayed, so the answers are not influenced by the intervention.

create table if not exists public.idea_baseline_surveys (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  idea_history text check (idea_history in ('new_today', 'thought_before_private', 'shared_before')),
  commitment smallint check (commitment between 1 and 5),
  status text not null default 'shown' check (status in ('shown', 'completed')),
  shown_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.idea_baseline_surveys enable row level security;
revoke all on public.idea_baseline_surveys from anon, authenticated;

create or replace function public.save_idea_baseline_survey(
  p_participant_id uuid,
  p_session_token_hash text,
  p_action text,
  p_idea_history text,
  p_commitment smallint
) returns table(
  survey_status text,
  idea_history text,
  commitment smallint,
  shown_at timestamptz,
  completed_at timestamptz
)
language plpgsql security definer set search_path = public as $$
begin
  if p_action is null or p_action not in ('shown', 'complete') then
    raise exception 'invalid survey action';
  end if;
  if not exists (
    select 1
    from public.participants participant_record
    join public.submissions submission_record
      on submission_record.participant_id = participant_record.id
     and submission_record.round = 1
     and submission_record.evaluation_status = 'completed'
    where participant_record.id = p_participant_id
      and participant_record.session_token_hash = p_session_token_hash
  ) then
    raise exception 'completed Version 0 required' using errcode = '28000';
  end if;
  if p_action = 'complete' and (
    p_idea_history is null
    or p_idea_history not in ('new_today', 'thought_before_private', 'shared_before')
    or p_commitment is null
    or p_commitment not between 1 and 5
  ) then
    raise exception 'both survey responses are required';
  end if;

  insert into public.idea_baseline_surveys as survey_record (
    participant_id, idea_history, commitment, status, shown_at, completed_at
  ) values (
    p_participant_id,
    p_idea_history,
    p_commitment,
    case when p_action = 'complete' then 'completed' else 'shown' end,
    now(),
    case when p_action = 'complete' then now() else null end
  )
  on conflict (participant_id) do update set
    idea_history = case when p_action = 'complete' then excluded.idea_history else survey_record.idea_history end,
    commitment = case when p_action = 'complete' then excluded.commitment else survey_record.commitment end,
    status = case when survey_record.status = 'completed' or p_action = 'complete' then 'completed' else 'shown' end,
    completed_at = case when p_action = 'complete' then coalesce(survey_record.completed_at, now()) else survey_record.completed_at end;

  return query
  select survey_record.status, survey_record.idea_history, survey_record.commitment,
    survey_record.shown_at, survey_record.completed_at
  from public.idea_baseline_surveys survey_record
  where survey_record.participant_id = p_participant_id;
end $$;

create or replace function public.get_idea_baseline_survey(
  p_participant_id uuid,
  p_session_token_hash text
) returns table(
  survey_status text,
  idea_history text,
  commitment smallint,
  shown_at timestamptz,
  completed_at timestamptz
)
language sql security definer set search_path = public as $$
  select survey_record.status, survey_record.idea_history, survey_record.commitment,
    survey_record.shown_at, survey_record.completed_at
  from public.idea_baseline_surveys survey_record
  join public.participants participant_record
    on participant_record.id = survey_record.participant_id
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash;
$$;

create or replace view public.admin_idea_baseline_surveys as
select participant_id,
  idea_history,
  commitment as initial_idea_commitment,
  status as idea_baseline_survey_status,
  shown_at as idea_baseline_survey_shown_at,
  completed_at as idea_baseline_survey_completed_at
from public.idea_baseline_surveys;

revoke all on function public.save_idea_baseline_survey(uuid,text,text,text,smallint)
  from public, anon, authenticated;
revoke all on function public.get_idea_baseline_survey(uuid,text)
  from public, anon, authenticated;
grant execute on function public.save_idea_baseline_survey(uuid,text,text,text,smallint)
  to service_role;
grant execute on function public.get_idea_baseline_survey(uuid,text)
  to service_role;
revoke all on public.admin_idea_baseline_surveys from public, anon, authenticated;
grant select on public.admin_idea_baseline_surveys to service_role;

notify pgrst, 'reload schema';
