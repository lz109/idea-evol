create extension if not exists pgcrypto;

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  short_code text not null unique,
  session_token_hash text not null unique,
  condition text not null check (condition in ('directive', 'supportive', 'question_led')),
  role text not null,
  interface_language text not null check (interface_language in ('zh-Hans', 'en', 'zh-Hant')),
  consent_at timestamptz not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  round smallint not null check (round in (1, 2)),
  problem_text text not null check (char_length(problem_text) between 1 and 2000),
  solution_text text not null check (char_length(solution_text) between 1 and 2000),
  category text not null,
  score smallint not null check (score between 0 and 100),
  clarity smallint not null check (clarity between 0 and 100),
  relevance smallint not null check (relevance between 0 and 100),
  feasibility smallint not null check (feasibility between 0 and 100),
  feedback_strength text not null,
  feedback_focus text not null,
  rubric_version text not null default 'prototype-rubric-v2',
  prompt_version text not null default 'hardcoded-server-v2',
  model_name text not null default 'prototype-no-ai',
  interface_language text,
  started_at timestamptz,
  submitted_at timestamptz not null default now(),
  feedback_shown_at timestamptz,
  unique (participant_id, round)
);

create table if not exists public.round2_decisions (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  status text not null check (status in ('continued', 'skipped')),
  decided_at timestamptz not null default now()
);

create table if not exists public.rate_limits (
  id bigint generated always as identity primary key,
  key_hash text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limits_lookup_idx on public.rate_limits (key_hash, action, created_at desc);
create index if not exists submissions_score_idx on public.submissions (round, score desc, submitted_at asc);

alter table public.participants enable row level security;
alter table public.submissions enable row level security;
alter table public.round2_decisions enable row level security;
alter table public.rate_limits enable row level security;
revoke all on public.participants, public.submissions, public.round2_decisions, public.rate_limits from anon, authenticated;

create or replace function public.consume_rate_limit(p_key text, p_action text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare request_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_key || ':' || p_action));
  select count(*) into request_count from public.rate_limits
    where key_hash = p_key and action = p_action
      and created_at > now() - make_interval(secs => p_window_seconds);
  if request_count >= p_limit then return false; end if;
  insert into public.rate_limits(key_hash, action) values (p_key, p_action);
  if random() < 0.02 then delete from public.rate_limits where created_at < now() - interval '24 hours'; end if;
  return true;
end $$;

create or replace function public.create_participant(
  p_session_token_hash text, p_role text, p_interface_language text,
  p_consent_at timestamptz, p_user_agent text
) returns table(participant_id uuid, short_code text)
language plpgsql security definer set search_path = public as $$
declare chosen_condition text; new_id uuid := gen_random_uuid(); new_code text;
begin
  perform pg_advisory_xact_lock(731947);
  select condition_name into chosen_condition from (
    select c.condition_name, count(p.id) as n
    from (values ('directive'), ('supportive'), ('question_led')) c(condition_name)
    left join public.participants p on p.condition = c.condition_name
    group by c.condition_name order by n asc, random() limit 1
  ) balanced;
  new_code := upper(substr(replace(new_id::text, '-', ''), 1, 6));
  insert into public.participants(id, short_code, session_token_hash, condition, role, interface_language, consent_at, user_agent)
    values (new_id, new_code, p_session_token_hash, chosen_condition, p_role, p_interface_language, p_consent_at, p_user_agent);
  return query select new_id, new_code;
end $$;

