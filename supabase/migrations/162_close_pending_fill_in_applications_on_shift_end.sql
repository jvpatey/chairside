-- When a fill-in is closed or deleted, pending cover requests must leave the
-- worker "Requested" stage (reject + status_closed_by) instead of lingering.

create or replace function public.snapshot_shift_application_on_shift_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.applications a
  set
    shift_date = coalesce(a.shift_date, OLD.shift_date),
    shift_start_time = coalesce(a.shift_start_time, OLD.start_time),
    shift_end_time = coalesce(a.shift_end_time, OLD.end_time),
    shift_role_type = coalesce(a.shift_role_type, OLD.role_type),
    clinic_name = coalesce(a.clinic_name, cp.clinic_name),
    clinic_city = coalesce(a.clinic_city, cp.city),
    clinic_province = coalesce(a.clinic_province, cp.province),
    clinic_logo_storage_path = coalesce(a.clinic_logo_storage_path, cp.logo_storage_path),
    status = case
      when public.is_fill_in_pending_status(a.status) then 'rejected'
      else a.status
    end,
    status_closed_by = case
      when public.is_fill_in_pending_status(a.status) then 'clinic_deleted'
      else a.status_closed_by
    end,
    status_note = case
      when public.is_fill_in_pending_status(a.status)
        then coalesce(nullif(trim(a.status_note), ''), 'This fill-in was removed by the clinic.')
      else a.status_note
    end,
    updated_at = now()
  from public.clinic_profiles cp
  where a.shift_post_id = OLD.id
    and cp.id = OLD.clinic_id;

  return OLD;
end;
$$;

create or replace function public.close_shift_post(p_shift_post_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sp public.shift_posts%rowtype;
  v_charge public.fill_in_credit_ledger%rowtype;
  v_refunded boolean := false;
begin
  select * into v_sp
  from public.shift_posts
  where id = p_shift_post_id
  for update;

  if not found then
    raise exception 'Shift not found';
  end if;

  -- Same access rules as the shift_posts insert policy.
  if not (
    (
      auth.uid() = v_sp.clinic_id
      or public.is_clinic_org_member(coalesce(v_sp.organization_id, v_sp.clinic_id))
    )
    and (
      auth.uid() = v_sp.clinic_id
      or public.is_clinic_org_owner(coalesce(v_sp.organization_id, v_sp.clinic_id))
      or v_sp.location_id is null
      or public.can_access_clinic_location(coalesce(v_sp.organization_id, v_sp.clinic_id), v_sp.location_id)
    )
  ) then
    raise exception 'Not allowed to close this fill-in';
  end if;

  if v_sp.status = 'closed' then
    return jsonb_build_object('refunded', false);
  end if;

  select * into v_charge
  from public.fill_in_credit_ledger l
  where l.shift_post_id = p_shift_post_id
    and l.reason in ('free_post', 'spend')
  order by l.created_at desc
  limit 1;

  if found then
    if v_sp.status = 'live'
       and public.fill_in_post_charge_active(p_shift_post_id)
       and v_charge.created_at >= now() - interval '15 minutes' then
      insert into public.fill_in_credit_ledger (clinic_id, location_id, shift_post_id, reason, delta)
      values (
        v_sp.clinic_id,
        v_sp.location_id,
        p_shift_post_id,
        case when v_charge.reason = 'spend' then 'refund' else 'free_refund' end,
        case when v_charge.reason = 'spend' then 1 else 0 end
      );
      v_refunded := true;
    end if;
  end if;

  update public.shift_posts
  set status = 'closed'
  where id = p_shift_post_id;

  -- Clear pending cover requests from the worker Requested stage.
  update public.applications
  set
    status = 'rejected',
    status_closed_by = 'clinic',
    status_note = coalesce(
      nullif(trim(status_note), ''),
      'This fill-in was closed by the clinic.'
    ),
    updated_at = now()
  where shift_post_id = p_shift_post_id
    and public.is_fill_in_pending_status(status);

  return jsonb_build_object('refunded', v_refunded);
end;
$$;

revoke all on function public.close_shift_post(uuid) from public, anon;
grant execute on function public.close_shift_post(uuid) to authenticated;

-- Repair existing stale pending cover requests left after close/delete/confirm.
update public.applications a
set
  status = 'rejected',
  status_closed_by = case
    when a.shift_post_id is null then 'clinic_deleted'
    else 'clinic'
  end,
  status_note = coalesce(
    nullif(trim(a.status_note), ''),
    case
      when a.shift_post_id is null then 'This fill-in was removed by the clinic.'
      else 'This fill-in is no longer open.'
    end
  ),
  updated_at = now()
where a.job_post_id is null
  and public.is_fill_in_pending_status(a.status)
  and (
    a.shift_post_id is null
    or exists (
      select 1
      from public.shift_posts sp
      where sp.id = a.shift_post_id
        and sp.status in ('filled', 'closed')
    )
  );
