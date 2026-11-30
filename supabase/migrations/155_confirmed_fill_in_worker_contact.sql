-- Once a fill-in is confirmed, the clinic (owner or group manager) can reach the candidate
-- directly: phone from the worker profile, email from the worker's sign-in account.

create or replace function public.get_confirmed_fill_in_worker_contact(p_application_id uuid)
returns table (
  phone text,
  email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select
    coalesce(nullif(trim(wp.phone), ''), nullif(trim(u.phone::text), '')),
    nullif(trim(u.email::text), '')
  from public.applications a
  join public.shift_posts sp on sp.id = a.shift_post_id
  left join public.worker_profiles wp on wp.id = a.worker_id
  left join auth.users u on u.id = a.worker_id
  where a.id = p_application_id
    and a.status = 'hired'
    and (
      sp.clinic_id = auth.uid()
      or public.is_clinic_org_member(coalesce(sp.organization_id, sp.clinic_id))
    );
end;
$$;

revoke all on function public.get_confirmed_fill_in_worker_contact(uuid) from public;
grant execute on function public.get_confirmed_fill_in_worker_contact(uuid) to authenticated;
