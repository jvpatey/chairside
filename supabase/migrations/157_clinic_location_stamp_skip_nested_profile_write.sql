-- Fix: "Could not save — ON CONFLICT DO UPDATE command cannot affect row a second time"
-- when a clinic that previously deleted its account signs up again.
--
-- Path that fails:
--   upsert clinic_profiles (INSERT ... ON CONFLICT (id) DO UPDATE)
--     BEFORE trigger clinic_profiles_ensure_organization
--       → inserts the primary clinic_locations row (org was removed on deactivation)
--         → AFTER trigger stamp_clinic_setup_on_location (migration 153)
--           → UPDATE clinic_profiles on the SAME row the outer upsert is resolving
--   Postgres rejects the outer ON CONFLICT because its target row was changed by a trigger.
--
-- Migration 105 already guards sync_clinic_profile_from_primary_location with
-- pg_trigger_depth() > 1. The 153 location stamp trigger was added without that guard.
--
-- Skipping the stamp when nested is safe: the profile's own BEFORE trigger
-- (stamp_clinic_setup_on_profile) re-checks setup requirements on the same write and
-- sees the newly inserted location, so setup_completed_at is still stamped.
-- Direct location writes from the app (depth 1) still stamp the profile as before.

create or replace function public.stamp_clinic_setup_on_location()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Nested inside a clinic_profiles write (ensure_clinic_organization_for_profile):
  -- the profile row is already being written by the outer statement.
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  update public.clinic_profiles cp
  set setup_completed_at = cp.setup_completed_at
  where cp.id = new.organization_id
    and cp.setup_completed_at is null;
  return null;
end;
$$;
