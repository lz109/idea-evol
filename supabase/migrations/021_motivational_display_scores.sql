-- Preserve the four-dimension research score while showing students a
-- motivational classroom score. Substantive attempts use 60 + 0.4 * raw
-- (minimum 61); non-substantive responses retain their raw score, capped at 50.

alter table public.submissions
  add column if not exists display_score numeric(5,2)
    check (display_score between 0 and 100),
  add column if not exists substantive_submission boolean,
  add column if not exists substantive_reason text,
  add column if not exists display_score_version text;

alter table public.participants
  add column if not exists score_total_final_display numeric(5,2)
    check (score_total_final_display between 0 and 100);

-- Do not infer whether historical responses were substantive. Existing records
-- retain their original raw score and null motivational-score fields.

create or replace function public.save_motivational_display_score(
  p_participant_id uuid,
  p_session_token_hash text,
  p_submission_id uuid,
  p_display_score numeric,
  p_substantive_submission boolean,
  p_substantive_reason text,
  p_display_score_version text
) returns table(display_score numeric)
language plpgsql security definer set search_path = public as $$
declare
  submission_row public.submissions%rowtype;
  raw_score numeric;
  expected_display_score numeric;
begin
  select submission_record.* into submission_row
  from public.submissions submission_record
  join public.participants participant_record
    on participant_record.id = submission_record.participant_id
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash
    and submission_record.id = p_submission_id
    and submission_record.evaluation_status = 'completed';
  if not found then
    raise exception 'completed submission not found' using errcode = '28000';
  end if;
  if p_substantive_submission is null or nullif(trim(p_substantive_reason), '') is null then
    raise exception 'substantive classification and reason are required';
  end if;
  if p_display_score_version is distinct from 'classroom-motivational-v1' then
    raise exception 'invalid display score version';
  end if;

  raw_score := coalesce(submission_row.score_exact, submission_row.score::numeric);
  expected_display_score := case
    when p_substantive_submission then greatest(61::numeric, round(60 + 0.4 * raw_score, 2))
    else least(50::numeric, round(raw_score, 2))
  end;
  if p_display_score is null or round(p_display_score, 2) <> expected_display_score then
    raise exception 'display score does not match the prespecified transformation';
  end if;

  update public.submissions submission_record set
    display_score = expected_display_score,
    substantive_submission = p_substantive_submission,
    substantive_reason = trim(p_substantive_reason),
    display_score_version = p_display_score_version
  where submission_record.id = p_submission_id;

  if submission_row.round = 2 then
    update public.participants participant_record
    set score_total_final_display = expected_display_score
    where participant_record.id = p_participant_id;
  end if;

  return query select expected_display_score;
end $$;

create or replace function public.get_experiment_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid
) returns table(
  submission_id uuid, evaluation_status text, score numeric,
  dimension_scores jsonb, neutral_summary text, rubric_version text,
  prompt_version text, model_name text
)
language sql security definer set search_path = public as $$
  select submission_record.id, submission_record.evaluation_status,
    coalesce(submission_record.display_score, submission_record.score_exact, submission_record.score::numeric),
    submission_record.dimension_scores, submission_record.neutral_summary,
    submission_record.rubric_version,
    coalesce(submission_record.scoring_prompt_version, submission_record.prompt_version),
    submission_record.model_name
  from public.submissions submission_record
  join public.participants participant_record
    on participant_record.id = submission_record.participant_id
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash
    and submission_record.id = p_submission_id;
$$;

