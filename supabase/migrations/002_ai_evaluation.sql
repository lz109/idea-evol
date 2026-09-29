-- AI evaluation pipeline. Run after 001_initial.sql.
-- Existing completed prototype rows remain readable; new rows are reserved before the AI call.

alter table public.submissions alter column category drop not null;
alter table public.submissions alter column score drop not null;
alter table public.submissions alter column clarity drop not null;
alter table public.submissions alter column relevance drop not null;
alter table public.submissions alter column feasibility drop not null;
alter table public.submissions alter column feedback_strength drop not null;
alter table public.submissions alter column feedback_focus drop not null;
alter table public.submissions alter column rubric_version drop not null;
alter table public.submissions alter column prompt_version drop not null;
alter table public.submissions alter column model_name drop not null;
alter table public.submissions alter column rubric_version drop default;
alter table public.submissions alter column prompt_version drop default;
alter table public.submissions alter column model_name drop default;

alter table public.submissions
  add column if not exists evaluation_status text not null default 'completed'
    check (evaluation_status in ('evaluating', 'completed', 'failed')),
  add column if not exists evaluation_error text,
  add column if not exists scoring_response_id text,
  add column if not exists feedback_response_id text,
  add column if not exists ai_input_tokens integer,
  add column if not exists ai_output_tokens integer,
  add column if not exists ai_latency_ms integer,
  add column if not exists evaluation_updated_at timestamptz not null default now();

create or replace function public.start_pitch_submission(
  p_participant_id uuid, p_session_token_hash text, p_round smallint,
  p_problem_text text, p_solution_text text, p_started_at timestamptz, p_interface_language text
) returns table(
  submission_id uuid,
  should_evaluate boolean,
  evaluation_status text,
  participant_condition text,
  problem_text text,
  solution_text text,
  interface_language text,
  score smallint,
  clarity smallint,
  relevance smallint,
  feasibility smallint,
  feedback_strength text,
  feedback_focus text,
  rubric_version text,
  prompt_version text,
  model_name text
)
language plpgsql security definer set search_path = public as $$
declare
  participant_row public.participants%rowtype;
  submission_row public.submissions%rowtype;
  new_submission_id uuid := gen_random_uuid();
begin
  if p_round not in (1, 2) then raise exception 'invalid round'; end if;
  if char_length(trim(p_problem_text)) not between 1 and 1000 or char_length(trim(p_solution_text)) not between 1 and 1000 then
    raise exception 'problem and solution are required';
  end if;

  select pr.* into participant_row
    from public.participants pr
    where pr.id = p_participant_id and pr.session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;

  perform pg_advisory_xact_lock(hashtext(p_participant_id::text || ':' || p_round::text));

  if p_round = 2 and not exists (
    select 1 from public.submissions s
    where s.participant_id = p_participant_id and s.round = 1 and s.evaluation_status = 'completed'
  ) then
    raise exception 'completed round 1 required';
  end if;

  select s.* into submission_row
    from public.submissions s
    where s.participant_id = p_participant_id and s.round = p_round;

  if found then
    if submission_row.evaluation_status = 'completed' then
      return query select submission_row.id, false, submission_row.evaluation_status,
        participant_row.condition, submission_row.problem_text, submission_row.solution_text,
        coalesce(submission_row.interface_language, participant_row.interface_language),
        submission_row.score, submission_row.clarity, submission_row.relevance, submission_row.feasibility,
        submission_row.feedback_strength, submission_row.feedback_focus, submission_row.rubric_version,
        submission_row.prompt_version, submission_row.model_name;
      return;
    end if;

    if submission_row.evaluation_status = 'evaluating'
      and submission_row.evaluation_updated_at > now() - interval '2 minutes' then
      return query select submission_row.id, false, submission_row.evaluation_status,
        participant_row.condition, submission_row.problem_text, submission_row.solution_text,
        coalesce(submission_row.interface_language, participant_row.interface_language),
        submission_row.score, submission_row.clarity, submission_row.relevance, submission_row.feasibility,
        submission_row.feedback_strength, submission_row.feedback_focus, submission_row.rubric_version,
        submission_row.prompt_version, submission_row.model_name;
      return;
    end if;

    update public.submissions s
      set evaluation_status = 'evaluating', evaluation_error = null, evaluation_updated_at = now()
      where s.id = submission_row.id
      returning s.* into submission_row;
    return query select submission_row.id, true, submission_row.evaluation_status,
      participant_row.condition, submission_row.problem_text, submission_row.solution_text,
      coalesce(submission_row.interface_language, participant_row.interface_language),
      submission_row.score, submission_row.clarity, submission_row.relevance, submission_row.feasibility,
      submission_row.feedback_strength, submission_row.feedback_focus, submission_row.rubric_version,
      submission_row.prompt_version, submission_row.model_name;
    return;
  end if;

  insert into public.submissions(
    id, participant_id, round, problem_text, solution_text, interface_language,
    started_at, evaluation_status, evaluation_updated_at
  ) values (
    new_submission_id, p_participant_id, p_round, trim(p_problem_text), trim(p_solution_text),
    coalesce(nullif(p_interface_language, ''), participant_row.interface_language),
    p_started_at, 'evaluating', now()
  ) returning * into submission_row;

  return query select submission_row.id, true, submission_row.evaluation_status,
    participant_row.condition, submission_row.problem_text, submission_row.solution_text,
    coalesce(submission_row.interface_language, participant_row.interface_language),
    submission_row.score, submission_row.clarity, submission_row.relevance, submission_row.feasibility,
    submission_row.feedback_strength, submission_row.feedback_focus, submission_row.rubric_version,
    submission_row.prompt_version, submission_row.model_name;
