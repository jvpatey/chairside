import { getWorkerRoleTypes } from '@chairside/api';
import { formatRoleTypesLabel } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import Feather from '@expo/vector-icons/Feather';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChairsideWordmark } from '@/components/brand/ChairsideWordmark';
import { ClinicLocationScopeSwitcher } from '@/components/clinic/ClinicLocationScopeSwitcher';
import { getSidebarNavIconColor } from '@/components/navigation/sidebarNavIcons';
import { AccountMenuSheetHeader } from '@/components/navigation/AccountMenuSheetHeader';
import { ActionMenuSheet } from '@/components/ui/ActionMenuSheet';
import { ClinicLogoAvatar } from '@/components/clinic/ClinicLogoAvatar';
import { WorkerProfileAvatar } from '@/components/worker/WorkerProfileAvatar';
import { handleTabBarPress } from '@/components/navigation/handleTabBarPress';
import { useResolvedTabBarFocus } from '@/hooks/useResolvedTabBarFocus';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicBilling } from '@/contexts/ClinicBillingContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useSidebarCollapse } from '@/contexts/SidebarCollapseContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useClinicLogo } from '@/hooks/useClinicLogo';
import { useClinicMemberPhoto } from '@/hooks/useClinicMemberPhoto';
import { useSignOut } from '@/hooks/useSignOut';
import { useProfilePhoto } from '@/hooks/useProfilePhoto';
import { getTextAlertsStatusLabel, getTextAlertsStatusTone } from '@/lib/profileHubSubtitles';
import {
  CLINIC_HOME,
  CLINIC_PROFILE,
  CLINIC_PROFILE_ACCOUNT,
  CLINIC_PROFILE_BILLING,
  CLINIC_PROFILE_NOTIFICATIONS,
  getAdminRouteForRole,
  getPostShiftRoute,
  WORKER_HOME,
  getWorkerFillInAvailabilityRoute,
  WORKER_PROFILE,
  WORKER_PROFILE_PROFESSIONAL,
  WORKER_PROFILE_NOTIFICATIONS,
} from '@/lib/routing';
import { guardClinicPosting } from '@/lib/clinicPostingGuard';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { isPlatformAdminEmail } from '@/lib/platformAdmin';
import {
  TABLET_SIDEBAR_SECTIONS,
  TABLET_SIDEBAR_TAB_ORDER,
} from '@/components/navigation/tabOrder';
import { WEB_SIDEBAR_OUTER_INSET, getTabletTopPadding } from '@/lib/breakpoints';
import { getTabAccentForName } from '@/lib/tabAtmosphereRoutes';
import { resolveAccentColor, resolveAccentSubtle } from '@/lib/accentColors';
import {
  webHover,
  webListRowHoverStyles,
  webOnlyStyle,
  webPointer,
} from '@/lib/webPressableStyles';
import { fontSemibold, useTheme, useThemedStyles } from '@/theme';
import { webMotion } from '@/theme/web';

export {
  TABLET_SIDEBAR_COLLAPSED_WIDTH,
  TABLET_SIDEBAR_WIDTH,
} from '@/components/navigation/sidebarDimensions';

/** Same rounded-rect for nav hit targets and the sliding active pill (expanded + collapsed). */
const SIDEBAR_NAV_ITEM_RADIUS = 10;

function getSidebarRoutes(
  state: BottomTabBarProps['state'],
  descriptors: BottomTabBarProps['descriptors'],
  role: 'worker' | 'clinic',
) {
  const order = TABLET_SIDEBAR_TAB_ORDER[role];

  return (
    state.routes
      .filter((route) => typeof descriptors[route.key]?.options?.tabBarIcon === 'function')
      .filter((route) => order.includes(route.name))
      // Profile stays reachable via the account header — avoid a duplicate nav row.
      .filter((route) => route.name !== 'profile')
      .sort((a, b) => {
        const aIndex = order.indexOf(a.name);
        const bIndex = order.indexOf(b.name);
        if (aIndex === -1 && bIndex === -1) return 0;
        if (aIndex === -1) return 1;
        if (bIndex === -1) return -1;
        return aIndex - bIndex;
      })
  );
}

type SidebarRoute = ReturnType<typeof getSidebarRoutes>[number];