create or replace function public.record_final_decision(
  p_participant_id uuid, p_session_token_hash text, p_revision_taken boolean,
  p_decision_latency_ms integer
) returns void language plpgsql security definer set search_path = public as $$
declare v0 public.submissions%rowtype;
begin
  if not exists (
    select 1 from public.participants participant_record
    where participant_record.id = p_participant_id
      and participant_record.session_token_hash = p_session_token_hash
  ) then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if exists (
    select 1 from public.participants participant_record
    where participant_record.id = p_participant_id and participant_record.revision_taken is not null
  ) then
    if exists (
      select 1 from public.participants participant_record
      where participant_record.id = p_participant_id
        and participant_record.revision_taken = p_revision_taken
    ) then return; end if;
    raise exception 'revision decision is already final';
  end if;
  select submission_record.* into v0
  from public.submissions submission_record
  where submission_record.participant_id = p_participant_id
    and submission_record.round = 1
    and submission_record.evaluation_status = 'completed';
  if not found or v0.feedback_rendered_at is null then
    raise exception 'feedback must be rendered first';
  end if;
  insert into public.round2_decisions(participant_id, status)
    values (p_participant_id, case when p_revision_taken then 'continued' else 'skipped' end)
    on conflict (participant_id) do update set status = excluded.status, decided_at = now();
  update public.participants participant_record set
    revision_taken = p_revision_taken,
    decision_at = now(),
    decision_latency_ms = greatest(0, coalesce(p_decision_latency_ms, 0)),
    final_idea_text = case when p_revision_taken then participant_record.final_idea_text else v0.pitch_text end,
    score_total_final = case when p_revision_taken then participant_record.score_total_final else v0.score end,
    score_total_final_exact = case when p_revision_taken then participant_record.score_total_final_exact else coalesce(v0.score_exact, v0.score::numeric) end,
    score_total_final_display = case when p_revision_taken then participant_record.score_total_final_display else v0.display_score end,
    completion_status = case when p_revision_taken then 'revision_pending' else 'completed' end
  where participant_record.id = p_participant_id;
end $$;

create or replace function public.get_participant_email_record(
  p_participant_id uuid, p_session_token_hash text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare participant_row public.participants%rowtype;
begin
  select participant_record.* into participant_row
  from public.participants participant_record
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash
    and participant_record.completion_status = 'completed'
    and exists (
      select 1 from public.feedback_perception_surveys survey_record
      where survey_record.participant_id = participant_record.id
        and survey_record.status = 'completed'
    );
  if not found then
    raise exception 'completed participant record not found' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'shortCode', participant_row.short_code,
    'interfaceLanguage', participant_row.interface_language,
    'submissions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', submission_record.round,
        'pitch', submission_record.pitch_text,
        'score', coalesce(submission_record.display_score, submission_record.score_exact, submission_record.score::numeric),
        'rubricVersion', submission_record.rubric_version,
        'feedback', case when submission_record.round = 1 then submission_record.displayed_feedback else submission_record.conclusion_text end,
        'submittedAt', submission_record.submitted_at
      ) order by submission_record.round)
      from public.submissions submission_record
      where submission_record.participant_id = participant_row.id
        and submission_record.evaluation_status = 'completed'
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.get_round2_result_after_survey(
  p_participant_id uuid, p_session_token_hash text
) returns table(
  submission_id uuid, score numeric, final_feedback jsonb,
  rubric_version text, prompt_version text, model_name text
)
language sql security definer set search_path = public as $$
  select submission_record.id,
    coalesce(submission_record.display_score, submission_record.score_exact, submission_record.score::numeric),
    submission_record.conclusion_text,
    submission_record.rubric_version,
    coalesce(submission_record.scoring_prompt_version, submission_record.prompt_version),
    submission_record.model_name
  from public.submissions submission_record
  join public.participants participant_record
    on participant_record.id = submission_record.participant_id
  join public.feedback_perception_surveys survey_record
    on survey_record.participant_id = participant_record.id
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash
    and submission_record.round = 2
    and submission_record.evaluation_status = 'completed'
    and survey_record.status = 'completed';
$$;

create or replace view public.admin_motivational_scores as
select submission_record.id as submission_id,
  submission_record.participant_id,
  submission_record.score_exact as raw_score_exact,
  submission_record.display_score,
  submission_record.substantive_submission,
  submission_record.substantive_reason,
  submission_record.display_score_version,
  participant_record.score_total_final_display
from public.submissions submission_record
join public.participants participant_record
  on participant_record.id = submission_record.participant_id;

revoke all on function public.save_motivational_display_score(uuid,text,uuid,numeric,boolean,text,text)
  from public, anon, authenticated;
grant execute on function public.save_motivational_display_score(uuid,text,uuid,numeric,boolean,text,text)
  to service_role;
revoke all on public.admin_motivational_scores from public, anon, authenticated;
grant select on public.admin_motivational_scores to service_role;

notify pgrst, 'reload schema';
