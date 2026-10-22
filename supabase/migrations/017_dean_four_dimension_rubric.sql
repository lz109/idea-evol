-- Context-adapted four-dimension rubric informed by Dean et al. (2006).
-- This is an adapted research rubric, not a validated AI scale.
-- Historical five-dimension records remain unchanged and distinguishable by
-- rubric_version; no new fields are backfilled from the legacy dimensions.

alter table public.submissions
  add column if not exists score_exact numeric(5,2)
    check (score_exact between 0 and 100),
  add column if not exists novelty_rating smallint
    check (novelty_rating between 1 and 5),
  add column if not exists novelty_reason text,
  add column if not exists workability_rating smallint
    check (workability_rating between 1 and 5),
  add column if not exists workability_reason text,
  add column if not exists relevance_rating smallint
    check (relevance_rating between 1 and 5),
  add column if not exists relevance_reason text,
  add column if not exists specificity_rating smallint
    check (specificity_rating between 1 and 5),
  add column if not exists specificity_reason text,
  add column if not exists scoring_prompt_version text,
  add column if not exists feedback_prompt_version text,
  add column if not exists scored_at timestamptz;

alter table public.participants
  add column if not exists score_total_final_exact numeric(5,2)
    check (score_total_final_exact between 0 and 100);

create index if not exists submissions_score_exact_idx
  on public.submissions(round, score_exact desc, submitted_at asc)
  where rubric_version = 'dean-2006-context-adapted-four-dimension-v1';

drop function if exists public.complete_experiment_submission(
  uuid,text,uuid,text,smallint,smallint,smallint,smallint,smallint,smallint,
  jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,integer,integer,text,text,text,text,
  integer,integer,integer
);

create or replace function public.complete_experiment_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid,
  p_category text, p_score_exact numeric,
  p_novelty_rating smallint, p_novelty_reason text,
  p_workability_rating smallint, p_workability_reason text,
  p_relevance_rating smallint, p_relevance_reason text,
  p_specificity_rating smallint, p_specificity_reason text,
  p_neutral_summary text, p_priority_concerns jsonb,
  p_inquiry_text jsonb, p_conclusion_text jsonb, p_word_counts jsonb,
  p_generation_metadata jsonb, p_word_count integer, p_edit_events integer,
  p_rubric_version text, p_scoring_prompt_version text,
  p_feedback_prompt_version text, p_model_name text,
  p_scoring_response_id text, p_feedback_response_id text,
  p_input_tokens integer, p_output_tokens integer, p_ai_latency_ms integer
) returns table(
  submission_id uuid, evaluation_status text, score numeric,
  dimension_scores jsonb, neutral_summary text, rubric_version text,
  prompt_version text, model_name text
)
language plpgsql security definer set search_path = public as $$
declare
  submission_row public.submissions%rowtype;
  calculated_score numeric(5,2);
