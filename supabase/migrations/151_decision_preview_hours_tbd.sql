-- Companion Accept preview: expose hours_tbd so the clinic sees "Hours to be discussed"
-- instead of blank times. Otherwise identical to the 142 version.

create or replace function public.get_fill_in_decision_preview(
  p_application_id uuid,
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_token public.fill_in_decision_tokens%rowtype;
  v_app public.applications%rowtype;
  v_shift public.shift_posts%rowtype;
  v_worker_name text;
  v_clinic_name text;
  v_decision_state text;
begin
  if p_application_id is null or nullif(trim(p_token), '') is null then
    return null;
  end if;

  v_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  select * into v_token
  from public.fill_in_decision_tokens
  where application_id = p_application_id
    and token_hash = v_hash;

  if not found then
    return null;
  end if;

  select * into v_app from public.applications where id = p_application_id;
  if not found or v_app.shift_post_id is null then
    return null;
  end if;

  select * into v_shift from public.shift_posts where id = v_app.shift_post_id;
  if not found then
    return null;
  end if;

  v_worker_name := coalesce(
    nullif(trim(v_app.worker_display_name), ''),
    (
      select nullif(trim(p.display_name), '')
      from public.profiles p
      where p.id = v_app.worker_id
    ),
    'A professional'
  );

  select coalesce(nullif(trim(c.clinic_name), ''), 'Clinic')
  into v_clinic_name
  from public.clinic_profiles c
  where c.id = v_shift.clinic_id;

  if v_token.used_at is not null then
    v_decision_state := case v_token.used_decision
      when 'accept' then 'accepted'
      when 'decline' then 'declined'
      else 'already_decided'
    end;
  elsif v_token.expires_at <= now() then
    v_decision_state := 'expired';
  elsif v_shift.status = 'filled' or exists (
    select 1 from public.applications
    where shift_post_id = v_shift.id and status = 'hired' and id <> v_app.id
  ) then
    v_decision_state := 'filled_other';
  elsif v_app.status = 'hired' then
    v_decision_state := 'accepted';
  elsif v_app.status = 'rejected' then
    v_decision_state := 'declined';
  elsif public.is_fill_in_pending_status(v_app.status) and v_shift.status = 'live' then
    v_decision_state := 'pending';
  else
    v_decision_state := 'unavailable';
  end if;

  return jsonb_build_object(
    'application_id', v_app.id,
    'status', v_app.status,
    'decision_state', v_decision_state,
    'worker_name', coalesce(v_worker_name, 'A professional'),
    'role_type', v_shift.role_type,
    'shift_date', v_shift.shift_date,
    'start_time', v_shift.start_time,
    'end_time', v_shift.end_time,
    'hours_tbd', coalesce(v_shift.hours_tbd, false),
    'compensation', v_shift.compensation,
    'clinic_name', coalesce(v_clinic_name, 'Clinic'),
    'shift_status', v_shift.status
  );
end;
$$;
