-- Clinic Nearby (Discover) listings must include sourced listings (admin-entered
-- posts with no clinic account). Those rows have clinic_id null, so the join to
-- clinic_profiles dropped them. Sourced rows are matched on display_province instead.

create or replace function public.list_clinic_discover_job_posts(p_province text)
returns setof public.job_posts
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.resolve_clinic_billing_org_id();
begin
  if v_org_id is null then
    raise exception 'Only clinics can use Discover.';
  end if;

  perform public.assert_clinic_can_use_feature(v_org_id, 'clinic_discover');

  return query
  select jp.*
  from public.job_posts jp
  left join public.clinic_profiles cp on cp.id = jp.clinic_id
  where jp.status = 'live'
    and jp.clinic_account_deleted_at is null
    and (
      (
        jp.is_sourced = true
        and jp.clinic_id is null
        and jp.display_province = p_province
      )
      or (
        coalesce(jp.is_sourced, false) = false
        and cp.province = p_province
        and cp.setup_completed_at is not null
      )
    )
    and coalesce(jp.organization_id, jp.clinic_id) is distinct from v_org_id
    and jp.clinic_id is distinct from v_org_id
  order by jp.created_at desc;
end;
$$;

create or replace function public.list_clinic_discover_shift_posts(p_province text)
returns setof public.shift_posts
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.resolve_clinic_billing_org_id();
begin
  if v_org_id is null then
    raise exception 'Only clinics can use Discover.';
  end if;

  perform public.assert_clinic_can_use_feature(v_org_id, 'clinic_discover');

  return query
  select sp.*
  from public.shift_posts sp
  left join public.clinic_profiles cp on cp.id = sp.clinic_id
  where sp.status = 'live'
    and sp.clinic_account_deleted_at is null
    and (
      (
        sp.is_sourced = true
        and sp.clinic_id is null
        and sp.display_province = p_province
        and (sp.shift_date is null or sp.shift_date >= current_date)
      )
      or (
        coalesce(sp.is_sourced, false) = false
        and sp.shift_date >= current_date
        and cp.province = p_province
        and cp.setup_completed_at is not null
      )
    )
    and coalesce(sp.organization_id, sp.clinic_id) is distinct from v_org_id
    and sp.clinic_id is distinct from v_org_id
  order by sp.shift_date, sp.created_at;
end;
$$;
