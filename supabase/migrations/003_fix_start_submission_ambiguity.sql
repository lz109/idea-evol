-- Hotfix for databases where 002_ai_evaluation.sql has already been run.
-- Qualifies submissions.evaluation_status so it cannot conflict with the
-- RETURNS TABLE output parameter of the same name.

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
  if char_length(trim(p_problem_text)) not between 1 and 2000 or char_length(trim(p_solution_text)) not between 1 and 2000 then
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

revoke all on function public.start_pitch_submission(uuid,text,smallint,text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.start_pitch_submission(uuid,text,smallint,text,text,timestamptz,text) to service_role;
