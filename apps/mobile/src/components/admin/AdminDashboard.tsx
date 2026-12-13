import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AdminStatsForbiddenError,
  fetchAdminStats,
  type AdminStatsPayload,
} from '@chairside/api';

import { AdminCollapsibleSection } from '@/components/admin/AdminCollapsibleSection';
import type { AdminDeleteTarget } from '@/components/admin/AdminDeleteAccountDialog';
import { AdminDeniedState } from '@/components/admin/AdminDeniedState';
import { AdminDirectoryPanel } from '@/components/admin/AdminDirectoryPanel';
import { AdminFilledPlacementList } from '@/components/admin/AdminFilledPlacementList';
import { AdminDistributionBars } from '@/components/admin/AdminDistributionBars';
import { AdminKpiCard } from '@/components/admin/AdminKpiCard';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminProductMixCard } from '@/components/admin/AdminProductMixCard';
import { AdminSourcedListingsPanel } from '@/components/admin/AdminSourcedListingsPanel';
import {
  formatAdminAccountType,
  formatAdminRelativeTime,
  formatAdminRoleLabel,
  getRoleBarColor,
} from '@/components/admin/adminLabels';
import { ChairsideBrandText } from '@/components/brand/ChairsideWordmark';
import { FadeInSection } from '@/components/dashboard/FadeInSection';
import { useMobileTabDockInset } from '@/components/navigation/mobileTabDockInset';
import { PageTabBar } from '@/components/ui/PageTabBar';
import { getWebTabletContentTopPadding } from '@/lib/breakpoints';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { webHover, webPointer } from '@/lib/webPressableStyles';
import { fontBold, fontSemibold, useTheme, useThemedStyles } from '@/theme';

type LoadState =
  | { status: 'loading' }
  | { status: 'forbidden' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AdminStatsPayload };

type AdminPageTab = 'stats' | 'listings';

const ADMIN_PAGE_TABS: { value: AdminPageTab; label: string }[] = [
  { value: 'stats', label: 'Overview' },
  { value: 'listings', label: 'Sourced listings' },
];