function groupSidebarRoutes(
  routes: SidebarRoute[],
  role: 'worker' | 'clinic',
  useSections: boolean,
): { label: string | null; routes: SidebarRoute[] }[] {
  if (!useSections) {
    return [{ label: null, routes }];
  }

  const routeByName = new Map(routes.map((route) => [route.name, route]));
  const sections = TABLET_SIDEBAR_SECTIONS[role]
    .map((section) => ({
      label: section.label,
      routes: section.routes
        .map((name) => routeByName.get(name))
        .filter((route): route is SidebarRoute => route != null),
    }))
    .filter((section) => section.routes.length > 0);

  const groupedNames = new Set(
    sections.flatMap((section) => section.routes.map((route) => route.name)),
  );
  const ungrouped = routes.filter((route) => !groupedNames.has(route.name));
  if (ungrouped.length > 0) {
    sections.push({ label: null, routes: ungrouped });
  }

  return sections;
}

type TabletSidebarProps = BottomTabBarProps & {
  role: 'worker' | 'clinic';
};

function labelRevealStyle(collapsed: boolean): TextStyle {
  return {
    flex: collapsed ? 0 : 1,
    opacity: collapsed ? 0 : 1,
    maxWidth: collapsed ? 0 : 9999,
    overflow: 'hidden',
    ...webOnlyStyle({
      transitionProperty: 'opacity, max-width',
      transitionDuration: '220ms',
      transitionTimingFunction: 'ease-out',
    } as ViewStyle),
  } as TextStyle;
}

type SidebarActiveIndicator = {
  x: number;
  y: number;
  width: number;
  height: number;
  backgroundColor: string;
  accentColor: string;
  borderRadius: number;
};

