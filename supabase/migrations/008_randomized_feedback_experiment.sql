-- Randomized feedback experiment described in the intervention specification.
-- Run after 006_pitch_250_limit.sql. Migration 007 is legacy-compatible but
-- is not required by this experiment flow.

alter table public.participants drop constraint if exists participants_condition_check;
update public.participants set condition = case
  when condition = 'question_led' then 'inquiry'
  when condition in ('directive', 'supportive') then 'conclusion'
  else condition
end
where condition in ('question_led', 'directive', 'supportive');
alter table public.participants alter column condition drop not null;
alter table public.participants add constraint participants_condition_check
  check (condition is null or condition in ('inquiry', 'conclusion'));

alter table public.participants
  add column if not exists consent_version text not null default 'intervention-v1',
  add column if not exists age_group text,
  add column if not exists prior_venture_experience text,
  add column if not exists prior_ai_use text,
  add column if not exists randomization_block integer,
  add column if not exists revision_taken boolean,
  add column if not exists decision_at timestamptz,
  add column if not exists decision_latency_ms integer,
  add column if not exists final_idea_text text,
  add column if not exists score_total_final smallint check (score_total_final between 0 and 100),
  add column if not exists completion_status text not null default 'started',
  add column if not exists device_type text,
  add column if not exists load_errors integer not null default 0,
  add column if not exists retries integer not null default 0;

alter table public.submissions
  add column if not exists word_count integer,
  add column if not exists edit_events integer not null default 0,
  add column if not exists problem_user_score smallint,
  add column if not exists need_significance_score smallint,
  add column if not exists problem_solution_fit_score smallint,
  add column if not exists value_mechanism_score smallint,
  add column if not exists testability_score smallint,
  add column if not exists dimension_scores jsonb,
  add column if not exists neutral_summary text,
  add column if not exists priority_concerns jsonb,
  add column if not exists inquiry_text jsonb,
  add column if not exists conclusion_text jsonb,
  add column if not exists word_counts jsonb,
  add column if not exists generation_metadata jsonb,
  add column if not exists displayed_feedback jsonb,
  add column if not exists score_satisfaction smallint check (score_satisfaction between 1 and 7),
  add column if not exists pre_feedback_revision_intention smallint check (pre_feedback_revision_intention between 1 and 7),
  add column if not exists score_viewed_at timestamptz,
  add column if not exists feedback_rendered_at timestamptz;

create table if not exists public.post_surveys (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  helpfulness smallint not null check (helpfulness between 1 and 7),
  ownership smallint not null check (ownership between 1 and 7),
  autonomy smallint not null check (autonomy between 1 and 7),
  confidence smallint not null check (confidence between 1 and 7),
  threat smallint not null check (threat between 1 and 7),
  perceived_actionability smallint not null check (perceived_actionability between 1 and 7),
  intention_to_test smallint not null check (intention_to_test between 1 and 7),
  submitted_at timestamptz not null default now()
);