export function AdminDashboard() {
  const { colors, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isTablet, isCompact } = useResponsiveLayout();
  const tabDockInset = useMobileTabDockInset();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [pageTab, setPageTab] = useState<AdminPageTab>('stats');

  const topPadding = isTablet
    ? getWebTabletContentTopPadding(insets.top)
    : insets.top + 16;
  const bottomPadding = Math.max(tabDockInset, 32) + 24;
  const stackMid = width < 900;
  const titleSize = isCompact ? 24 : 28;

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    scroll: {
      flex: 1,
      backgroundColor: colors.backgroundGrouped,
    },
    content: {
      width: '100%',
      maxWidth: 1160,
      alignSelf: 'center',
      gap: spacing.lg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
      flexWrap: 'wrap',
    },
    headerText: {
      gap: spacing.sm,
      flex: 1,
    },
    title: {
      fontFamily: fontBold,
      letterSpacing: -0.6,
      color: colors.labelPrimary,
    },
    titleSuffix: {
      fontFamily: fontBold,
      letterSpacing: -0.6,
      color: colors.labelPrimary,
    },
    subtitle: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelTertiary,
      lineHeight: 18,
    },
    visionChipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 4,
    },
    visionChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    visionChipText: {
      fontFamily: fontSemibold,
      fontSize: 11,
      color: colors.labelSecondary,
    },
    refreshBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      ...webPointer(),
    },
    refreshHovered: {
      backgroundColor: colors.fillSubtle,
    },
    refreshLabel: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.primary,
    },
    kpiRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    mid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
      alignItems: 'stretch',
    },
  }));

  const contentStyle = [
    styles.content,
    {
      paddingHorizontal: isCompact ? spacing.md : spacing.lg,
      paddingTop: topPadding,
      paddingBottom: bottomPadding,
      gap: isCompact ? spacing.md : spacing.lg,
    },
  ];

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setState({ status: 'loading' });

    try {
      const data = await fetchAdminStats();
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof AdminStatsForbiddenError) {
        setState({ status: 'forbidden' });
      } else {
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Could not load admin stats.',
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const handleAccountDeleted = useCallback(
    (target: AdminDeleteTarget) => {
      setState((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              data: {
                ...current.data,
                clinics: current.data.clinics.filter((row) => row.id !== target.id),
                professionals: current.data.professionals.filter((row) => row.id !== target.id),
              },
            }
          : current,
      );
      void load(true);
    },
    [load],
  );

  const roleItems = useMemo(() => {
    if (state.status !== 'ready') return [];
    return state.data.professionalsByRole.map((row, index) => ({
      key: row.role,
      label: formatAdminRoleLabel(row.role),
      count: row.count,
      color: getRoleBarColor(index, colors),
    }));
  }, [colors, state]);

  const accountItems = useMemo(() => {
    if (state.status !== 'ready') return [];
    return state.data.accountTypeMix.map((row, index) => ({
      key: row.accountType,
      label: formatAdminAccountType(row.accountType),
      count: row.count,
      color: getRoleBarColor(index, colors),
    }));
  }, [colors, state]);

  if (state.status === 'loading') {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={contentStyle}>
        <AdminLoadingSkeleton compact={isCompact} />
      </ScrollView>
    );
  }

  if (state.status === 'forbidden') {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={contentStyle}>
        <AdminDeniedState />
      </ScrollView>
    );
  }

  if (state.status === 'error') {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={contentStyle}>
        <AdminDeniedState title="Couldn’t load stats" message={state.message} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          onPress={() => void load(false)}
          style={({ hovered, pressed }) => [
            styles.refreshBtn,
            webHover(hovered, pressed, styles.refreshHovered),
          ]}>
          <Ionicons name="refresh" size={16} color={colors.primary} />
          <Text style={styles.refreshLabel}>Try again</Text>
        </Pressable>
      </ScrollView>
    );
  }

  const { data } = state;
  const isListingsTab = pageTab === 'listings';
  const priceLabel = `CA$${data.product.creditPriceCad.toFixed(2)}`;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={contentStyle}>
      <FadeInSection>
        <View style={styles.header}>
          <View style={[styles.headerText, !isCompact && { minWidth: 220 }]}>
            <Text style={[styles.title, { fontSize: titleSize }]} accessibilityRole="header">
              <ChairsideBrandText variant="inherit" />
              <Text style={[styles.titleSuffix, { fontSize: titleSize }]}>
                {isListingsTab ? ' Listings' : ' Ops'}
              </Text>
            </Text>
            <Text style={styles.subtitle}>
              {isListingsTab
                ? 'Sourced roles and fill-ins without a clinic login'
                : `SMS-first coverage · Updated ${formatAdminRelativeTime(data.generatedAt)}`}
            </Text>
            {!isListingsTab ? (
              <View style={styles.visionChipRow}>
                <View style={styles.visionChip}>
                  <Text style={styles.visionChipText}>No subscriptions</Text>
                </View>
                <View style={styles.visionChip}>
                  <Text style={styles.visionChipText}>
                    {data.product.freeAllowance} free fill-ins / clinic
                  </Text>
                </View>
                <View style={styles.visionChip}>
                  <Text style={styles.visionChipText}>{priceLabel} per credit</Text>
                </View>
              </View>
            ) : null}
          </View>
          {!isListingsTab ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh stats"
              disabled={refreshing}
              onPress={() => void load(true)}
              style={({ hovered, pressed }) => [
                styles.refreshBtn,
                webHover(hovered, pressed, styles.refreshHovered),
                refreshing && { opacity: 0.6 },
              ]}>
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={styles.refreshLabel}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
            </Pressable>
          ) : null}
        </View>
      </FadeInSection>

      <FadeInSection delayMs={20}>
        <PageTabBar
          options={ADMIN_PAGE_TABS}
          selected={pageTab}
          onChange={setPageTab}
          density={isCompact ? 'compact' : 'default'}
        />
      </FadeInSection>

      {isListingsTab ? (
        <FadeInSection delayMs={40}>
          <AdminSourcedListingsPanel />
        </FadeInSection>
      ) : (
        <>
          <FadeInSection delayMs={40}>
            <AdminCollapsibleSection
              title="People"
              subtitle="Setup-complete accounts on the platform">
              <View style={styles.kpiRow}>
                <AdminKpiCard
                  label="Professionals"
                  value={data.kpis.professionals}
                  accent="primary"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Clinics"
                  value={data.kpis.clinics}
                  accent="secondary"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="New (7 days)"
                  value={data.kpis.signups7d}
                  accent="tertiary"
                  hint="All signups"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="New (30 days)"
                  value={data.kpis.signups30d}
                  accent="warning"
                  hint="All signups"
                  compact={isCompact}
                />
              </View>
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={70}>
            <AdminCollapsibleSection
              title="Fill-in coverage"
              subtitle="Clinic-owned vs sourced (admin-posted) fill-ins">
              <View style={styles.kpiRow}>
                <AdminKpiCard
                  label="Live clinic fill-ins"
                  value={data.kpis.liveClinicFillIns}
                  accent="primary"
                  hint="Charged when live"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Live sourced"
                  value={data.kpis.liveSourcedFillIns}
                  accent="secondary"
                  hint="No clinic login"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Filled clinic"
                  value={data.kpis.filledClinicFillIns}
                  accent="tertiary"
                  hint="Cover confirmed"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Filled sourced"
                  value={data.kpis.filledSourcedFillIns}
                  accent="warning"
                  compact={isCompact}
                />
              </View>
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={90}>
            <AdminCollapsibleSection
              title="Permanent roles"
              subtitle="Lightweight awareness listings">
              <View style={styles.kpiRow}>
                <AdminKpiCard
                  label="Open clinic roles"
                  value={data.kpis.openClinicRoles}
                  accent="primary"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Open sourced roles"
                  value={data.kpis.openSourcedRoles}
                  accent="secondary"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Filled clinic roles"
                  value={data.kpis.filledClinicRoles}
                  accent="tertiary"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Filled sourced roles"
                  value={data.kpis.filledSourcedRoles}
                  accent="warning"
                  compact={isCompact}
                />
              </View>
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={100}>
            <AdminCollapsibleSection
              title="Filled"
              subtitle="Confirmed fill-ins and hired roles, with clinic and date">
              <AdminFilledPlacementList items={data.filledPlacements ?? []} />
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={110}>
            <AdminCollapsibleSection
              title="Fill-in credits"
              subtitle={`Free allowance then ${priceLabel} consumable credits`}>
              <View style={styles.kpiRow}>
                <AdminKpiCard
                  label="Credits purchased"
                  value={data.kpis.creditsPurchased}
                  accent="primary"
                  hint="All-time grants"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Credits on hand"
                  value={data.kpis.creditsOutstanding}
                  accent="secondary"
                  hint="Unused balance"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Credits spent"
                  value={data.kpis.creditsSpent}
                  accent="tertiary"
                  hint="Live fill-ins (net)"
                  compact={isCompact}
                />
                <AdminKpiCard
                  label="Free fill-ins used"
                  value={data.kpis.freeFillInsUsed}
                  accent="warning"
                  hint={`${data.product.freeAllowance} free / clinic`}
                  compact={isCompact}
                />
              </View>
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={130}>
            <AdminCollapsibleSection
              title="Reach & mix"
              subtitle="SMS opt-in and who is on the platform">
              <View style={[styles.mid, stackMid && { flexDirection: 'column' }]}>
                <AdminDistributionBars
                  title="Professionals by role"
                  items={roleItems}
                  showPercent={false}
                  compact={isCompact || stackMid}
                />
                <AdminProductMixCard
                  accountItems={accountItems}
                  smsOptedIn={data.kpis.smsOptedInProfessionals}
                  professionals={data.kpis.professionals}
                  compact={isCompact || stackMid}
                />
              </View>
            </AdminCollapsibleSection>
          </FadeInSection>

          <FadeInSection delayMs={150}>
            <AdminCollapsibleSection
              title="Directory"
              subtitle="Credits, SMS opt-in, and account cleanup">
              <AdminDirectoryPanel
                clinics={data.clinics}
                professionals={data.professionals}
                filledPlacements={data.filledPlacements ?? []}
                onAccountDeleted={handleAccountDeleted}
                onFillInCreditsAdjusted={() => {
                  void load(true);
                }}
              />
            </AdminCollapsibleSection>
          </FadeInSection>
        </>
      )}
    </ScrollView>
  );
}
