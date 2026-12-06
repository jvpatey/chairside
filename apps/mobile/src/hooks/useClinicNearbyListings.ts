import {
  listClinicDiscoverJobPosts,
  listClinicDiscoverShiftPosts,
  type LiveJobPost,
  type LiveShiftPost,
} from '@chairside/api';
import { useCallback, useState } from 'react';

import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';

export type ClinicNearbyKind = 'fill-ins' | 'roles';

export type ClinicNearbyState = {
  /** Province used to scope nearby listings; null until the clinic profile has one. */
  province: string | null;
  jobs: LiveJobPost[];
  shifts: LiveShiftPost[];
  isLoading: boolean;
  /** True once a load has finished (success or failure) since the list was first enabled. */
  hasLoaded: boolean;
  loadError: boolean;
  /** Reload the list; resolves when finished so pull-to-refresh can await it. */
  reload: () => Promise<void>;
};

/**
 * Loads live roles or fill-ins from other clinics in the viewer's province.
 * Only fetches while `enabled`, and reloads on focus and whenever it becomes enabled.
 */
export function useClinicNearbyListings(
  kind: ClinicNearbyKind,
  enabled: boolean,
): ClinicNearbyState {
  const { clinicId, clinicProfile } = useClinicProfile();
  const province = clinicProfile?.province?.trim() || null;
  const [jobs, setJobs] = useState<LiveJobPost[]>([]);
  const [shifts, setShifts] = useState<LiveShiftPost[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    if (!clinicId || !province) {
      setJobs([]);
      setShifts([]);
      setLoadError(false);
      setHasLoaded(true);
      return;
    }

    setIsLoading(true);
    setLoadError(false);
    try {
      if (kind === 'roles') {
        setJobs(await listClinicDiscoverJobPosts(province, clinicId));
      } else {
        setShifts(await listClinicDiscoverShiftPosts(province, clinicId));
      }
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
      setHasLoaded(true);
    }
  }, [clinicId, enabled, kind, province]);

  useRefreshOnFocus(reload);

  return { province, jobs, shifts, isLoading, hasLoaded, loadError, reload };
}