begin
  if not exists (
    select 1 from public.participants participant_record
    where participant_record.id = p_participant_id
      and participant_record.session_token_hash = p_session_token_hash
  ) then
    raise exception 'invalid participant session' using errcode = '28000';
  end if;

  if exists (
    select 1 from public.submissions submission_record
    where submission_record.id = p_submission_id and submission_record.round = 2
  ) and not exists (
    select 1 from public.participants participant_record
    where participant_record.id = p_participant_id and participant_record.revision_taken is true
  ) then
    raise exception 'revision was not selected';
  end if;

  if p_rubric_version <> 'dean-2006-context-adapted-four-dimension-v1' then
    raise exception 'invalid rubric version';
  end if;
  if p_novelty_rating not between 1 and 5
    or p_workability_rating not between 1 and 5
    or p_relevance_rating not between 1 and 5
    or p_specificity_rating not between 1 and 5 then
    raise exception 'rubric ratings must be integers from 1 to 5';
  end if;
  if nullif(trim(p_novelty_reason), '') is null
    or nullif(trim(p_workability_reason), '') is null
    or nullif(trim(p_relevance_reason), '') is null
    or nullif(trim(p_specificity_reason), '') is null then
    raise exception 'every rubric rating requires a reason';
  end if;

  calculated_score := round(
    100 * ((p_novelty_rating + p_workability_rating + p_relevance_rating + p_specificity_rating - 4)::numeric / 16),
    2
  );
  if p_score_exact is null or round(p_score_exact, 2) <> calculated_score then
    raise exception 'exact score does not match four-dimension ratings';
  end if;

  update public.submissions submission_record set
    category = p_category,
    score = round(calculated_score)::smallint,
    score_exact = calculated_score,
    clarity = null,
    relevance = null,
    feasibility = null,
    feedback_strength = p_neutral_summary,
    feedback_focus = '',
    problem_user_score = null,
    need_significance_score = null,
    problem_solution_fit_score = null,
    value_mechanism_score = null,
    testability_score = null,
    novelty_rating = p_novelty_rating,
    novelty_reason = trim(p_novelty_reason),
    workability_rating = p_workability_rating,
    workability_reason = trim(p_workability_reason),
    relevance_rating = p_relevance_rating,
    relevance_reason = trim(p_relevance_reason),
    specificity_rating = p_specificity_rating,
    specificity_reason = trim(p_specificity_reason),
    dimension_scores = jsonb_build_object(
      'novelty', jsonb_build_object('rating', p_novelty_rating, 'reason', trim(p_novelty_reason)),
      'workability', jsonb_build_object('rating', p_workability_rating, 'reason', trim(p_workability_reason)),
      'relevance', jsonb_build_object('rating', p_relevance_rating, 'reason', trim(p_relevance_reason)),
      'specificity', jsonb_build_object('rating', p_specificity_rating, 'reason', trim(p_specificity_reason))
    ),
    neutral_summary = p_neutral_summary,
    priority_concerns = p_priority_concerns,
    inquiry_text = p_inquiry_text,
    conclusion_text = p_conclusion_text,
    word_counts = p_word_counts,
    generation_metadata = p_generation_metadata,
    word_count = p_word_count,
    edit_events = greatest(0, coalesce(p_edit_events, 0)),
    rubric_version = p_rubric_version,
    prompt_version = p_scoring_prompt_version,
    scoring_prompt_version = p_scoring_prompt_version,
    feedback_prompt_version = p_feedback_prompt_version,
    model_name = p_model_name,
    scoring_response_id = p_scoring_response_id,
    feedback_response_id = p_feedback_response_id,
    ai_input_tokens = p_input_tokens,
    ai_output_tokens = p_output_tokens,
    ai_latency_ms = p_ai_latency_ms,
    evaluation_status = 'completed',
    evaluation_error = null,
    scored_at = now(),
    submitted_at = now(),
    evaluation_updated_at = now()
  where submission_record.id = p_submission_id
    and submission_record.participant_id = p_participant_id
    and submission_record.evaluation_status = 'evaluating'
  returning submission_record.* into submission_row;
  if not found then raise exception 'submission is not available for completion'; end if;

  if submission_row.round = 2 then
    update public.participants participant_record set
      final_idea_text = submission_row.pitch_text,
      score_total_final = round(calculated_score)::smallint,
      score_total_final_exact = calculated_score,
      completion_status = 'completed'
    where participant_record.id = p_participant_id;
  end if;

  return query select submission_row.id, submission_row.evaluation_status,
    submission_row.score_exact, submission_row.dimension_scores,
    submission_row.neutral_summary, submission_row.rubric_version,
    submission_row.scoring_prompt_version, submission_row.model_name;
end $$;

drop function if exists public.get_experiment_submission(uuid,text,uuid);
create function public.get_experiment_submission(
  p_participant_id uuid, p_session_token_hash text, p_submission_id uuid
) returns table(
  submission_id uuid, evaluation_status text, score numeric,
  dimension_scores jsonb, neutral_summary text, rubric_version text,
  prompt_version text, model_name text
)
language sql security definer set search_path = public as $$
  select submission_record.id, submission_record.evaluation_status,
    coalesce(submission_record.score_exact, submission_record.score::numeric),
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
    completion_status = case when p_revision_taken then 'revision_pending' else 'completed' end
  where participant_record.id = p_participant_id;
end $$;

drop view if exists public.leaderboard_public;
create view public.leaderboard_public as
select ranked.short_code, ranked.category, ranked.pitch_preview,
  ranked.score, ranked.submitted_at, ranked.problem_text,
  ranked.solution_text, ranked.round, ranked.pitch_text
from (
  select distinct on (submission_record.participant_id)
    participant_record.short_code,
    submission_record.category,
    left(regexp_replace(submission_record.pitch_text, '\s+', ' ', 'g'), 80) as pitch_preview,
    submission_record.score_exact as score,
    submission_record.submitted_at,
    submission_record.problem_text,
    submission_record.solution_text,
    submission_record.round,
    submission_record.pitch_text
  from public.submissions submission_record
  join public.participants participant_record
    on participant_record.id = submission_record.participant_id
  join public.feedback_perception_surveys survey_record
    on survey_record.participant_id = participant_record.id
   and survey_record.status = 'completed'
  where submission_record.evaluation_status = 'completed'
    and submission_record.rubric_version = 'dean-2006-context-adapted-four-dimension-v1'
  order by submission_record.participant_id,
    submission_record.score_exact desc, submission_record.submitted_at asc
) ranked
order by ranked.score desc, ranked.submitted_at asc;

