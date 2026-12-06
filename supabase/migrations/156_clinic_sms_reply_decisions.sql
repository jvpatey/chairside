-- Clinics can accept or decline a cover request by replying to the SMS:
--   "YES 4821" accepts, "NO 4821" declines (4821 = the reply code in the clinic's text).
-- Shared decision rules now live in _apply_fill_in_decision so the link (decide_fill_in_from_sms)
-- and text replies (decide_fill_in_by_reply) cannot drift apart.

alter table public.fill_in_decision_tokens
  add column if not exists reply_code text
  check (reply_code is null or reply_code ~ '^[0-9]{4}$');

create index if not exists fill_in_decision_tokens_reply_code_idx
  on public.fill_in_decision_tokens (reply_code)
  where used_at is null;

-- Mint (or refresh) the decision token and a reply code. Codes are unique among the
-- clinic's open requests so "YES 4821" always names exactly one application.
create or replace function public.create_fill_in_decision_token(p_application_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_shift_id uuid;
  v_shift_date date;
  v_clinic_id uuid;
  v_expires_at timestamptz;
  v_token text;
  v_hash text;
  v_reply_code text;
begin
  select a.shift_post_id, sp.shift_date, sp.clinic_id
  into v_shift_id, v_shift_date, v_clinic_id
  from public.applications a
  join public.shift_posts sp on sp.id = a.shift_post_id
  where a.id = p_application_id
    and a.shift_post_id is not null;

  if v_shift_id is null or v_shift_date is null then
    raise exception 'Fill-in application not found';
  end if;

  v_expires_at := ((v_shift_date + 1)::timestamp) at time zone 'America/Halifax';
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  for v_attempt in 1..50 loop
    v_reply_code := lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (
      select 1
      from public.fill_in_decision_tokens t
      join public.applications a on a.id = t.application_id
      join public.shift_posts sp on sp.id = a.shift_post_id
      where sp.clinic_id = v_clinic_id
        and t.reply_code = v_reply_code
        and t.used_at is null
        and t.expires_at > now()
        and t.application_id <> p_application_id
    );
    if v_attempt = 50 then
      raise exception 'Could not allocate a reply code';
    end if;
  end loop;

  insert into public.fill_in_decision_tokens (application_id, token_hash, expires_at, reply_code)
  values (p_application_id, v_hash, v_expires_at, v_reply_code)
  on conflict (application_id) do update
    set token_hash = excluded.token_hash,
        expires_at = excluded.expires_at,
        reply_code = excluded.reply_code,
        used_at = null,
        used_decision = null,
        created_at = now();

  return v_token;
end;
$$;

-- Core decision for a pending cover request. Callers must have authorized the decision
-- (valid link token, or a clinic-matched reply code) before calling this.
create or replace function public._apply_fill_in_decision(
  p_application_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_app public.applications%rowtype;
  v_shift_id uuid;
  v_shift_status text;
  v_decision text := lower(trim(coalesce(p_decision, '')));
begin
  if v_decision not in ('accept', 'decline') then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  select a.shift_post_id, sp.status
  into v_shift_id, v_shift_status
  from public.applications a
  join public.shift_posts sp on sp.id = a.shift_post_id
  where a.id = p_application_id
    and a.shift_post_id is not null
  for update of sp;

  if v_shift_id is null then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  select * into v_app from public.applications where id = p_application_id;
  if not found then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  if v_shift_status = 'filled' or exists (
    select 1 from public.applications
    where shift_post_id = v_shift_id and status = 'hired' and id <> p_application_id
  ) then
    return jsonb_build_object('outcome', 'filled', 'application_id', p_application_id);
  end if;

  if v_app.status = 'hired' then
    return jsonb_build_object('outcome', 'accepted', 'application_id', p_application_id);
  end if;

  if v_app.status = 'rejected' then
    return jsonb_build_object('outcome', 'declined', 'application_id', p_application_id);
  end if;

  if not public.is_fill_in_pending_status(v_app.status) or v_shift_status <> 'live' then
    return jsonb_build_object('outcome', 'unavailable', 'application_id', p_application_id);
  end if;

  if v_decision = 'accept' then
    update public.applications
    set status = 'hired', updated_at = now()
    where id = p_application_id;

    update public.applications
    set status = 'rejected', updated_at = now()
    where shift_post_id = v_shift_id
      and id <> p_application_id
      and public.is_fill_in_pending_status(status);

    update public.shift_posts
    set status = 'filled', updated_at = now()
    where id = v_shift_id;

    return jsonb_build_object('outcome', 'accepted', 'application_id', p_application_id);
  end if;

  update public.applications
  set status = 'rejected', updated_at = now()
  where id = p_application_id;

  return jsonb_build_object('outcome', 'declined', 'application_id', p_application_id);
end;
$$;

-- Accept or decline from the SMS companion link (anon + token). Behaviour unchanged.
create or replace function public.decide_fill_in_from_sms(
  p_application_id uuid,
  p_token text,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_token public.fill_in_decision_tokens%rowtype;
  v_result jsonb;
  v_decision text := lower(trim(coalesce(p_decision, '')));
begin
  if p_application_id is null or nullif(trim(p_token), '') is null then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  if v_decision not in ('accept', 'decline') then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  v_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  select * into v_token
  from public.fill_in_decision_tokens
  where application_id = p_application_id
    and token_hash = v_hash
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  if v_token.used_at is not null then
    return jsonb_build_object(
      'outcome',
      case v_token.used_decision
        when 'accept' then 'accepted'
        when 'decline' then 'declined'
        else 'already_decided'
      end,
      'application_id', p_application_id
    );
  end if;

  if v_token.expires_at <= now() then
    return jsonb_build_object('outcome', 'expired', 'application_id', p_application_id);
  end if;

  v_result := public._apply_fill_in_decision(p_application_id, v_decision);

  if v_result->>'outcome' in ('accepted', 'declined') then
    update public.fill_in_decision_tokens
    set used_at = coalesce(used_at, now()),
        used_decision = coalesce(
          used_decision,
          case when v_result->>'outcome' = 'accepted' then 'accept' else 'decline' end
        )
    where application_id = p_application_id;
  end if;

  return v_result;
end;
$$;

-- Accept or decline by SMS reply. Called by pingram-sms-inbound (service role) after it has
-- matched the sender's phone to a clinic. p_code is null for a bare "YES"/"NO"; that only
-- works when the clinic has exactly one open request.
create or replace function public.decide_fill_in_by_reply(
  p_clinic_id uuid,
  p_code text,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := nullif(trim(coalesce(p_code, '')), '');
  v_decision text := lower(trim(coalesce(p_decision, '')));
  v_open_count int;
  v_application_id uuid;
  v_result jsonb;
begin
  if p_clinic_id is null or v_decision not in ('accept', 'decline') then
    return jsonb_build_object('outcome', 'unavailable');
  end if;

  if v_code is not null and v_code !~ '^[0-9]{4}$' then
    return jsonb_build_object('outcome', 'code_not_found');
  end if;

  select count(*), (array_agg(t.application_id))[1]
  into v_open_count, v_application_id
  from public.fill_in_decision_tokens t
  join public.applications a on a.id = t.application_id
  join public.shift_posts sp on sp.id = a.shift_post_id
  where sp.clinic_id = p_clinic_id
    and t.used_at is null
    and t.expires_at > now()
    and public.is_fill_in_pending_status(a.status)
    and sp.status = 'live'
    and (v_code is null or t.reply_code = v_code);

  if v_open_count = 0 then
    return jsonb_build_object('outcome', case when v_code is null then 'none' else 'code_not_found' end);
  end if;

  if v_open_count > 1 then
    return jsonb_build_object('outcome', 'ambiguous');
  end if;

  v_result := public._apply_fill_in_decision(v_application_id, v_decision);

  if v_result->>'outcome' in ('accepted', 'declined') then
    update public.fill_in_decision_tokens
    set used_at = coalesce(used_at, now()),
        used_decision = coalesce(
          used_decision,
          case when v_result->>'outcome' = 'accepted' then 'accept' else 'decline' end
        )
    where application_id = v_application_id;
  end if;

  return v_result || jsonb_build_object(
    'application_id', v_application_id,
    'worker_name', (select a.worker_display_name from public.applications a where a.id = v_application_id)
  );
end;
$$;

-- Internal helper only: nothing outside these security definer functions may call it.
revoke all on function public._apply_fill_in_decision(uuid, text) from public, anon, authenticated;

revoke all on function public.decide_fill_in_by_reply(uuid, text, text) from public, anon, authenticated;
grant execute on function public.decide_fill_in_by_reply(uuid, text, text) to service_role;

revoke all on function public.create_fill_in_decision_token(uuid) from public, anon, authenticated;
grant execute on function public.create_fill_in_decision_token(uuid) to service_role;
