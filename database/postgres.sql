-- Application credentials cannot read the participants table directly.
create or replace function public.valid_participant_session(p_id uuid, p_hash text)
returns boolean language sql security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.participants where id = p_id and session_token_hash = p_hash)
$$;

-- Re-read the participant under the assignment lock. The historical function
-- read condition before waiting, so concurrent retries could assign twice.
do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.assign_feedback_condition(uuid,text)'::regprocedure);
  definition := replace(definition,
    E'begin\n  select participant_record.* into p',
    E'begin\n  perform pg_advisory_xact_lock(hashtext(''feedback:global''));\n  select participant_record.* into p');
  execute definition;
end $$;