create or replace view public.admin_four_dimension_scores as
select
  submission_record.id as submission_id,
  submission_record.participant_id,
  case submission_record.round when 1 then 'V0' when 2 then 'V1' end as idea_version,
  submission_record.score_exact,
  submission_record.novelty_rating,
  submission_record.novelty_reason,
  submission_record.workability_rating,
  submission_record.workability_reason,
  submission_record.relevance_rating,
  submission_record.relevance_reason,
  submission_record.specificity_rating,
  submission_record.specificity_reason,
  submission_record.scoring_prompt_version,
  submission_record.feedback_prompt_version,
  submission_record.scored_at,
  participant_record.score_total_final_exact
from public.submissions submission_record
join public.participants participant_record
  on participant_record.id = submission_record.participant_id;

create or replace function public.admin_dashboard_stats()
returns jsonb language sql security definer set search_path = public as $$
select jsonb_build_object(
  'participants', (select count(*) from participants),
  'round1Submissions', (select count(*) from submissions where round = 1 and evaluation_status = 'completed' and rubric_version = 'dean-2006-context-adapted-four-dimension-v1'),
  'round2Submissions', (select count(*) from submissions where round = 2 and evaluation_status = 'completed' and rubric_version = 'dean-2006-context-adapted-four-dimension-v1'),
  'legacySubmissions', (select count(*) from submissions where evaluation_status = 'completed' and rubric_version is distinct from 'dean-2006-context-adapted-four-dimension-v1'),
  'activeRubricVersion', 'dean-2006-context-adapted-four-dimension-v1',
  'skippedRound2', (select count(*) from round2_decisions where status = 'skipped'),
  'pendingAssignment', (select count(*) from participants where condition is null),
  'averageRound1Score', (select round(avg(score_exact), 2) from submissions where round = 1 and evaluation_status = 'completed' and rubric_version = 'dean-2006-context-adapted-four-dimension-v1'),
  'averageRound2Score', (select round(avg(score_exact), 2) from submissions where round = 2 and evaluation_status = 'completed' and rubric_version = 'dean-2006-context-adapted-four-dimension-v1'),
  'conditions', (select coalesce(jsonb_object_agg(condition, n), '{}'::jsonb)
    from (select condition, count(*) n from participants where condition is not null group by condition) condition_counts),
  'rubricVersions', (select coalesce(jsonb_object_agg(rubric_version, n), '{}'::jsonb)
    from (select coalesce(rubric_version, 'unknown') rubric_version, count(*) n from submissions where evaluation_status = 'completed' group by rubric_version) rubric_counts)
) $$;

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
        'score', coalesce(submission_record.score_exact, submission_record.score::numeric),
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
    coalesce(submission_record.score_exact, submission_record.score::numeric),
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

revoke all on function public.complete_experiment_submission(
  uuid,text,uuid,text,numeric,smallint,text,smallint,text,smallint,text,
  smallint,text,text,jsonb,jsonb,jsonb,jsonb,jsonb,integer,integer,text,
  text,text,text,text,text,integer,integer,integer
) from public, anon, authenticated;
grant execute on function public.complete_experiment_submission(
  uuid,text,uuid,text,numeric,smallint,text,smallint,text,smallint,text,
  smallint,text,text,jsonb,jsonb,jsonb,jsonb,jsonb,integer,integer,text,
  text,text,text,text,text,integer,integer,integer
) to service_role;
revoke all on function public.get_experiment_submission(uuid,text,uuid)
  from public, anon, authenticated;
grant execute on function public.get_experiment_submission(uuid,text,uuid)
  to service_role;
revoke all on function public.record_final_decision(uuid,text,boolean,integer)
  from public, anon, authenticated;
grant execute on function public.record_final_decision(uuid,text,boolean,integer)
  to service_role;
revoke all on function public.admin_dashboard_stats()
  from public, anon, authenticated;
grant execute on function public.admin_dashboard_stats() to service_role;
revoke all on function public.get_participant_email_record(uuid,text)
  from public, anon, authenticated;
grant execute on function public.get_participant_email_record(uuid,text)
  to service_role;
revoke all on function public.get_round2_result_after_survey(uuid,text)
  from public, anon, authenticated;
grant execute on function public.get_round2_result_after_survey(uuid,text)
  to service_role;
revoke all on public.leaderboard_public, public.admin_four_dimension_scores
  from public, anon, authenticated;
grant select on public.leaderboard_public, public.admin_four_dimension_scores
  to service_role;

notify pgrst, 'reload schema';
