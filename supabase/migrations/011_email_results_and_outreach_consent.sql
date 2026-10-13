-- Optional result-email delivery and separately consented future outreach.

alter table public.participants
  add column if not exists contact_email text,
  add column if not exists email_collected_at timestamptz,
  add column if not exists email_record_sent_at timestamptz,
  add column if not exists email_provider_message_id text,
  add column if not exists outreach_consent boolean not null default false,
  add column if not exists outreach_consent_at timestamptz,
  add column if not exists outreach_consent_version text;

create or replace function public.get_participant_email_record(
  p_participant_id uuid, p_session_token_hash text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare participant_row public.participants%rowtype;
begin
  select p.* into participant_row
  from public.participants p
  where p.id = p_participant_id
    and p.session_token_hash = p_session_token_hash
    and p.completion_status = 'completed';
  if not found then
    raise exception 'completed participant record not found' using errcode = '28000';
  end if;

  return jsonb_build_object(
    'shortCode', participant_row.short_code,
    'interfaceLanguage', participant_row.interface_language,
    'submissions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', s.round,
        'pitch', s.pitch_text,
        'score', s.score,
        'feedback', case when s.round = 1 then s.displayed_feedback else s.conclusion_text end,
        'submittedAt', s.submitted_at
      ) order by s.round)
      from public.submissions s
      where s.participant_id = participant_row.id
        and s.evaluation_status = 'completed'
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.save_participant_email(
  p_participant_id uuid, p_session_token_hash text, p_email text,
  p_outreach_consent boolean, p_provider_message_id text
) returns void
language plpgsql security definer set search_path = public as $$
declare normalized_email text := lower(trim(p_email));
begin
  if char_length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid email address';
  end if;

  update public.participants p set
    contact_email = normalized_email,
    email_collected_at = coalesce(p.email_collected_at, now()),
    email_record_sent_at = now(),
    email_provider_message_id = left(trim(p_provider_message_id), 160),
    outreach_consent = coalesce(p_outreach_consent, false),
    outreach_consent_at = case when coalesce(p_outreach_consent, false) then now() else null end,
    outreach_consent_version = case when coalesce(p_outreach_consent, false) then 'outreach-v1' else null end
  where p.id = p_participant_id
    and p.session_token_hash = p_session_token_hash
    and p.completion_status = 'completed';
  if not found then
    raise exception 'completed participant record not found' using errcode = '28000';
  end if;
end $$;

create or replace view public.admin_contacts as
select id participant_id, short_code, contact_email, email_collected_at,
  email_record_sent_at, outreach_consent, outreach_consent_at,
  outreach_consent_version
from public.participants;

revoke all on function public.get_participant_email_record(uuid,text) from public, anon, authenticated;
revoke all on function public.save_participant_email(uuid,text,text,boolean,text) from public, anon, authenticated;
grant execute on function public.get_participant_email_record(uuid,text) to service_role;
grant execute on function public.save_participant_email(uuid,text,text,boolean,text) to service_role;
revoke all on public.admin_contacts from public, anon, authenticated;
grant select on public.admin_contacts to service_role;

notify pgrst, 'reload schema';