create table if not exists public.experiment_events (
  id bigint generated always as identity primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  event_name text not null,
  event_data jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists experiment_events_participant_idx
  on public.experiment_events(participant_id, occurred_at);
alter table public.post_surveys enable row level security;
alter table public.experiment_events enable row level security;
revoke all on public.post_surveys, public.experiment_events from anon, authenticated;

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

create or replace function public.complete_experiment_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid,
  p_category text, p_score smallint,
  p_problem_user_score smallint, p_need_significance_score smallint,
  p_problem_solution_fit_score smallint, p_value_mechanism_score smallint,
  p_testability_score smallint, p_dimension_scores jsonb,
  p_neutral_summary text, p_priority_concerns jsonb,
  p_inquiry_text jsonb, p_conclusion_text jsonb, p_word_counts jsonb,
  p_generation_metadata jsonb, p_word_count integer, p_edit_events integer,
  p_rubric_version text, p_prompt_version text, p_model_name text,
  p_scoring_response_id text, p_input_tokens integer, p_output_tokens integer,
  p_ai_latency_ms integer
) returns table(
  submission_id uuid, evaluation_status text, score smallint,
  dimension_scores jsonb, neutral_summary text, rubric_version text, prompt_version text, model_name text
)
language plpgsql security definer set search_path = public as $$
declare submission_row public.submissions%rowtype;
begin
  if not exists (select 1 from public.participants p where p.id = p_participant_id and p.session_token_hash = p_session_token_hash)
    then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if exists (select 1 from public.submissions s where s.id = p_submission_id and s.round = 2)
    and not exists (select 1 from public.participants p where p.id = p_participant_id and p.revision_taken is true)
    then raise exception 'revision was not selected'; end if;
  if p_problem_user_score not in (0,5,10,15,20)
    or p_need_significance_score not in (0,5,10,15,20)
    or p_problem_solution_fit_score not in (0,5,10,15,20)
    or p_value_mechanism_score not in (0,5,10,15,20)
    or p_testability_score not in (0,5,10,15,20)
    or p_score <> p_problem_user_score + p_need_significance_score + p_problem_solution_fit_score + p_value_mechanism_score + p_testability_score
    then raise exception 'invalid locked rubric scores'; end if;

  update public.submissions s set
    category = p_category, score = p_score,
    clarity = p_problem_user_score * 5,
    relevance = round(((p_need_significance_score + p_problem_solution_fit_score) / 2.0) * 5),
    feasibility = round(((p_value_mechanism_score + p_testability_score) / 2.0) * 5),
    feedback_strength = p_neutral_summary,
    feedback_focus = '',
    problem_user_score = p_problem_user_score,
    need_significance_score = p_need_significance_score,
    problem_solution_fit_score = p_problem_solution_fit_score,
    value_mechanism_score = p_value_mechanism_score,
    testability_score = p_testability_score,
    dimension_scores = p_dimension_scores,
    neutral_summary = p_neutral_summary,
    priority_concerns = p_priority_concerns,
    inquiry_text = p_inquiry_text,
    conclusion_text = p_conclusion_text,
    word_counts = p_word_counts,
    generation_metadata = p_generation_metadata,
    word_count = p_word_count,
    edit_events = greatest(0, coalesce(p_edit_events, 0)),
    rubric_version = p_rubric_version, prompt_version = p_prompt_version,
    model_name = p_model_name, scoring_response_id = p_scoring_response_id,
    feedback_response_id = null, ai_input_tokens = p_input_tokens,
    ai_output_tokens = p_output_tokens, ai_latency_ms = p_ai_latency_ms,
    evaluation_status = 'completed', evaluation_error = null,
    submitted_at = now(), evaluation_updated_at = now()
  where s.id = p_submission_id and s.participant_id = p_participant_id
    and s.evaluation_status = 'evaluating'
  returning s.* into submission_row;
  if not found then raise exception 'submission is not available for completion'; end if;

  if submission_row.round = 2 then
    update public.participants set final_idea_text = submission_row.pitch_text,
      score_total_final = p_score, completion_status = 'completed'
    where id = p_participant_id;
  end if;

  return query select submission_row.id, submission_row.evaluation_status,
    submission_row.score, submission_row.dimension_scores, submission_row.neutral_summary, submission_row.rubric_version,
    submission_row.prompt_version, submission_row.model_name;
end $$;

create or replace function public.get_experiment_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid
) returns table(
  submission_id uuid, evaluation_status text, score smallint,
  dimension_scores jsonb, neutral_summary text, rubric_version text, prompt_version text, model_name text
)
language sql security definer set search_path = public as $$
  select s.id, s.evaluation_status, s.score, s.dimension_scores, s.neutral_summary,
    s.rubric_version, s.prompt_version, s.model_name
  from public.submissions s join public.participants p on p.id = s.participant_id
  where p.id = p_participant_id and p.session_token_hash = p_session_token_hash
    and s.id = p_submission_id;
$$;

create or replace function public.submit_score_measures_and_assign(
  p_participant_id uuid, p_session_token_hash text,
  p_score_satisfaction smallint, p_revision_intention smallint
) returns table(condition text, neutral_summary text, feedback_heading text, displayed_feedback jsonb)
language plpgsql security definer set search_path = public as $$
declare p public.participants%rowtype; s public.submissions%rowtype;
  chosen text; chosen_feedback jsonb; block_number integer;
