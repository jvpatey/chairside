-- Harden sourced listings for the SMS-first / credits product:
-- 1) Workers cannot create applications against sourced posts (DB enforce).
-- 2) Clinic Nearby detail RPC matches list: allow sourced fill-ins with null shift_date.

-- ---------------------------------------------------------------------------
-- Applications: block apply / cover request on sourced listings
-- ---------------------------------------------------------------------------

drop policy if exists "Workers insert own applications" on public.applications;

create policy "Workers insert own applications"
  on public.applications for insert
  with check (
    auth.uid() = worker_id
    and status = 'applied'
    and match_score is null
    and years_of_experience is null
    and education is null
    and role_type is null
    and license_type is null
    and (
      (
        job_post_id is not null
        and shift_post_id is null
        and exists (
          select 1 from public.job_posts
          where job_posts.id = job_post_id
            and job_posts.status = 'live'
            and coalesce(job_posts.is_sourced, false) = false
        )
      )
      or (
        shift_post_id is not null
        and job_post_id is null
        and exists (
          select 1 from public.shift_posts
          where shift_posts.id = shift_post_id
            and shift_posts.status = 'live'
            and coalesce(shift_posts.is_sourced, false) = false
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Clinic discover detail: include sourced schedule-TBD fill-ins
-- ---------------------------------------------------------------------------

create or replace function public.get_clinic_discover_shift_post(p_shift_id uuid)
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
  where sp.id = p_shift_id
    and sp.status = 'live'
    and sp.clinic_account_deleted_at is null
    and (
      (
        sp.is_sourced = true
        and sp.clinic_id is null
        and (sp.shift_date is null or sp.shift_date >= current_date)
      )
      or (
        coalesce(sp.is_sourced, false) = false
        and sp.shift_date >= current_date
      )
    )
    and coalesce(sp.organization_id, sp.clinic_id) is distinct from v_org_id
    and sp.clinic_id is distinct from v_org_id;
end;
$$;

revoke all on function public.get_clinic_discover_shift_post(uuid) from public;
grant execute on function public.get_clinic_discover_shift_post(uuid) to authenticated;
