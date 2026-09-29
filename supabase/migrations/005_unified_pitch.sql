-- Canonical single-field pitch while preserving the legacy problem/solution
-- columns used by the existing two-round submission RPCs.

alter table public.submissions
  add column if not exists pitch_text text generated always as (
    case
      when problem_text = solution_text then problem_text
      else 'Problem: ' || problem_text || E'\n\nSolution: ' || solution_text
    end
  ) stored;

create or replace view public.leaderboard_public as
select ranked.short_code, ranked.category, ranked.pitch_preview, ranked.score, ranked.submitted_at,
  ranked.problem_text, ranked.solution_text, ranked.round, ranked.pitch_text
from (
  select distinct on (s.participant_id)
    p.short_code, s.category,
    left(regexp_replace(s.pitch_text, '\s+', ' ', 'g'), 80) as pitch_preview,
    s.score, s.submitted_at, s.problem_text, s.solution_text, s.round, s.pitch_text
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
  s.ai_input_tokens, s.ai_output_tokens, s.ai_latency_ms, s.evaluation_updated_at,
  s.pitch_text
from public.participants p left join public.round2_decisions d on d.participant_id = p.id
left join public.submissions s on s.participant_id = p.id;

revoke all on public.leaderboard_public, public.admin_export from public, anon, authenticated;
grant select on public.leaderboard_public, public.admin_export to service_role;
