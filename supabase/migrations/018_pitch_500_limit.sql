-- Allow enough raw storage for a participant-facing limit of 500 English
-- words or 500 Chinese characters. The API remains the authoritative
-- language-aware 500-unit validator.

alter table public.submissions
  drop constraint if exists submissions_problem_text_check,
  drop constraint if exists submissions_solution_text_check;

alter table public.submissions
  add constraint submissions_problem_text_check
    check (char_length(problem_text) between 1 and 10000),
  add constraint submissions_solution_text_check
    check (char_length(solution_text) between 1 and 10000);

do $$
declare
  original_definition text;
  updated_definition text;
begin
  original_definition := pg_get_functiondef(
    'public.start_pitch_submission(uuid,text,smallint,text,text,timestamptz,text)'::regprocedure
  );
  updated_definition := replace(
    original_definition,
    'not between 1 and 2000',
    'not between 1 and 10000'
  );

  if updated_definition = original_definition then
    if position('not between 1 and 10000' in original_definition) = 0 then
      raise exception 'start_pitch_submission length guard was not found';
    end if;
  else
    execute updated_definition;
  end if;
end $$;

notify pgrst, 'reload schema';
