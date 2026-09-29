-- Show each participant's highest-scoring completed pitch in the public
-- anonymous leaderboard, including the full problem and solution for expansion.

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

revoke all on public.leaderboard_public from public, anon, authenticated;
grant select on public.leaderboard_public to service_role;
