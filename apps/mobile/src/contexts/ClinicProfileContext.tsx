import {
  filterLocationsForMembership,
  getClinicProfile,
  getClinicProfileByOrganizationId,
  getClinicWorkspace,
  isClinicGroupsEnabled,
  isClinicProfileComplete,
  upsertClinicProfile,
  type ClinicLocation,
  type ClinicMembership,
  type ClinicOrganization,
  type ClinicProfile,
  type ClinicWorkspace,
} from '@chairside/api';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { resolveActiveLocationId } from '@/lib/clinicLocationScope';
import {
  loadStoredLocationScope,
  saveStoredLocationScope,
  type ClinicLocationScope,
} from '@/lib/clinicLocationScopeStorage';

export type { ClinicLocationScope };

type ClinicProfileContextValue = {
  clinicProfile: ClinicProfile | null;
  organization: ClinicOrganization | null;
  membership: ClinicMembership | null;
  locations: ClinicLocation[];
  accessibleLocations: ClinicLocation[];
  workspace: ClinicWorkspace | null;
  organizationId: string | null;
  /** Owner auth user id / billing clinic id for org-owned resources. */
  clinicId: string | null;
  isOwner: boolean;
  isGroup: boolean;
  locationScope: ClinicLocationScope;
  setLocationScope: (scope: ClinicLocationScope) => void;
  scopedLocationIds: string[] | 'all';
  isClinicProfileReady: boolean;
  isProfileComplete: boolean;
  refreshClinicProfile: () => Promise<ClinicProfile | null>;
};

const ClinicProfileContext = createContext<ClinicProfileContextValue | null>(null);