begin
  select * into p from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;
  select * into s from public.submissions where participant_id = p_participant_id and round = 1 and evaluation_status = 'completed';
  if not found then raise exception 'completed version 0 required'; end if;
  if p_score_satisfaction not between 1 and 7 or p_revision_intention not between 1 and 7 then raise exception 'both measures must be 1-7'; end if;

  perform pg_advisory_xact_lock(hashtext('feedback:' || p.role));
  if p.condition is null then
    select condition_name into chosen from (
      select c.condition_name, count(x.id) n
      from (values ('inquiry'), ('conclusion')) c(condition_name)
      left join public.participants x on x.condition = c.condition_name and x.role = p.role
      group by c.condition_name order by n asc, random() limit 1
    ) balanced;
    select floor(count(*) / 2.0)::integer + 1 into block_number
      from public.participants participant_count
      where participant_count.role = p.role and participant_count.condition is not null;
    update public.participants set condition = chosen, randomization_block = block_number where id = p_participant_id;
  else chosen := p.condition; end if;

  chosen_feedback := case when chosen = 'inquiry' then s.inquiry_text else s.conclusion_text end;
  update public.submissions set score_satisfaction = coalesce(score_satisfaction, p_score_satisfaction),
    pre_feedback_revision_intention = coalesce(pre_feedback_revision_intention, p_revision_intention),
    score_viewed_at = coalesce(score_viewed_at, now()), displayed_feedback = chosen_feedback,
    feedback_focus = coalesce((select string_agg(value, E'\n') from jsonb_array_elements_text(chosen_feedback)), ''),
    feedback_rendered_at = coalesce(feedback_rendered_at, now()), feedback_shown_at = coalesce(feedback_shown_at, now())
  where id = s.id;
  return query select chosen, s.neutral_summary,
    case when chosen = 'inquiry' then 'Questions to consider' else 'Areas to strengthen' end,
    chosen_feedback;
end $$;

create or replace function public.assign_feedback_condition(
  p_participant_id uuid, p_session_token_hash text
) returns table(condition text, neutral_summary text, feedback_heading text, displayed_feedback jsonb)
language plpgsql security definer set search_path = public as $$
declare p public.participants%rowtype; s public.submissions%rowtype;
  chosen text; chosen_feedback jsonb; block_number integer;
begin
  select * into p from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;
  select * into s from public.submissions where participant_id = p_participant_id and round = 1 and evaluation_status = 'completed';
  if not found then raise exception 'completed version 0 required'; end if;

  perform pg_advisory_xact_lock(hashtext('feedback:' || p.role));
  if p.condition is null then
    select condition_name into chosen from (
      select c.condition_name, count(x.id) n
      from (values ('inquiry'), ('conclusion')) c(condition_name)
      left join public.participants x on x.condition = c.condition_name and x.role = p.role
      group by c.condition_name order by n asc, random() limit 1
    ) balanced;
    select floor(count(*) / 2.0)::integer + 1 into block_number
      from public.participants participant_count
      where participant_count.role = p.role and participant_count.condition is not null;
    update public.participants set condition = chosen, randomization_block = block_number where id = p_participant_id;
  else chosen := p.condition; end if;

  chosen_feedback := case when chosen = 'inquiry' then s.inquiry_text else s.conclusion_text end;
  update public.submissions set score_viewed_at = coalesce(score_viewed_at, now()),
    displayed_feedback = chosen_feedback,
    feedback_focus = coalesce((select string_agg(value, E'\n') from jsonb_array_elements_text(chosen_feedback)), ''),
    feedback_rendered_at = coalesce(feedback_rendered_at, now()), feedback_shown_at = coalesce(feedback_shown_at, now())
  where id = s.id;
  return query select chosen, s.neutral_summary,
    case when chosen = 'inquiry' then 'Questions to consider' else 'Areas to strengthen' end,
    chosen_feedback;
end $$;

