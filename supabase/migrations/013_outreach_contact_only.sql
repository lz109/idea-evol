-- Collect an optional outreach email without attempting result-email delivery.
-- Clicking the affirmative save button is the consent action recorded here.

create or replace function public.save_outreach_contact(
  p_participant_id uuid, p_session_token_hash text, p_email text
) returns void
language plpgsql security definer set search_path = public as $$
declare normalized_email text := lower(trim(p_email));
begin
  if char_length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid email address';
  end if;

  update public.participants participant_record set
    contact_email = normalized_email,
    email_collected_at = coalesce(participant_record.email_collected_at, now()),
    outreach_consent = true,
    outreach_consent_at = now(),
    outreach_consent_version = 'outreach-v2-button'
  where participant_record.id = p_participant_id
    and participant_record.session_token_hash = p_session_token_hash
    and participant_record.completion_status = 'completed';
  if not found then
    raise exception 'completed participant record not found' using errcode = '28000';
  end if;
end $$;

revoke all on function public.save_outreach_contact(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.save_outreach_contact(uuid,text,text)
  to service_role;

notify pgrst, 'reload schema';
