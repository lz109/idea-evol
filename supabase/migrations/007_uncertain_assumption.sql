-- Deprecated legacy migration. The current app no longer collects or requires
-- this response. The nullable column and RPC remain only so historical records
-- and older deployed clients can continue to load safely.

alter table public.submissions
  add column if not exists uncertain_assumption text
    check (uncertain_assumption is null or char_length(uncertain_assumption) between 1 and 500);

create or replace function public.save_submission_assumption(
  p_participant_id uuid,
  p_session_token_hash text,
  p_submission_id uuid,
  p_assumption text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(p_assumption)) not between 1 and 500 then
    raise exception 'least-certain assumption is required';
  end if;

  update public.submissions s
  set uncertain_assumption = trim(p_assumption)
  where s.id = p_submission_id
    and s.participant_id = p_participant_id
    and exists (
      select 1 from public.participants p
      where p.id = p_participant_id
        and p.session_token_hash = p_session_token_hash
    );

  if not found then
    raise exception 'invalid participant submission' using errcode = '28000';
  end if;
end $$;

create or replace view public.admin_export as
select p.id participant_id, p.short_code, p.condition, p.role, p.interface_language participant_language,
  p.consent_at, p.created_at participant_created_at, d.status round2_decision, d.decided_at,
  s.id submission_id, s.round, s.problem_text, s.solution_text, s.category, s.score, s.clarity,
  s.relevance, s.feasibility, s.feedback_strength, s.feedback_focus, s.rubric_version,
  s.prompt_version, s.model_name, s.started_at, s.submitted_at, s.feedback_shown_at,
  s.evaluation_status, s.evaluation_error, s.scoring_response_id, s.feedback_response_id,
  s.ai_input_tokens, s.ai_output_tokens, s.ai_latency_ms, s.evaluation_updated_at,
  s.pitch_text, s.uncertain_assumption
from public.participants p left join public.round2_decisions d on d.participant_id = p.id
left join public.submissions s on s.participant_id = p.id;

revoke all on function public.save_submission_assumption(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.save_submission_assumption(uuid,text,uuid,text) to service_role;
revoke all on public.admin_export from public, anon, authenticated;
grant select on public.admin_export to service_role;