end $$;

create or replace function public.complete_pitch_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid,
  p_category text, p_score smallint, p_clarity smallint, p_relevance smallint, p_feasibility smallint,
  p_feedback_strength text, p_feedback_focus text,
  p_rubric_version text, p_prompt_version text, p_model_name text,
  p_scoring_response_id text, p_feedback_response_id text,
  p_input_tokens integer, p_output_tokens integer, p_ai_latency_ms integer
) returns table(
  submission_id uuid, evaluation_status text, score smallint, clarity smallint,
  relevance smallint, feasibility smallint, feedback_strength text, feedback_focus text,
  rubric_version text, prompt_version text, model_name text
)
language plpgsql security definer set search_path = public as $$
declare submission_row public.submissions%rowtype;
begin
  if not exists (
    select 1 from public.participants
    where id = p_participant_id and session_token_hash = p_session_token_hash
  ) then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if p_score not between 0 and 100 or p_clarity not between 0 and 100
    or p_relevance not between 0 and 100 or p_feasibility not between 0 and 100 then
    raise exception 'invalid score';
  end if;
  if p_category not in ('教育與校園', '環境與永續', '健康與生活', '社區與共融', '創新服務') then
    raise exception 'invalid category';
  end if;

  update public.submissions s set
    category = p_category,
    score = p_score,
    clarity = p_clarity,
    relevance = p_relevance,
    feasibility = p_feasibility,
    feedback_strength = p_feedback_strength,
    feedback_focus = p_feedback_focus,
    rubric_version = p_rubric_version,
    prompt_version = p_prompt_version,
    model_name = p_model_name,
    scoring_response_id = p_scoring_response_id,
    feedback_response_id = p_feedback_response_id,
    ai_input_tokens = p_input_tokens,
    ai_output_tokens = p_output_tokens,
    ai_latency_ms = p_ai_latency_ms,
    evaluation_status = 'completed',
    evaluation_error = null,
    evaluation_updated_at = now(),
    feedback_shown_at = now()
  where s.id = p_submission_id and s.participant_id = p_participant_id
  returning s.* into submission_row;
  if not found then raise exception 'submission not found'; end if;

  return query select submission_row.id, submission_row.evaluation_status,
    submission_row.score, submission_row.clarity, submission_row.relevance, submission_row.feasibility,
    submission_row.feedback_strength, submission_row.feedback_focus, submission_row.rubric_version,
    submission_row.prompt_version, submission_row.model_name;
end $$;