create or replace function public.submit_pitch(
  p_participant_id uuid, p_session_token_hash text, p_round smallint,
  p_problem_text text, p_solution_text text, p_started_at timestamptz, p_interface_language text
) returns table(submission_id uuid, score smallint, clarity smallint, relevance smallint, feasibility smallint, feedback_strength text, feedback_focus text)
language plpgsql security definer set search_path = public as $$
declare p public.participants%rowtype; total_length integer; result_score integer; result_category text; new_submission_id uuid := gen_random_uuid(); strength text; focus text;
begin
  select * into p from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash;
  if not found then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if p_round = 2 and not exists (select 1 from public.submissions where participant_id = p_participant_id and round = 1) then raise exception 'round 1 required'; end if;
  return query select s.id, s.score, s.clarity, s.relevance, s.feasibility, s.feedback_strength, s.feedback_focus
    from public.submissions s where s.participant_id = p_participant_id and s.round = p_round;
  if found then return; end if;
  if p_interface_language = 'en' then
    total_length := cardinality(regexp_split_to_array(trim(p_problem_text || ' ' || p_solution_text), '\s+'));
  else
    total_length := char_length(p_problem_text) + char_length(p_solution_text);
  end if;
  result_score := least(94, (case when p_round = 1 then 61 else 72 end) + greatest(0, 12 - round(abs(105 - total_length)::numeric / 12)::integer));
  result_category := case
    when p_problem_text ~* '(學|学|校|student|learn|education)' then '教育與校園'
    when p_problem_text ~* '(環境|环境|碳|回收|green|climate|waste)' then '環境與永續'
    when p_problem_text ~* '(健康|醫|医|wellbeing|health)' then '健康與生活'
    when p_problem_text ~* '(社區|社区|長者|长者|community|elderly)' then '社區與共融'
    else '創新服務' end;
  strength := case p.condition
    when 'directive' then '你已經把問題對象和解決方向連在一起，讀者能快速理解 idea 的核心。'
    when 'supportive' then '這是一個有潛力的起點：你留意到真實需要，也提出了能讓人想像的方向。'
    else '你的 problem 和 solution 已有清楚連結，也留下了值得繼續探索的空間。' end;
  focus := case p.condition
    when 'directive' then case when p_round = 1 then '下一版請加入一個具體使用情境，並用一句話說明你的方案比現有做法好在哪裡。' else '新版加入了更明確的情境，論點更集中。再補一個可量度成果，pitch 會更完整。' end
    when 'supportive' then case when p_round = 1 then '你可以再向前一步：挑選最重要的一位使用者，讓他們的需要成為整個故事的主線。' else '你成功令故事更聚焦，也更容易讓人產生共鳴。下一步可以大膽說出你期待的影響。' end
    else case when p_round = 1 then '誰最需要這個方案？他們何時會使用？如果只能證明一項成效，你最希望是哪一項？' else '這一版回答了更多「誰」和「如何」。你的成效要用什麼方式證明，才最有說服力？' end end;
  insert into public.submissions(id, participant_id, round, problem_text, solution_text, category, score, clarity, relevance, feasibility, feedback_strength, feedback_focus, started_at, interface_language, feedback_shown_at)
    values (new_submission_id, p_participant_id, p_round, p_problem_text, p_solution_text, result_category, result_score, least(95,result_score+3), greatest(0,result_score-2), greatest(0,result_score-5), strength, focus, p_started_at, p_interface_language, now());
  return query select new_submission_id, result_score::smallint, least(95,result_score+3)::smallint, greatest(0,result_score-2)::smallint, greatest(0,result_score-5)::smallint, strength, focus;
end $$;

create or replace function public.record_round2_decision(p_participant_id uuid, p_session_token_hash text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.participants where id = p_participant_id and session_token_hash = p_session_token_hash) then raise exception 'invalid participant session' using errcode = '28000'; end if;
  if not exists (select 1 from public.submissions where participant_id = p_participant_id and round = 1) then raise exception 'round 1 required'; end if;
  insert into public.round2_decisions(participant_id, status) values (p_participant_id, p_status)
    on conflict (participant_id) do update set status = excluded.status, decided_at = now();
end $$;

create or replace view public.leaderboard_public as
select p.short_code, s.category, left(regexp_replace(s.problem_text, '\s+', ' ', 'g'), 80) as pitch_preview, s.score, s.submitted_at
from public.submissions s join public.participants p on p.id = s.participant_id
where s.round = 1 order by s.score desc, s.submitted_at asc;

create or replace view public.admin_export as
select p.id participant_id, p.short_code, p.condition, p.role, p.interface_language participant_language,
  p.consent_at, p.created_at participant_created_at, d.status round2_decision, d.decided_at,
  s.id submission_id, s.round, s.problem_text, s.solution_text, s.category, s.score, s.clarity,
  s.relevance, s.feasibility, s.feedback_strength, s.feedback_focus, s.rubric_version,
  s.prompt_version, s.model_name, s.started_at, s.submitted_at, s.feedback_shown_at
from public.participants p left join public.round2_decisions d on d.participant_id = p.id
left join public.submissions s on s.participant_id = p.id;

create or replace function public.admin_dashboard_stats()
returns jsonb language sql security definer set search_path = public as $$
select jsonb_build_object(
  'participants', (select count(*) from participants),
  'round1Submissions', (select count(*) from submissions where round = 1),
  'round2Submissions', (select count(*) from submissions where round = 2),
  'skippedRound2', (select count(*) from round2_decisions where status = 'skipped'),
  'averageRound1Score', (select round(avg(score), 1) from submissions where round = 1),
  'averageRound2Score', (select round(avg(score), 1) from submissions where round = 2),
  'conditions', (select coalesce(jsonb_object_agg(condition, n), '{}'::jsonb) from (select condition, count(*) n from participants group by condition) x)
) $$;

revoke all on function public.consume_rate_limit(text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.create_participant(text,text,text,timestamptz,text) from public, anon, authenticated;
revoke all on function public.submit_pitch(uuid,text,smallint,text,text,timestamptz,text) from public, anon, authenticated;
revoke all on function public.record_round2_decision(uuid,text,text) from public, anon, authenticated;
revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
revoke all on public.leaderboard_public, public.admin_export from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text,text,integer,integer) to service_role;
grant execute on function public.create_participant(text,text,text,timestamptz,text) to service_role;
grant execute on function public.submit_pitch(uuid,text,smallint,text,text,timestamptz,text) to service_role;
grant execute on function public.record_round2_decision(uuid,text,text) to service_role;
grant execute on function public.admin_dashboard_stats() to service_role;
grant select on public.leaderboard_public, public.admin_export to service_role;
