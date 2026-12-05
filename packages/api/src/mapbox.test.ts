import { describe, expect, it } from 'vitest';

import { parseMapboxPlace } from './mapbox';

describe('parseMapboxPlace', () => {
  it('parses a Mapbox place feature into city, province, and coordinates', () => {
    expect(
      parseMapboxPlace({
        id: 'place.123',
        place_name: 'Halifax, Nova Scotia, Canada',
        text: 'Halifax',
        center: [-63.5752, 44.6488],
        context: [{ id: 'region.1', text: 'Nova Scotia', short_code: 'CA-NS' }],
      }),
    ).toEqual({
      city: 'Halifax',
      province: 'NS',
      latitude: 44.6488,
      longitude: -63.5752,
      formatted: 'Halifax, Nova Scotia, Canada',
    });
  });

  it('falls back to NS when the region context is missing', () => {
    expect(
      parseMapboxPlace({
        id: 'place.456',
        place_name: 'Truro, Nova Scotia, Canada',
        text: 'Truro',
        center: [-63.2658, 45.3656],
      }).province,
    ).toBe('NS');
  });
});