create or replace function public.fail_pitch_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid, p_error_message text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.participants
    where id = p_participant_id and session_token_hash = p_session_token_hash
  ) then raise exception 'invalid participant session' using errcode = '28000'; end if;

  update public.submissions set
    evaluation_status = 'failed',
    evaluation_error = left(coalesce(p_error_message, 'AI evaluation failed'), 500),
    evaluation_updated_at = now()
  where id = p_submission_id and participant_id = p_participant_id and evaluation_status <> 'completed';
end $$;

create or replace function public.record_round2_decision(p_participant_id uuid, p_session_token_hash text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash) then
    raise exception 'invalid participant session' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.submissions
    where participant_id = p_participant_id and round = 1 and evaluation_status = 'completed'
  ) then raise exception 'completed round 1 required'; end if;
  insert into public.round2_decisions(participant_id, status) values (p_participant_id, p_status)
    on conflict (participant_id) do update set status = excluded.status, decided_at = now();
end $$;

create or replace view public.leaderboard_public as
select ranked.short_code, ranked.category, ranked.pitch_preview, ranked.score, ranked.submitted_at,
  ranked.problem_text, ranked.solution_text, ranked.round
from (
  select distinct on (s.participant_id)
    p.short_code, s.category,
    left(regexp_replace(s.problem_text, '\s+', ' ', 'g'), 80) as pitch_preview,
    s.score, s.submitted_at, s.problem_text, s.solution_text, s.round
  from public.submissions s join public.participants p on p.id = s.participant_id
  where s.evaluation_status = 'completed'
  order by s.participant_id, s.score desc, s.submitted_at asc
) ranked
order by ranked.score desc, ranked.submitted_at asc;

create or replace view public.admin_export as
select p.id participant_id, p.short_code, p.condition, p.role, p.interface_language participant_language,
  p.consent_at, p.created_at participant_created_at, d.status round2_decision, d.decided_at,
  s.id submission_id, s.round, s.problem_text, s.solution_text, s.category, s.score, s.clarity,
  s.relevance, s.feasibility, s.feedback_strength, s.feedback_focus, s.rubric_version,
  s.prompt_version, s.model_name, s.started_at, s.submitted_at, s.feedback_shown_at,
  s.evaluation_status, s.evaluation_error, s.scoring_response_id, s.feedback_response_id,
  s.ai_input_tokens, s.ai_output_tokens, s.ai_latency_ms, s.evaluation_updated_at
from public.participants p left join public.round2_decisions d on d.participant_id = p.id
left join public.submissions s on s.participant_id = p.id;

create or replace function public.admin_dashboard_stats()
returns jsonb language sql security definer set search_path = public as $$
select jsonb_build_object(
  'participants', (select count(*) from participants),
  'round1Submissions', (select count(*) from submissions where round = 1 and evaluation_status = 'completed'),
  'round2Submissions', (select count(*) from submissions where round = 2 and evaluation_status = 'completed'),
  'skippedRound2', (select count(*) from round2_decisions where status = 'skipped'),
  'averageRound1Score', (select round(avg(score), 1) from submissions where round = 1 and evaluation_status = 'completed'),
  'averageRound2Score', (select round(avg(score), 1) from submissions where round = 2 and evaluation_status = 'completed'),
  'conditions', (select coalesce(jsonb_object_agg(condition, n), '{}'::jsonb) from (select condition, count(*) n from participants group by condition) x)
) $$;

revoke all on function public.start_pitch_submission(uuid,text,smallint,text,text,timestamptz,text) from public, anon, authenticated;
revoke all on function public.complete_pitch_submission(uuid,text,uuid,text,smallint,smallint,smallint,smallint,text,text,text,text,text,text,text,integer,integer,integer) from public, anon, authenticated;
revoke all on function public.fail_pitch_submission(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.start_pitch_submission(uuid,text,smallint,text,text,timestamptz,text) to service_role;
grant execute on function public.complete_pitch_submission(uuid,text,uuid,text,smallint,smallint,smallint,smallint,text,text,text,text,text,text,text,integer,integer,integer) to service_role;
grant execute on function public.fail_pitch_submission(uuid,text,uuid,text) to service_role;
