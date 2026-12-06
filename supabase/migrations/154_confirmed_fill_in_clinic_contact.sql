-- Confirmed fill-in candidates can see how to reach the clinic directly (phone + email).
-- Clinics have no public email column, so the email is the clinic account's sign-in
-- email. Only the worker on a confirmed (hired) fill-in application can read it.

create or replace function public.get_confirmed_fill_in_clinic_contact(p_application_id uuid)
returns table (
  clinic_name text,
  contact_name text,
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
    cp.clinic_name,
    cp.contact_name,
    nullif(trim(cp.phone), ''),
    nullif(trim(u.email::text), '')
  from public.applications a
  join public.shift_posts sp on sp.id = a.shift_post_id
  join public.clinic_profiles cp on cp.id = sp.clinic_id
  left join auth.users u on u.id = cp.id
  where a.id = p_application_id
    and a.worker_id = auth.uid()
    and a.status = 'hired';
end;
$$;

revoke all on function public.get_confirmed_fill_in_clinic_contact(uuid) from public;
grant execute on function public.get_confirmed_fill_in_clinic_contact(uuid) to authenticated;