export function TabletSidebar({ state, descriptors, navigation, role }: TabletSidebarProps) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { colors, spacing, isDark } = useTheme();
  const { isCollapsed, toggleCollapsed } = useSidebarCollapse();
  const { profile, user } = useAuth();
  const { photoUri } = useProfilePhoto();
  const { logoUri } = useClinicLogo();
  const { photoUri: memberPhotoUri } = useClinicMemberPhoto();
  const {
    clinicProfile,
    isGroup,
    isOwner,
    isProfileComplete,
    locations,
    organization,
    accessibleLocations,
  } = useClinicProfile();
  const { billing } = useClinicBilling();
  const { workerProfile } = useWorkerProfile();
  const isWeb = Platform.OS === 'web';
  const shellRef = useRef<View>(null);
  const navRef = useRef<View>(null);
  const navItemRefs = useRef<Map<string, View>>(new Map());
  const [activeIndicator, setActiveIndicator] = useState<SidebarActiveIndicator | null>(null);
  const [edgeHovered, setEdgeHovered] = useState(false);
  const [accountMenuVisible, setAccountMenuVisible] = useState(false);
  const { signOut } = useSignOut();
  // Collapse control is web-only; native iPad stays expanded.
  const showEdgeCollapse = isWeb && edgeHovered;

  const syncEdgeHover = useCallback(
    (clientX: number | undefined, clientY: number | undefined) => {
      if (!isWeb || clientX == null || clientY == null) return;
      const node = shellRef.current as unknown as HTMLElement | null;
      const rect = node?.getBoundingClientRect?.();
      if (!rect) return;
      const nearRightEdge =
        clientX >= rect.right - 20 &&
        clientX <= rect.right + 20 &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      setEdgeHovered(nearRightEdge);
    },
    [isWeb],
  );

  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;

    const handleMouseMove = (event: MouseEvent) => {
      syncEdgeHover(event.clientX, event.clientY);
    };

    const handleMouseLeave = () => {
      setEdgeHovered(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [isWeb, syncEdgeHover]);

  const styles = useThemedStyles(({ colors, spacing, radii, isDark }) => ({
    outerWeb: {
      flex: 1,
      width: '100%',
      paddingHorizontal: isWeb ? WEB_SIDEBAR_OUTER_INSET : spacing.sm,
      paddingVertical: isWeb ? WEB_SIDEBAR_OUTER_INSET : spacing.sm,
      backgroundColor: 'transparent',
      minHeight: 0,
      position: 'relative',
      overflow: 'visible',
    },
    glassPanel: {
      flex: 1,
      minHeight: 0,
    },
    sidebarWebInner: {
      flex: 1,
      width: '100%',
      backgroundColor: 'transparent',
    },
    sidebarShell: {
      flex: 1,
      minHeight: 0,
      position: 'relative',
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    profileRowExpanded: {
      minHeight: 44,
    },
    profileHeaderWrap: {
      flex: 1,
      minWidth: 0,
    },
    toggleButton: {
      width: 36,
      height: 36,
      borderRadius: radii.sm,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.fillSubtle,
      ...webPointer(),
    },
    toggleHovered: webListRowHoverStyles(colors),
    togglePressed: { opacity: 0.88 },
    sidebarEdgeZone: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: -14,
      width: 28,
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 100,
      overflow: 'visible',
      pointerEvents: 'box-none',
    },
    sidebarEdgeCollapseButton: {
      width: 28,
      height: 28,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      ...webPointer(),
      ...(isWeb
        ? webOnlyStyle({
            transitionProperty: 'opacity, transform',
            transitionDuration: '160ms',
            transitionTimingFunction: 'ease-out',
            boxShadow: isDark
              ? '0 2px 10px rgba(0, 0, 0, 0.35)'
              : '0 2px 10px rgba(15, 23, 42, 0.12)',
          } as ViewStyle)
        : {}),
    },
    sidebarEdgeCollapseButtonVisible: {
      opacity: 1,
      transform: [{ translateX: 0 }],
    },
    sidebarEdgeCollapseButtonHidden: isWeb
      ? webOnlyStyle({
          opacity: 0,
          pointerEvents: 'none',
          transform: [{ translateX: 4 }],
        } as ViewStyle)
      : {},
    brandSection: {
      flexShrink: 0,
      paddingBottom: spacing.sm,
      marginBottom: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
      gap: spacing.sm,
    },
    brandSectionCollapsed: {
      alignItems: 'center',
      width: '100%',
      // Do not clip here — the stacked wordmark ascenders + morph swing need room.
      overflow: 'visible',
    },
    brandWordmarkWrap: {
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
      minHeight: 36,
      justifyContent: 'center',
    },
    brandWordmarkCollapsed: {
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      paddingVertical: spacing.sm,
      // Stacked "chair" / "side" lockup is taller than the inline mark.
      minHeight: 56,
      overflow: 'visible',
    },
    accountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      paddingVertical: 8,
      paddingHorizontal: spacing.sm,
      borderRadius: SIDEBAR_NAV_ITEM_RADIUS,
      marginBottom: 0,
      overflow: 'visible',
      ...webPointer(),
    },
    accountRowCollapsed: {
      justifyContent: 'center',
      alignSelf: 'center',
      width: 40,
      height: 40,
      paddingHorizontal: 0,
      paddingVertical: 0,
      gap: 0,
    },
    accountRowLabel: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500' as const,
      color: colors.labelPrimary,
    },
    accountRowMeta: {
      fontSize: 11,
      lineHeight: 14,
      color: colors.labelTertiary,
      marginTop: 1,
    },
    accountRowAvatar: {
      flexShrink: 0,
    },
    accountRowText: {
      flex: 1,
      minWidth: 0,
      flexShrink: 1,
      justifyContent: 'center',
    },
    profileToggleAlone: {
      alignItems: 'flex-end',
      marginTop: spacing.xs,
      paddingRight: 2,
    },
    profileToggleAloneCollapsed: {
      alignItems: 'center',
      marginTop: spacing.xs,
    },
    planScopeWrap: {
      gap: 4,
      minWidth: 0,
      marginTop: 8,
    },
    planScopeEyebrow: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '600',
      color: colors.labelSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    planScopeTriggerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minWidth: 0,
    },
    planScopeTrigger: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minWidth: 0,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.fillSubtle,
      ...webPointer(),
    },
    planScopeTriggerPressed: {
      opacity: 0.88,
    },
    planScopeLabel: {
      flex: 1,
      minWidth: 0,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fontSemibold,
      fontWeight: '600',
      color: colors.labelPrimary,
    },
    nav: {
      flex: 1,
      gap: 0,
      paddingTop: spacing.xs,
      ...(isWeb ? { position: 'relative' as const } : null),
    },
    slidingIndicator: {
      position: 'absolute',
      top: 0,
      left: 0,
      zIndex: 0,
      overflow: 'hidden',
      ...webOnlyStyle({
        transitionProperty: 'transform, width, height, opacity, background-color, border-radius',
        transitionDuration: webMotion.normal,
        transitionTimingFunction: webMotion.easingOut,
        willChange: 'transform, width, height',
      } as ViewStyle),
    },
    slidingIndicatorAccent: {
      position: 'absolute',
      left: 0,
      top: 8,
      bottom: 8,
      width: 3,
      borderRadius: radii.pill,
    },
    navCollapsed: {
      alignItems: 'center',
      gap: spacing.sm,
    },
    sectionGroup: {
      gap: spacing.sm,
    },
    sectionDivider: {
      height: 0.5,
      marginVertical: spacing.sm,
      marginHorizontal: spacing.sm,
      backgroundColor: colors.separator,
    },
    sectionLabel: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.labelSecondary,
      paddingHorizontal: spacing.sm,
      paddingTop: spacing.xs,
      paddingBottom: 2,
    },
    footer: {
      flexShrink: 0,
      borderTopWidth: 0.5,
      borderTopColor: colors.separator,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      marginTop: spacing.sm,
      gap: spacing.sm,
    },
    footerCollapsed: {
      alignItems: 'center',
      gap: spacing.sm,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 40,
      paddingVertical: 9,
      paddingHorizontal: spacing.sm,
      borderRadius: SIDEBAR_NAV_ITEM_RADIUS,
      position: 'relative',
      overflow: 'hidden',
      zIndex: 1,
      ...webPointer(),
      ...(isWeb
        ? webOnlyStyle({
            transitionProperty: 'background-color, transform',
            transitionDuration: '160ms',
            transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
          } as ViewStyle)
        : {}),
    },
    itemHovered: {
      backgroundColor: colors.fillSubtle,
      ...webOnlyStyle({
        transform: [{ translateX: 1 }],
      } as ViewStyle),
    },
    accentBar: {
      position: 'absolute',
      left: 0,
      top: 6,
      bottom: 6,
      width: 2,
      borderRadius: radii.pill,
    },
    itemCollapsed: {
      justifyContent: 'center',
      alignSelf: 'center',
      width: 40,
      height: 40,
      minHeight: 40,
      paddingHorizontal: 0,
      paddingVertical: 0,
      gap: 0,
    },
    itemActive: {
      backgroundColor: colors.fillSubtle,
    },
    itemActiveHovered: webOnlyStyle({
      backgroundColor: colors.fillSubtle,
    } as ViewStyle),
    itemPressed: {
      opacity: 0.85,
    },
    iconWrap: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    label: {
      flex: 1,
      fontSize: 14,
      fontWeight: '500',
      color: colors.labelPrimary,
    },
    labelActive: {
      fontWeight: '600',
      color: colors.labelPrimary,
    },
    /** Utility rows (Credits, Settings) sit quieter than the main nav. */
    labelQuiet: {
      fontWeight: '400',
      color: colors.labelSecondary,
    },
    topActions: {
      flexShrink: 0,
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    postButton: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      gap: spacing.xs,
      minHeight: 40,
      borderRadius: radii.sm,
      backgroundColor: colors.secondary,
      paddingHorizontal: spacing.sm,
      ...webPointer(),
    },
    postButtonCollapsed: {
      width: 40,
      alignSelf: 'center' as const,
      paddingHorizontal: 0,
    },
    postButtonHovered: {
      opacity: 0.92,
    },
    postButtonPressed: {
      opacity: 0.85,
    },
    postButtonLabel: {
      fontFamily: fontSemibold,
      fontSize: 14,
      fontWeight: '600' as const,
      color: colors.secondaryOnSecondary,
    },
    badge: {
      minWidth: 20,
      height: 20,
      borderRadius: radii.pill,
      paddingHorizontal: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.destructive,
    },
    badgeCollapsed: {
      position: 'absolute',
      top: -4,
      right: -8,
      minWidth: 16,
      height: 16,
      borderRadius: radii.pill,
      paddingHorizontal: 4,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryOnPrimary,
    },
    sidebarFlat: {
      flex: 1,
      minHeight: 0,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.separator,
      backgroundColor: colors.backgroundGrouped,
      overflow: 'visible',
    },
    badgeTextCollapsed: {
      fontSize: 9,
    },
  }));

  const visibleRoutes = getSidebarRoutes(state, descriptors, role);
  const { isRouteFocused } = useResolvedTabBarFocus(state, visibleRoutes, role);
  const focusedNavRouteKey = useMemo(() => {
    const focusedRoute = visibleRoutes.find((route) => {
      const routeIndex = state.routes.findIndex((entry) => entry.key === route.key);
      return isRouteFocused(route.name, routeIndex);
    });
    return focusedRoute?.key ?? null;
  }, [isRouteFocused, state.routes, visibleRoutes]);

  const syncActiveIndicator = useCallback(() => {
    if (!isWeb || !focusedNavRouteKey) {
      setActiveIndicator(null);
      return;
    }

    const itemNode = navItemRefs.current.get(focusedNavRouteKey);
    const navNode = navRef.current;
    if (!itemNode || !navNode) return;

    const focusedRoute = visibleRoutes.find((route) => route.key === focusedNavRouteKey);
    if (!focusedRoute) return;

    const tabAccent = getTabAccentForName(focusedRoute.name);
    const accentColor = resolveAccentColor(colors, tabAccent);
    const backgroundColor = resolveAccentSubtle(colors, tabAccent);

    itemNode.measureLayout(
      navNode,
      (x, y, width, height) => {
        setActiveIndicator({
          x,
          y,
          width,
          height,
          backgroundColor,
          accentColor,
          borderRadius: SIDEBAR_NAV_ITEM_RADIUS,
        });
      },
      () => {},
    );
  }, [colors, focusedNavRouteKey, isCollapsed, isWeb, visibleRoutes]);

  useLayoutEffect(() => {
    if (!isWeb) return;
    const frame = requestAnimationFrame(() => {
      syncActiveIndicator();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusedNavRouteKey, isCollapsed, isWeb, pathname, visibleRoutes.length, syncActiveIndicator]);

  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const handleResize = () => {
      syncActiveIndicator();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isWeb, syncActiveIndicator]);

  const profileHref = role === 'worker' ? WORKER_PROFILE : CLINIC_PROFILE;
  // Billing lives under /profile/billing. Keep it from also highlighting Settings.
  const isBillingActive = pathname.includes('/profile/billing');
  const isProfileActive = pathname.includes('/profile') && !isBillingActive;
  const isAdminActive = pathname.includes('/admin');
  // Owner-only: staff cannot buy fill-in credits.
  const showBillingEntry = role === 'clinic' && isOwner;
  const showAdminEntry = isPlatformAdminEmail(user?.email);

  const clinicGroupName = organization?.name?.trim() || clinicProfile?.clinic_name?.trim() || null;
  const profileName =
    role === 'worker'
      ? profile?.display_name
      : isGroup
        ? clinicGroupName
        : clinicProfile?.clinic_name?.trim() || null;
  const profileSubtitle =
    role === 'worker'
      ? (workerProfile && formatRoleTypesLabel(getWorkerRoleTypes(workerProfile))) ||
        'Dental professional'
      : isGroup
        ? 'Dental group'
        : [clinicProfile?.city, clinicProfile?.province].filter(Boolean).join(', ') ||
          'Dental practice';
  const profileMeta = null;

  // Same guard as the Fill-ins screen: incomplete profiles get setup prompts, not the form.
  const handlePostFillInPress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    guardClinicPosting({
      isProfileComplete,
      clinicProfile,
      locations,
      isGroup,
      target: getPostShiftRoute('fill-ins-tab'),
      onAllowed: (href) => router.push(href),
    });
  };

  const handleToggleCollapse = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleCollapsed();
  };

  const openAccountMenu = () => {
    setAccountMenuVisible(true);
  };

  const accountMenuHeader = (
    <AccountMenuSheetHeader
      role={role}
      displayName={profileName ?? 'Account'}
      subtitle={profileSubtitle}
      meta={profileMeta}
      email={user?.email}
      avatarKind={role === 'worker' || (role === 'clinic' && isGroup) ? 'worker' : 'clinic'}
      photoUri={role === 'worker' ? photoUri : isGroup ? memberPhotoUri : logoUri}
      isGroup={role === 'clinic' && isGroup}
      locationCount={
        role === 'clinic' && isGroup
          ? (billing?.locationCount ?? accessibleLocations.length)
          : undefined
      }
    />
  );

  const accountMenuActions = [
    {
      label: role === 'worker' ? 'Profile' : 'Account',
      icon: <Ionicons name="person-outline" size={20} color={colors.labelSecondary} />,
      onPress: () => {
        router.push(role === 'worker' ? WORKER_PROFILE_PROFESSIONAL : CLINIC_PROFILE_ACCOUNT);
      },
    },
    ...(role === 'worker'
      ? [
          {
            label: 'Text alerts',
            detail: getTextAlertsStatusLabel(workerProfile),
            detailColor: (() => {
              const tone = getTextAlertsStatusTone(workerProfile);
              if (tone === 'on') return colors.success;
              if (tone === 'needs_phone') return colors.warning;
              return colors.labelTertiary;
            })(),
            icon: (
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={20}
                color={colors.labelSecondary}
              />
            ),
            onPress: () => {
              router.push(getWorkerFillInAvailabilityRoute('profile'));
            },
          },
          {
            label: 'Notifications',
            icon: <Ionicons name="notifications-outline" size={20} color={colors.labelSecondary} />,
            onPress: () => {
              router.push(WORKER_PROFILE_NOTIFICATIONS);
            },
          },
        ]
      : [
          {
            label: 'Notifications',
            icon: <Ionicons name="notifications-outline" size={20} color={colors.labelSecondary} />,
            onPress: () => {
              router.push(CLINIC_PROFILE_NOTIFICATIONS);
            },
          },
        ]),
    {
      label: 'Sign out',
      destructive: true,
      sectionBreakBefore: true,
      icon: <Ionicons name="log-out-outline" size={20} color={colors.destructive} />,
      onPress: () => {
        signOut();
      },
    },
  ];

  const panelPadding = {
    paddingHorizontal: isCollapsed ? spacing.xs : spacing.md,
    paddingTop: getTabletTopPadding(insets.top, { applyIosFloor: Platform.OS === 'ios' }),
    paddingBottom: Math.max(insets.bottom, spacing.md),
    ...(isWeb
      ? webOnlyStyle({
          transitionProperty: 'padding-left, padding-right',
          transitionDuration: '220ms',
          transitionTimingFunction: 'ease-out',
        } as ViewStyle)
      : {}),
  };

  const sidebarSections = groupSidebarRoutes(visibleRoutes, role, isWeb && !isCollapsed);

  const renderSidebarNavItem = (route: SidebarRoute) => {
    const { options } = descriptors[route.key];
    const routeIndex = state.routes.findIndex((r) => r.key === route.key);
    const isFocused = isRouteFocused(route.name, routeIndex);
    const tabAccent = getTabAccentForName(route.name);
    const activeColor = resolveAccentColor(colors, tabAccent);
    const activeBackground = resolveAccentSubtle(colors, tabAccent);
    const iconColor = getSidebarNavIconColor(colors, tabAccent, isFocused);
    const iconSize = 20;
    const itemLabel = options.tabBarAccessibilityLabel ?? options.title ?? route.name;
    const titleLabel = options.title ?? route.name;

    const onPress = () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      handleTabBarPress({
        route,
        navigation,
        state,
        isFocused,
        pathname,
        role,
      });
    };

    const onLongPress = () => {
      navigation?.emit?.({
        type: 'tabLongPress',
        target: route.key,
      });
    };

    const badge = options.tabBarBadge;
    const hasBadge = badge != null && badge !== 0 && !isFocused;

    return (
      <Pressable
        key={route.key}
        ref={(node) => {
          if (node) {
            navItemRefs.current.set(route.key, node);
          } else {
            navItemRefs.current.delete(route.key);
          }
        }}
        accessibilityRole="button"
        accessibilityState={isFocused ? { selected: true } : {}}
        accessibilityLabel={itemLabel}
        {...(isCollapsed && isWeb ? webOnlyStyle({ title: titleLabel } as ViewStyle) : {})}
        onPress={onPress}
        onLongPress={onLongPress}
        onLayout={() => {
          if (isWeb && isFocused) {
            syncActiveIndicator();
          }
        }}
        style={({ pressed, hovered }) => [
          styles.item,
          isCollapsed && styles.itemCollapsed,
          !isWeb && !isCollapsed && isFocused && { backgroundColor: activeBackground },
          isWeb && hovered && !pressed && !isFocused && styles.itemHovered,
          isWeb && hovered && !pressed && isFocused && !isCollapsed && styles.itemActiveHovered,
          pressed && styles.itemPressed,
        ]}
      >
        {!isWeb && isFocused ? (
          <View style={[styles.accentBar, { backgroundColor: activeColor }]} />
        ) : null}
        <View style={styles.iconWrap}>
          {options.tabBarIcon?.({ focused: isFocused, color: iconColor, size: iconSize })}
          {hasBadge && isCollapsed ? (
            <View style={[styles.badge, styles.badgeCollapsed]}>
              <Text style={[styles.badgeText, styles.badgeTextCollapsed]}>{badge}</Text>
            </View>
          ) : null}
        </View>
        {!isCollapsed ? (
          <Text
            style={[
              styles.label,
              isFocused && [styles.labelActive, { color: activeColor }],
              labelRevealStyle(isCollapsed),
            ]}
            numberOfLines={1}
            accessibilityElementsHidden={isCollapsed}
            importantForAccessibility={isCollapsed ? 'no' : 'auto'}
          >
            {titleLabel}
          </Text>
        ) : null}
        {hasBadge && !isCollapsed ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const accountMenuAccessibilityLabel = profileMeta
    ? `Account menu, ${profileName ?? 'Account'}, ${profileMeta}`
    : `Account menu, ${profileName ?? 'Account'}`;

  const handleAccountMenuPress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openAccountMenu();
  };

  const accountAvatarKind =
    role === 'worker' || (role === 'clinic' && isGroup) ? 'worker' : 'clinic';
  const accountPhotoUri = role === 'worker' ? photoUri : isGroup ? memberPhotoUri : logoUri;

  const sidebarContent = (
    <>
      <View style={[styles.brandSection, isCollapsed && styles.brandSectionCollapsed]}>
        <View style={[styles.brandWordmarkWrap, isCollapsed && styles.brandWordmarkCollapsed]}>
          <ChairsideWordmark
            collapsed={isCollapsed}
            onPress={() => router.push(role === 'worker' ? WORKER_HOME : CLINIC_HOME)}
          />
        </View>
      </View>

      {role === 'clinic' ? (
        <View style={styles.topActions}>
          {isGroup && !isCollapsed ? <ClinicLocationScopeSwitcher placement="sidebar" /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Post fill-in"
            onPress={handlePostFillInPress}
            style={({ pressed, hovered }) => [
              styles.postButton,
              isCollapsed && styles.postButtonCollapsed,
              isWeb && hovered && !pressed && styles.postButtonHovered,
              pressed && styles.postButtonPressed,
            ]}
            {...(isCollapsed && isWeb ? webOnlyStyle({ title: 'Post fill-in' } as ViewStyle) : {})}
          >
            <Ionicons name={FILL_IN_ICON.outline} size={18} color={colors.secondaryOnSecondary} />
            {!isCollapsed ? <Text style={styles.postButtonLabel}>Post fill-in</Text> : null}
          </Pressable>
        </View>
      ) : null}

      <View
        ref={navRef}
        style={[styles.nav, isCollapsed && styles.navCollapsed]}
        onLayout={() => {
          if (isWeb) {
            syncActiveIndicator();
          }
        }}
      >
        {isWeb && activeIndicator ? (
          <View
            pointerEvents="none"
            style={[
              styles.slidingIndicator,
              {
                width: activeIndicator.width,
                height: activeIndicator.height,
                backgroundColor: activeIndicator.backgroundColor,
                borderRadius: activeIndicator.borderRadius,
                transform: [{ translateX: activeIndicator.x }, { translateY: activeIndicator.y }],
              },
            ]}
          >
            {!isCollapsed ? (
              <View
                style={[
                  styles.slidingIndicatorAccent,
                  { backgroundColor: activeIndicator.accentColor },
                ]}
              />
            ) : null}
          </View>
        ) : null}
        {sidebarSections.map((section, sectionIndex) => (
          <View
            key={section.routes[0]?.name ?? `section-${sectionIndex}`}
            style={styles.sectionGroup}
          >
            {sectionIndex > 0 && !isCollapsed ? <View style={styles.sectionDivider} /> : null}
            {!isCollapsed && section.label ? (
              <Text style={styles.sectionLabel}>{section.label}</Text>
            ) : null}
            {section.routes.map((route) => renderSidebarNavItem(route))}
          </View>
        ))}
      </View>

      <View style={[styles.footer, isCollapsed && styles.footerCollapsed]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountMenuAccessibilityLabel}
          onPress={handleAccountMenuPress}
          style={({ pressed, hovered }) => [
            styles.accountRow,
            isCollapsed && styles.accountRowCollapsed,
            webHover(hovered, pressed, styles.itemHovered),
            pressed && styles.itemPressed,
          ]}
          {...(isCollapsed && isWeb
            ? webOnlyStyle({ title: profileName ?? 'Account' } as ViewStyle)
            : {})}
        >
          <View style={styles.accountRowAvatar}>
            {accountAvatarKind === 'worker' ? (
              <WorkerProfileAvatar displayName={profileName} photoUri={accountPhotoUri} size={22} />
            ) : (
              <ClinicLogoAvatar
                clinicName={profileName ?? 'Clinic'}
                logoUri={accountPhotoUri}
                size={22}
              />
            )}
          </View>
          {!isCollapsed ? (
            <View style={styles.accountRowText}>
              <Text style={styles.accountRowLabel} numberOfLines={1}>
                {profileName?.trim() || 'Account'}
              </Text>
              {profileSubtitle ? (
                <Text style={styles.accountRowMeta} numberOfLines={1}>
                  {profileSubtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Pressable>
        {showAdminEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={isAdminActive ? { selected: true } : {}}
            accessibilityLabel="Admin"
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push(getAdminRouteForRole(role));
            }}
            style={({ pressed, hovered }) => [
              styles.item,
              isCollapsed && styles.itemCollapsed,
              !isCollapsed && isAdminActive && styles.itemActive,
              isWeb &&
                hovered &&
                !pressed &&
                (isCollapsed
                  ? styles.itemHovered
                  : isAdminActive
                    ? styles.itemActiveHovered
                    : styles.itemHovered),
              pressed && styles.itemPressed,
            ]}
            {...(isCollapsed && isWeb ? webOnlyStyle({ title: 'Admin' } as ViewStyle) : {})}
          >
            <View style={styles.iconWrap}>
              <Ionicons
                name={isAdminActive ? 'stats-chart' : 'stats-chart-outline'}
                size={20}
                color={getSidebarNavIconColor(colors, 'primary', isAdminActive)}
              />
            </View>
            {!isCollapsed ? (
              <Text
                style={[
                  styles.label,
                  isAdminActive && styles.labelActive,
                  labelRevealStyle(isCollapsed),
                ]}
                accessibilityElementsHidden={isCollapsed}
                importantForAccessibility={isCollapsed ? 'no' : 'auto'}
              >
                Admin
              </Text>
            ) : null}
          </Pressable>
        ) : null}
        {showBillingEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={isBillingActive ? { selected: true } : {}}
            accessibilityLabel="Credits"
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push(CLINIC_PROFILE_BILLING);
            }}
            style={({ pressed, hovered }) => [
              styles.item,
              isCollapsed && styles.itemCollapsed,
              !isCollapsed && isBillingActive && styles.itemActive,
              isWeb &&
                hovered &&
                !pressed &&
                (isCollapsed
                  ? styles.itemHovered
                  : isBillingActive
                    ? styles.itemActiveHovered
                    : styles.itemHovered),
              pressed && styles.itemPressed,
            ]}
            {...(isCollapsed && isWeb ? webOnlyStyle({ title: 'Credits' } as ViewStyle) : {})}
          >
            <View style={styles.iconWrap}>
              <Ionicons
                name={isBillingActive ? 'card' : 'card-outline'}
                size={20}
                color={
                  isBillingActive
                    ? getSidebarNavIconColor(colors, 'primary', true)
                    : colors.labelTertiary
                }
              />
            </View>
            {!isCollapsed ? (
              <Text
                style={[
                  styles.label,
                  isBillingActive ? styles.labelActive : styles.labelQuiet,
                  labelRevealStyle(isCollapsed),
                ]}
                accessibilityElementsHidden={isCollapsed}
                importantForAccessibility={isCollapsed ? 'no' : 'auto'}
              >
                Credits
              </Text>
            ) : null}
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={isProfileActive ? { selected: true } : {}}
          accessibilityLabel="Settings"
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push(profileHref);
          }}
          style={({ pressed, hovered }) => [
            styles.item,
            isCollapsed && styles.itemCollapsed,
            !isCollapsed && isProfileActive && styles.itemActive,
            isWeb &&
              hovered &&
              !pressed &&
              (isCollapsed
                ? styles.itemHovered
                : isProfileActive
                  ? styles.itemActiveHovered
                  : styles.itemHovered),
            pressed && styles.itemPressed,
          ]}
          {...(isCollapsed && isWeb ? webOnlyStyle({ title: 'Settings' } as ViewStyle) : {})}
        >
          <View style={styles.iconWrap}>
            <Ionicons
              name={isProfileActive ? 'settings' : 'settings-outline'}
              size={20}
              color={
                isProfileActive
                  ? getSidebarNavIconColor(colors, 'primary', true)
                  : colors.labelTertiary
              }
            />
          </View>
          {!isCollapsed ? (
            <Text
              style={[
                styles.label,
                isProfileActive ? styles.labelActive : styles.labelQuiet,
                labelRevealStyle(isCollapsed),
              ]}
              accessibilityElementsHidden={isCollapsed}
              importantForAccessibility={isCollapsed ? 'no' : 'auto'}
            >
              Settings
            </Text>
          ) : null}
        </Pressable>
      </View>
    </>
  );

  const renderEdgeCollapseControl = () => {
    if (!isWeb) return null;
    return (
      <View style={styles.sidebarEdgeZone} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onPress={handleToggleCollapse}
          style={({ pressed, hovered }) => [
            styles.sidebarEdgeCollapseButton,
            showEdgeCollapse
              ? styles.sidebarEdgeCollapseButtonVisible
              : styles.sidebarEdgeCollapseButtonHidden,
            webHover(hovered, pressed, styles.toggleHovered),
            pressed && styles.togglePressed,
          ]}
        >
          <Feather
            name={isCollapsed ? 'chevrons-right' : 'chevrons-left'}
            size={16}
            color={colors.labelSecondary}
          />
        </Pressable>
      </View>
    );
  };

  const renderSidebarShell = (padding: ViewStyle) => (
    <View
      ref={shellRef}
      style={[
        styles.sidebarFlat,
        padding,
        { position: 'relative', flex: 1, alignSelf: 'stretch' as const },
      ]}
    >
      {sidebarContent}
      {renderEdgeCollapseControl()}
    </View>
  );

  if (isWeb) {
    return (
      <>
        <View style={[styles.outerWeb, isCollapsed && { paddingHorizontal: spacing.xs }]}>
          {renderSidebarShell(panelPadding)}
        </View>
        <ActionMenuSheet
          visible={accountMenuVisible}
          headerContent={accountMenuHeader}
          actions={accountMenuActions}
          onClose={() => setAccountMenuVisible(false)}
        />
      </>
    );
  }

  return (
    <>
      <View style={[styles.sidebarShell, { backgroundColor: 'transparent' }]}>
        {renderSidebarShell(panelPadding)}
      </View>
      <ActionMenuSheet
        visible={accountMenuVisible}
        headerContent={accountMenuHeader}
        actions={accountMenuActions}
        onClose={() => setAccountMenuVisible(false)}
      />
    </>
  );
}
