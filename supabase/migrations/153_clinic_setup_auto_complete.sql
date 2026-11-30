-- Clinics are "setup complete" (visible to workers, listed in discover/fill-in feeds) once they
-- have a clinic name, a phone, and one complete address (on the profile or any active location).
-- The old review step that stamped setup_completed_at is no longer reachable, so stamp it here,
-- at the database, for every signup path and app version.
--
-- Rule mirrors packages/api/src/clinicProfileValidation.ts (isClinicProfileComplete).

create or replace function public.clinic_profile_meets_setup_requirements(p public.clinic_profiles)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    nullif(btrim(p.clinic_name, E' \t\r\n'), '') is not null
    and nullif(btrim(p.phone, E' \t\r\n'), '') is not null
    and (
      (
        nullif(btrim(p.address_line1, E' \t\r\n'), '') is not null
        and nullif(btrim(p.city, E' \t\r\n'), '') is not null
        and nullif(btrim(p.postal_code, E' \t\r\n'), '') is not null
      )
      or exists (
        select 1
        from public.clinic_locations l
        where l.organization_id = coalesce(p.organization_id, p.id)
          and l.is_active
          and nullif(btrim(l.address_line1, E' \t\r\n'), '') is not null
          and nullif(btrim(l.city, E' \t\r\n'), '') is not null
          and nullif(btrim(l.postal_code, E' \t\r\n'), '') is not null
      )
    );
$$;

-- 1) Profile writes: stamp in the same row write when the profile is complete.
create or replace function public.stamp_clinic_setup_on_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.setup_completed_at is null
     and public.clinic_profile_meets_setup_requirements(new) then
    new.setup_completed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_clinic_setup_on_profile on public.clinic_profiles;
create trigger stamp_clinic_setup_on_profile
  before insert or update on public.clinic_profiles
  for each row
  execute function public.stamp_clinic_setup_on_profile();

-- 2) Location writes (group addresses live on clinic_locations): re-check the owning profile.
-- Runs as definer so a manager's location save never fails on the owner's profile RLS.
create or replace function public.stamp_clinic_setup_on_location()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.clinic_profiles cp
  set setup_completed_at = cp.setup_completed_at
  where cp.id = new.organization_id
    and cp.setup_completed_at is null;
  return null;
end;
$$;

drop trigger if exists stamp_clinic_setup_on_location on public.clinic_locations;
create trigger stamp_clinic_setup_on_location
  after insert or update of address_line1, city, postal_code, is_active on public.clinic_locations
  for each row
  execute function public.stamp_clinic_setup_on_location();

-- 3) Backfill: stamp any already-complete clinic that is still unstamped.
update public.clinic_profiles cp
set setup_completed_at = now()
where cp.setup_completed_at is null
  and public.clinic_profile_meets_setup_requirements(cp);