create or replace function public.record_final_decision(
  p_participant_id uuid, p_session_token_hash text, p_revision_taken boolean,
  p_decision_latency_ms integer
) returns void language plpgsql security definer set search_path = public as $$
declare v0 public.submissions%rowtype;
begin
  if not exists (select 1 from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash)
    then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if exists (select 1 from public.participants where id = p_participant_id and revision_taken is not null) then
    if exists (select 1 from public.participants where id = p_participant_id and revision_taken = p_revision_taken) then return; end if;
    raise exception 'revision decision is already final';
  end if;
  select * into v0 from public.submissions where participant_id = p_participant_id and round = 1 and evaluation_status = 'completed';
  if not found or v0.feedback_rendered_at is null then raise exception 'feedback must be rendered first'; end if;
  insert into public.round2_decisions(participant_id, status)
    values (p_participant_id, case when p_revision_taken then 'continued' else 'skipped' end)
    on conflict (participant_id) do update set status = excluded.status, decided_at = now();
  update public.participants set revision_taken = p_revision_taken, decision_at = now(),
    decision_latency_ms = greatest(0, coalesce(p_decision_latency_ms, 0)),
    final_idea_text = case when p_revision_taken then final_idea_text else v0.pitch_text end,
    score_total_final = case when p_revision_taken then score_total_final else v0.score end,
    completion_status = case when p_revision_taken then 'revision_pending' else 'completed' end
  where id = p_participant_id;
end $$;

create or replace function public.submit_post_survey(
  p_participant_id uuid, p_session_token_hash text,
  p_helpfulness smallint, p_ownership smallint, p_autonomy smallint,
  p_confidence smallint, p_threat smallint, p_actionability smallint,
  p_intention_to_test smallint
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash and final_idea_text is not null)
    then raise exception 'final idea required' using errcode = '28000'; end if;
  insert into public.post_surveys(participant_id, helpfulness, ownership, autonomy, confidence, threat, perceived_actionability, intention_to_test)
  values (p_participant_id, p_helpfulness, p_ownership, p_autonomy, p_confidence, p_threat, p_actionability, p_intention_to_test)
  on conflict (participant_id) do update set helpfulness=excluded.helpfulness, ownership=excluded.ownership,
    autonomy=excluded.autonomy, confidence=excluded.confidence, threat=excluded.threat,
    perceived_actionability=excluded.perceived_actionability, intention_to_test=excluded.intention_to_test,
    submitted_at=now();
  update public.participants set completion_status = 'completed' where id = p_participant_id;
end $$;

create or replace function public.record_experiment_event(
  p_participant_id uuid, p_session_token_hash text, p_event_name text, p_event_data jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash)
    then raise exception 'invalid participant session' using errcode = '28000'; end if;
  insert into public.experiment_events(participant_id, event_name, event_data)
    values (p_participant_id, left(trim(p_event_name), 80), coalesce(p_event_data, '{}'::jsonb));
  if p_event_name = 'load_error' then update public.participants set load_errors = load_errors + 1 where id = p_participant_id; end if;
  if p_event_name = 'generation_retried' then update public.participants set retries = retries + 1 where id = p_participant_id; end if;
end $$;

-- PostgreSQL cannot use CREATE OR REPLACE when existing view columns are
-- reordered. This drops only the derived admin view, never the source data,
-- and recreates it immediately with the experiment export schema below.
drop view if exists public.admin_export;
create view public.admin_export as
select p.id participant_id, p.short_code, p.consent_version, p.condition, p.randomization_block, p.role,
  p.age_group, p.prior_venture_experience, p.prior_ai_use,
  p.interface_language participant_language, p.consent_at, p.created_at participant_created_at,
  p.revision_taken, p.decision_at, p.decision_latency_ms, p.final_idea_text,
  p.score_total_final, p.completion_status, p.device_type, p.load_errors, p.retries,
  d.status round2_decision, d.decided_at,
  s.id submission_id, s.round, s.pitch_text, s.word_count, s.edit_events,
  s.category, s.score, s.problem_user_score, s.need_significance_score,
  s.problem_solution_fit_score, s.value_mechanism_score, s.testability_score,
  s.dimension_scores, s.neutral_summary, s.priority_concerns, s.inquiry_text,
  s.conclusion_text, s.displayed_feedback, s.score_satisfaction,
  s.pre_feedback_revision_intention, s.started_at, s.submitted_at,
  s.score_viewed_at, s.feedback_rendered_at, s.rubric_version, s.prompt_version,
  s.model_name, s.evaluation_status, s.evaluation_error, s.scoring_response_id,
  s.feedback_response_id, s.evaluation_updated_at, s.generation_metadata, s.word_counts,
  s.ai_input_tokens, s.ai_output_tokens, s.ai_latency_ms,
  ps.helpfulness, ps.ownership, ps.autonomy, ps.confidence, ps.threat,
  ps.perceived_actionability, ps.intention_to_test, ps.submitted_at post_survey_submitted_at,
  ev.events experiment_events