export function ClinicProfileProvider({ children }: { children: ReactNode }) {
  const { user, profile, isAuthReady } = useAuth();
  const [clinicProfile, setClinicProfile] = useState<ClinicProfile | null>(null);
  const [workspace, setWorkspace] = useState<ClinicWorkspace | null>(null);
  const [locationScope, setLocationScopeState] = useState<ClinicLocationScope>('all');
  const [isClinicProfileReady, setIsClinicProfileReady] = useState(false);
  const requestRef = useRef(0);
  /** Once settled for a user, keep the gate open during auth/token-driven refreshes. */
  const settledUserIdRef = useRef<string | null>(null);

  const setLocationScope = useCallback(
    (scope: ClinicLocationScope) => {
      if (scope === 'all') return;
      setLocationScopeState(scope);
      const orgId = workspace?.organization.id;
      if (orgId && user?.id) {
        void saveStoredLocationScope(user.id, orgId, scope);
      }
    },
    [user?.id, workspace?.organization.id],
  );

  const refreshClinicProfile = useCallback(async () => {
    const userId = user?.id;
    if (!userId || profile?.role !== 'clinic') {
      setClinicProfile(null);
      setWorkspace(null);
      return null;
    }

    const requestId = ++requestRef.current;

    try {
      let nextWorkspace: ClinicWorkspace | null = null;
      if (isClinicGroupsEnabled()) {
        nextWorkspace = await getClinicWorkspace(userId);
      }

      const organizationId = nextWorkspace?.organization.id ?? userId;
      const nextProfile =
        (await getClinicProfileByOrganizationId(organizationId)) ??
        (await getClinicProfile(userId));

      if (requestId !== requestRef.current) return null;
      setWorkspace(nextWorkspace);
      setClinicProfile(nextProfile);

      if (nextWorkspace && userId) {
        const stored = await loadStoredLocationScope(userId, nextWorkspace.organization.id);
        if (stored) {
          setLocationScopeState(stored);
        }
      }

      return nextProfile;
    } catch {
      // Keep the last known profile on refresh failure so uploads (e.g. logo)
      // are not wiped from the UI when a concurrent refresh errors.
      return null;
    }
  }, [user?.id, profile?.role]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isAuthReady) {
        setIsClinicProfileReady(false);
        settledUserIdRef.current = null;
        return;
      }

      if (!user?.id) {
        requestRef.current += 1;
        settledUserIdRef.current = null;
        setClinicProfile(null);
        setWorkspace(null);
        setIsClinicProfileReady(true);
        return;
      }

      if (profile === null) {
        // Auth settled with no profile row — treat as ready so gates can redirect.
        requestRef.current += 1;
        settledUserIdRef.current = null;
        setClinicProfile(null);
        setWorkspace(null);
        setIsClinicProfileReady(true);
        return;
      }

      if (profile.role !== 'clinic') {
        requestRef.current += 1;
        settledUserIdRef.current = null;
        setClinicProfile(null);
        setWorkspace(null);
        setIsClinicProfileReady(true);
        return;
      }

      const requestId = ++requestRef.current;
      const isSoftRefresh = settledUserIdRef.current === user.id;
      // Hard-block SetupGate only on first load for this user. Soft refreshes
      // (e.g. profile identity change after browser-tab token refresh) must not
      // unmount the tab navigator — that resets web tabs to Roles.
      if (!isSoftRefresh) {
        settledUserIdRef.current = null;
        setClinicProfile(null);
        setWorkspace(null);
        setIsClinicProfileReady(false);
      }

      try {
        let nextWorkspace: ClinicWorkspace | null = null;
        if (isClinicGroupsEnabled()) {
          nextWorkspace = await getClinicWorkspace(user.id);
        }

        const organizationId = nextWorkspace?.organization.id ?? user.id;
        const nextProfile =
          (await getClinicProfileByOrganizationId(organizationId)) ??
          (await getClinicProfile(user.id));

        if (cancelled || requestId !== requestRef.current) return;
        setWorkspace(nextWorkspace);
        setClinicProfile(nextProfile);

        if (nextWorkspace) {
          const stored = await loadStoredLocationScope(user.id, nextWorkspace.organization.id);
          if (stored) setLocationScopeState(stored);
        }
      } catch {
        if (!cancelled && requestId === requestRef.current) {
          setClinicProfile(null);
          setWorkspace(null);
        }
      } finally {
        if (!cancelled && requestId === requestRef.current) {
          settledUserIdRef.current = user.id;
          setIsClinicProfileReady(true);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      requestRef.current += 1;
    };
  }, [user?.id, profile, profile?.role, isAuthReady]);

  // The review step no longer finishes clinic setup, so stamp setup_completed_at as soon as the
  // profile is complete. Listings (and fill-in SMS) only include clinics that have it set.
  const autoStampAttemptedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isClinicProfileReady || !clinicProfile || clinicProfile.setup_completed_at) return;
    const isOwner = !workspace?.isGroup || workspace.membership?.role === 'owner';
    if (!isOwner) return;
    if (!isClinicProfileComplete(clinicProfile, { locations: workspace?.locations ?? [] })) return;
    if (autoStampAttemptedForRef.current === clinicProfile.id) return;
    autoStampAttemptedForRef.current = clinicProfile.id;

    void (async () => {
      try {
        await upsertClinicProfile(clinicProfile.id, {
          setup_completed_at: new Date().toISOString(),
        });
        await refreshClinicProfile();
      } catch {
        // Allow a retry on the next profile load; listings stay hidden until this succeeds.
        autoStampAttemptedForRef.current = null;
      }
    })();
  }, [clinicProfile, isClinicProfileReady, refreshClinicProfile, workspace]);

  const accessibleLocations = useMemo(() => {
    if (!workspace) return [];
    return filterLocationsForMembership(workspace.locations, workspace.accessibleLocationIds);
  }, [workspace]);

  // Group clinics always view exactly one location (first by default); there is no
  // combined "all" view. Non-group clinics are unscoped.
  const activeLocationId = useMemo(
    () => (workspace?.isGroup ? resolveActiveLocationId(locationScope, accessibleLocations) : null),
    [accessibleLocations, locationScope, workspace?.isGroup],
  );
  const effectiveLocationScope: ClinicLocationScope = activeLocationId ?? 'all';

  // Primitive key so consumers don't see a new string[] every workspace identity change.
  const scopedLocationIdsKey = useMemo(() => {
    if (!workspace || !workspace.isGroup) return 'all';
    return activeLocationId ?? '';
  }, [activeLocationId, workspace]);

  const scopedLocationIds = useMemo((): 'all' | string[] => {
    if (scopedLocationIdsKey === 'all') return 'all';
    if (!scopedLocationIdsKey) return [];
    return scopedLocationIdsKey.split(',');
  }, [scopedLocationIdsKey]);

  const value = useMemo(() => {
    const isGroup = Boolean(workspace?.isGroup ?? clinicProfile?.account_type === 'group');
    const membershipRole = workspace?.membership?.role;
    // A group account is one login; it is the owner membership when present.
    const isOwner = isGroup ? membershipRole === 'owner' : true;
    const locations = workspace?.locations ?? [];

    return {
      clinicProfile,
      organization: workspace?.organization ?? null,
      membership: workspace?.membership ?? null,
      locations,
      accessibleLocations,
      workspace,
      organizationId: workspace?.organization.id ?? clinicProfile?.organization_id ?? clinicProfile?.id ?? null,
      clinicId: workspace?.organization.id ?? clinicProfile?.id ?? null,
      isOwner,
      isGroup,
      locationScope: effectiveLocationScope,
      setLocationScope,
      scopedLocationIds,
      isClinicProfileReady,
      isProfileComplete: isClinicProfileComplete(clinicProfile, { locations }),
      refreshClinicProfile,
    };
  }, [
    accessibleLocations,
    clinicProfile,
    effectiveLocationScope,
    isClinicProfileReady,
    refreshClinicProfile,
    scopedLocationIds,
    setLocationScope,
    workspace,
  ]);

  return (
    <ClinicProfileContext.Provider value={value}>{children}</ClinicProfileContext.Provider>
  );
}

export function useClinicProfile(): ClinicProfileContextValue {
  const context = useContext(ClinicProfileContext);
  if (!context) {
    throw new Error('useClinicProfile must be used within ClinicProfileProvider');
  }
  return context;
}
