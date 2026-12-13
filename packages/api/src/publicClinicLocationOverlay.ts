export type PublicClinicLocationOverlay = {
  id: string;
  organization_id: string;
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  province: string;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  specialty: string | null;
  software_used: string[] | null;
  logo_storage_path: string | null;
  team_size_range: string | null;
};

export type PublicClinicLocationProfileFields = {
  clinic_id: string;
  clinic_name: string;
  city: string | null;
  province: string;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  specialty: string;
  software_used: string[];
  logo_storage_path: string | null;
  team_size_range: string | null;
};

/** Worker-facing profile should show the posted site, not the parent group. */
export function applyPublicClinicLocationOverlay<T extends PublicClinicLocationProfileFields>(
  profile: T,
  location: PublicClinicLocationOverlay | null | undefined,
): T {
  if (!location || location.organization_id !== profile.clinic_id) return profile;
  const name = location.name.trim();
  return {
    ...profile,
    clinic_name: name || profile.clinic_name,
    city: location.city,
    province: location.province?.trim() || profile.province,
    address_line1: location.address_line1,
    address_line2: location.address_line2,
    postal_code: location.postal_code,
    latitude: location.latitude,
    longitude: location.longitude,
    specialty: location.specialty?.trim() || profile.specialty,
    software_used: Array.isArray(location.software_used)
      ? location.software_used
      : profile.software_used,
    logo_storage_path: location.logo_storage_path ?? profile.logo_storage_path,
    team_size_range: location.team_size_range ?? profile.team_size_range,
  };
}