from public.participants p
left join public.round2_decisions d on d.participant_id = p.id
left join public.submissions s on s.participant_id = p.id
left join public.post_surveys ps on ps.participant_id = p.id
left join lateral (
  select jsonb_agg(jsonb_build_object('name', e.event_name, 'data', e.event_data, 'at', e.occurred_at) order by e.occurred_at) events
  from public.experiment_events e where e.participant_id = p.id
) ev on true;

create or replace function public.admin_dashboard_stats()
returns jsonb language sql security definer set search_path = public as $$
select jsonb_build_object(
  'participants', (select count(*) from participants),
  'round1Submissions', (select count(*) from submissions where round = 1 and evaluation_status = 'completed'),
  'round2Submissions', (select count(*) from submissions where round = 2 and evaluation_status = 'completed'),
  'skippedRound2', (select count(*) from round2_decisions where status = 'skipped'),
  'pendingAssignment', (select count(*) from participants where condition is null),
  'averageRound1Score', (select round(avg(score), 1) from submissions where round = 1 and evaluation_status = 'completed'),
  'averageRound2Score', (select round(avg(score), 1) from submissions where round = 2 and evaluation_status = 'completed'),
  'conditions', (select coalesce(jsonb_object_agg(condition, n), '{}'::jsonb)
    from (select condition, count(*) n from participants where condition is not null group by condition) x)
) $$;

revoke all on function public.create_experiment_participant(text,text,text,timestamptz,text,text,text,text) from public, anon, authenticated;
revoke all on function public.complete_experiment_submission(uuid,text,uuid,text,smallint,smallint,smallint,smallint,smallint,smallint,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,integer,integer,text,text,text,text,integer,integer,integer) from public, anon, authenticated;
revoke all on function public.get_experiment_submission(uuid,text,uuid) from public, anon, authenticated;
revoke all on function public.submit_score_measures_and_assign(uuid,text,smallint,smallint) from public, anon, authenticated;
revoke all on function public.assign_feedback_condition(uuid,text) from public, anon, authenticated;
revoke all on function public.record_final_decision(uuid,text,boolean,integer) from public, anon, authenticated;
revoke all on function public.submit_post_survey(uuid,text,smallint,smallint,smallint,smallint,smallint,smallint,smallint) from public, anon, authenticated;
revoke all on function public.record_experiment_event(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_experiment_participant(text,text,text,timestamptz,text,text,text,text) to service_role;
grant execute on function public.complete_experiment_submission(uuid,text,uuid,text,smallint,smallint,smallint,smallint,smallint,smallint,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,integer,integer,text,text,text,text,integer,integer,integer) to service_role;
grant execute on function public.get_experiment_submission(uuid,text,uuid) to service_role;
grant execute on function public.submit_score_measures_and_assign(uuid,text,smallint,smallint) to service_role;
grant execute on function public.assign_feedback_condition(uuid,text) to service_role;
grant execute on function public.record_final_decision(uuid,text,boolean,integer) to service_role;
grant execute on function public.submit_post_survey(uuid,text,smallint,smallint,smallint,smallint,smallint,smallint,smallint) to service_role;
grant execute on function public.record_experiment_event(uuid,text,text,jsonb) to service_role;
revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
grant execute on function public.admin_dashboard_stats() to service_role;
revoke all on public.admin_export from public, anon, authenticated;
grant select on public.admin_export to service_role;

-- Make the new RPC signatures available to PostgREST immediately after the
-- migration is applied. This is safe to run again.
notify pgrst, 'reload schema';
