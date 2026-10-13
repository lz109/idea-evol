-- Balance feedback assignment across the entire event cohort.
-- Before the live event, delete all test participants so assignment begins at 0/0.
-- With a clean cohort, every completed pair contains one inquiry and one
-- conclusion assignment; an odd-sized cohort differs by at most one.

create or replace function public.submit_score_measures_and_assign(
  p_participant_id uuid, p_session_token_hash text,
  p_score_satisfaction smallint, p_revision_intention smallint
) returns table(condition text, neutral_summary text, feedback_heading text, displayed_feedback jsonb)
language plpgsql security definer set search_path = public as $$
declare p public.participants%rowtype; s public.submissions%rowtype;
  chosen text; chosen_feedback jsonb; block_number integer;
begin
  select participant_record.* into p
  from public.participants participant_record
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;

  select submission_record.* into s
  from public.submissions submission_record
  where submission_record.participant_id = p_participant_id
    and submission_record.round = 1
    and submission_record.evaluation_status = 'completed';
  if not found then raise exception 'completed version 0 required'; end if;
  if p_score_satisfaction not between 1 and 7 or p_revision_intention not between 1 and 7 then
    raise exception 'both measures must be 1-7';
  end if;

  -- Serialize every assignment, rather than only assignments within a role.
  perform pg_advisory_xact_lock(hashtext('feedback:global'));
  if p.condition is null then
    select condition_name into chosen from (
      select candidate.condition_name, count(assigned.id) assignment_count
      from (values ('inquiry'), ('conclusion')) candidate(condition_name)
      left join public.participants assigned
        on assigned.condition = candidate.condition_name
      group by candidate.condition_name
      order by assignment_count asc, random()
      limit 1
    ) globally_balanced;

    select floor(count(*) / 2.0)::integer + 1 into block_number
    from public.participants assigned
    where assigned.condition is not null;

    update public.participants participant_record
    set condition = chosen, randomization_block = block_number
    where participant_record.id = p_participant_id;
  else
    chosen := p.condition;
  end if;

  chosen_feedback := case when chosen = 'inquiry' then s.inquiry_text else s.conclusion_text end;
  update public.submissions submission_record set
    score_satisfaction = coalesce(submission_record.score_satisfaction, p_score_satisfaction),
    pre_feedback_revision_intention = coalesce(submission_record.pre_feedback_revision_intention, p_revision_intention),
    score_viewed_at = coalesce(submission_record.score_viewed_at, now()),
    displayed_feedback = chosen_feedback,
    feedback_focus = coalesce((select string_agg(value, E'\n') from jsonb_array_elements_text(chosen_feedback)), ''),
    feedback_rendered_at = coalesce(submission_record.feedback_rendered_at, now()),
    feedback_shown_at = coalesce(submission_record.feedback_shown_at, now())
  where submission_record.id = s.id;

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
  select participant_record.* into p
  from public.participants participant_record
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;

  select submission_record.* into s
  from public.submissions submission_record
  where submission_record.participant_id = p_participant_id
    and submission_record.round = 1
    and submission_record.evaluation_status = 'completed';
  if not found then raise exception 'completed version 0 required'; end if;

  -- The global lock prevents simultaneous submissions from observing the same
  -- pre-assignment counts and entering the same condition.
  perform pg_advisory_xact_lock(hashtext('feedback:global'));
  if p.condition is null then
    select condition_name into chosen from (
      select candidate.condition_name, count(assigned.id) assignment_count
      from (values ('inquiry'), ('conclusion')) candidate(condition_name)
      left join public.participants assigned
        on assigned.condition = candidate.condition_name
      group by candidate.condition_name
      order by assignment_count asc, random()
      limit 1
    ) globally_balanced;

    select floor(count(*) / 2.0)::integer + 1 into block_number
    from public.participants assigned
    where assigned.condition is not null;

    update public.participants participant_record
    set condition = chosen, randomization_block = block_number
    where participant_record.id = p_participant_id;
  else
    chosen := p.condition;
  end if;

  chosen_feedback := case when chosen = 'inquiry' then s.inquiry_text else s.conclusion_text end;
  update public.submissions submission_record set
    score_viewed_at = coalesce(submission_record.score_viewed_at, now()),
    displayed_feedback = chosen_feedback,
    feedback_focus = coalesce((select string_agg(value, E'\n') from jsonb_array_elements_text(chosen_feedback)), ''),
    feedback_rendered_at = coalesce(submission_record.feedback_rendered_at, now()),
    feedback_shown_at = coalesce(submission_record.feedback_shown_at, now())
  where submission_record.id = s.id;

  return query select chosen, s.neutral_summary,
    case when chosen = 'inquiry' then 'Questions to consider' else 'Areas to strengthen' end,
    chosen_feedback;
end $$;

revoke all on function public.submit_score_measures_and_assign(uuid,text,smallint,smallint)
  from public, anon, authenticated;
revoke all on function public.assign_feedback_condition(uuid,text)
  from public, anon, authenticated;
grant execute on function public.submit_score_measures_and_assign(uuid,text,smallint,smallint)
  to service_role;
grant execute on function public.assign_feedback_condition(uuid,text)
  to service_role;

notify pgrst, 'reload schema';
