-- Fix PL/pgSQL ambiguity between the RETURNS TABLE output named `condition`
-- and participants.condition inside the two assignment functions.

do $$
declare
  signature text;
  original_definition text;
  updated_definition text;
begin
  foreach signature in array array[
    'public.submit_score_measures_and_assign(uuid,text,smallint,smallint)',
    'public.assign_feedback_condition(uuid,text)'
  ]
  loop
    original_definition := pg_get_functiondef(signature::regprocedure);
    updated_definition := replace(
      original_definition,
      'from public.participants where role = p.role and condition is not null;',
      'from public.participants participant_count where participant_count.role = p.role and participant_count.condition is not null;'
    );

    if updated_definition = original_definition then
      if position('participant_count.condition is not null' in original_definition) = 0 then
        raise exception 'Expected ambiguous condition reference was not found in %', signature;
      end if;
    else
      execute updated_definition;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
