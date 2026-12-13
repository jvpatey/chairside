import { describe, expect, it } from 'vitest';

import {
  applyPublicClinicLocationOverlay,
  type PublicClinicLocationOverlay,
  type PublicClinicLocationProfileFields,
} from './publicClinicLocationOverlay';

function buildProfile(
  partial: Partial<PublicClinicLocationProfileFields> = {},
): PublicClinicLocationProfileFields {
  return {
    clinic_id: 'org-1',
    clinic_name: 'East Hants Dental Centre',
    city: 'Elmsdale',
    province: 'NS',
    address_line1: '100 Main St',
    address_line2: null,
    postal_code: 'B2S 1A1',
    latitude: 44.9,
    longitude: -63.5,
    specialty: 'general',
    software_used: ['AbelDent'],
    logo_storage_path: 'org-logo',
    team_size_range: '11-20',
    ...partial,
  };
}

function buildLocation(
  partial: Partial<PublicClinicLocationOverlay> = {},
): PublicClinicLocationOverlay {
  return {
    id: 'loc-1',
    organization_id: 'org-1',
    name: 'Mic Mac Dental Centre',
    address_line1: '10 Micmac Blvd',
    address_line2: null,
    city: 'Dartmouth',
    province: 'NS',
    postal_code: 'B3A 4K5',
    latitude: 44.67,
    longitude: -63.57,
    specialty: 'general',
    software_used: ['Dentrix'],
    logo_storage_path: 'loc-logo',
    team_size_range: '6-10',
    ...partial,
  };
}

describe('applyPublicClinicLocationOverlay', () => {
  it('overlays the posted site onto the parent group profile', () => {
    const overlaid = applyPublicClinicLocationOverlay(
      { ...buildProfile(), description: 'Group practice' },
      buildLocation(),
    );
    expect(overlaid.clinic_name).toBe('Mic Mac Dental Centre');
    expect(overlaid.city).toBe('Dartmouth');
    expect(overlaid.address_line1).toBe('10 Micmac Blvd');
    expect(overlaid.logo_storage_path).toBe('loc-logo');
    expect(overlaid.description).toBe('Group practice');
  });

  it('leaves the parent profile when no location is given', () => {
    const profile = buildProfile();
    expect(applyPublicClinicLocationOverlay(profile, null)).toEqual(profile);
  });

  it('ignores a location from another organization', () => {
    const profile = buildProfile();
    expect(
      applyPublicClinicLocationOverlay(
        profile,
        buildLocation({ organization_id: 'other-org' }),
      ),
    ).toEqual(profile);
  });
});
