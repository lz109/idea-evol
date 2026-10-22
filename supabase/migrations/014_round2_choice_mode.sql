-- Distinguish revising Version 0 from submitting a completely new Round 2 idea.
-- The legacy continued/skipped status and revision_taken boolean are preserved
-- so existing dashboard counts and historical records remain compatible.

alter table public.round2_decisions
  add column if not exists choice_mode text;

update public.round2_decisions
set choice_mode = case when status = 'continued' then 'revised' else 'kept' end
where choice_mode is null;

alter table public.round2_decisions
  drop constraint if exists round2_decisions_choice_mode_check;
alter table public.round2_decisions
  add constraint round2_decisions_choice_mode_check
  check (choice_mode in ('revised', 'new', 'kept'));

create or replace function public.record_round2_choice(
  p_participant_id uuid, p_session_token_hash text, p_choice_mode text,
  p_decision_latency_ms integer
) returns void
language plpgsql security definer set search_path = public as $$
declare existing_mode text;
begin
  if p_choice_mode is null or p_choice_mode not in ('revised', 'new', 'kept') then
    raise exception 'invalid round 2 choice';
  end if;

  select d.choice_mode into existing_mode
  from public.round2_decisions d
  where d.participant_id = p_participant_id;
  if existing_mode is not null and existing_mode <> p_choice_mode then
    raise exception 'round 2 choice is already final';
  end if;

  perform public.record_final_decision(
    p_participant_id,
    p_session_token_hash,
    p_choice_mode <> 'kept',
    p_decision_latency_ms
  );

  update public.round2_decisions d
  set choice_mode = p_choice_mode
  where d.participant_id = p_participant_id;
end $$;

create or replace view public.admin_round2_choices as
select participant_id, choice_mode
from public.round2_decisions;

revoke all on function public.record_round2_choice(uuid,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.record_round2_choice(uuid,text,text,integer)
  to service_role;
revoke all on public.admin_round2_choices from public, anon, authenticated;
grant select on public.admin_round2_choices to service_role;

notify pgrst, 'reload schema';
