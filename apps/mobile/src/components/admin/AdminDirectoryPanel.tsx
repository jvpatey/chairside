import { type ReactNode, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import type {
  AdminStatsClinicLocation,
  AdminStatsClinicRow,
  AdminStatsFilledPlacement,
  AdminStatsProfessionalRow,
} from '@chairside/api';
import { formatRoleTypesLabel } from '@chairside/config';

import { Ionicons } from '@expo/vector-icons';

import {
  AdminCreditBadge,
  AdminCreditsUsedBadge,
  AdminFreePostsBadge,
  AdminSmsPill,
} from '@/components/admin/AdminBadges';
import {
  AdminDeleteAccountDialog,
  type AdminDeleteTarget,
} from '@/components/admin/AdminDeleteAccountDialog';
import {
  AdminFillInCreditsDialog,
  type AdminFillInCreditsTarget,
} from '@/components/admin/AdminFillInCreditsDialog';
import { AdminFilledPlacementList } from '@/components/admin/AdminFilledPlacementList';
import {
  formatAdminAccountType,
  formatAdminClinicSiteLabel,
  formatAdminDateTime,
  formatAdminPeriodEnd,
} from '@/components/admin/adminLabels';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { isPlatformAdminEmail } from '@/lib/platformAdmin';
import { webHover, webPointer } from '@/lib/webPressableStyles';
import { fontRegular, fontSemibold, useTheme, useThemedStyles } from '@/theme';

type DirectoryTab = 'clinics' | 'professionals';
type ClinicSortKey =
  | 'clinicName'
  | 'email'
  | 'creditBalance'
  | 'creditsSpent'
  | 'freeFillInsUsed'
  | 'signedUpAt'
  | 'lastSignInAt';
type ProSortKey = 'name' | 'email' | 'smsOptIn' | 'signedUpAt' | 'lastSignInAt';

type AdminDirectoryPanelProps = {
  clinics: AdminStatsClinicRow[];
  professionals: AdminStatsProfessionalRow[];
  filledPlacements?: AdminStatsFilledPlacement[];
  onAccountDeleted?: (target: AdminDeleteTarget) => void;
  onFillInCreditsAdjusted?: () => void;
};

function DirectoryTableRow({
  zebra,
  rowStyle,
  zebraStyle,
  children,
}: {
  zebra: boolean;
  rowStyle: ViewStyle;
  zebraStyle: ViewStyle;
  children: ReactNode;
}) {
  return <View style={[rowStyle, zebra && zebraStyle]}>{children}</View>;
}

const ACTIONS_COLUMN_WIDTH = 76;

function toClinicDeleteTarget(clinic: AdminStatsClinicRow): AdminDeleteTarget {
  return {
    kind: 'clinic',
    id: clinic.id,
    name: clinic.clinicName,
    email: clinic.email,
    detail: formatAdminAccountType(clinic.accountType),
    creditBalance: clinic.creditBalance,
  };
}

function toClinicCreditsTarget(clinic: AdminStatsClinicRow): AdminFillInCreditsTarget {
  const isGroupWithSites =
    clinic.accountType === 'group' && (clinic.locations?.length ?? 0) > 0;
  return {
    clinicId: clinic.id,
    locationId: null,
    name: clinic.clinicName,
    detail: [
      clinic.email,
      formatAdminAccountType(clinic.accountType),
      isGroupWithSites ? 'Restore free on a clinic site' : null,
    ]
      .filter(Boolean)
      .join(' · '),
    // Group free allowance is per site — restore from the site row, not the parent.
    freeUsed: isGroupWithSites ? 0 : clinic.freeFillInsUsed,
    creditBalance: clinic.creditBalance,
    allowGrantCredits: true,
  };
}

function toSiteCreditsTarget(
  clinic: AdminStatsClinicRow,
  site: AdminStatsClinicLocation,
): AdminFillInCreditsTarget {
  return {
    clinicId: clinic.id,
    locationId: site.id,
    name: site.name,
    detail: formatAdminClinicSiteLabel(site),
    freeUsed: site.freeFillInsUsed ?? 0,
    creditBalance: clinic.creditBalance,
    allowGrantCredits: false,
  };
}

function toProfessionalDeleteTarget(pro: AdminStatsProfessionalRow): AdminDeleteTarget {
  return {
    kind: 'professional',
    id: pro.id,
    name: pro.name,
    email: pro.email,
    detail: formatRoleTypesLabel(pro.roles) || '',
  };
}

const CLINIC_SORT_OPTIONS: Array<{ key: ClinicSortKey; label: string }> = [
  { key: 'clinicName', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'creditBalance', label: 'Balance' },
  { key: 'creditsSpent', label: 'Credits used' },
  { key: 'freeFillInsUsed', label: 'Free used' },
  { key: 'signedUpAt', label: 'Signed up' },
  { key: 'lastSignInAt', label: 'Last signed in' },
];

const PRO_SORT_OPTIONS: Array<{ key: ProSortKey; label: string }> = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'smsOptIn', label: 'SMS' },
  { key: 'signedUpAt', label: 'Signed up' },
  { key: 'lastSignInAt', label: 'Last signed in' },
];

export function AdminDirectoryPanel({
  clinics,
  professionals,
  filledPlacements = [],
  onAccountDeleted,
  onFillInCreditsAdjusted,
}: AdminDirectoryPanelProps) {
  const { colors, spacing } = useTheme();
  const { isTablet } = useResponsiveLayout();
  const useCards = !isTablet;
  const [deleteTarget, setDeleteTarget] = useState<AdminDeleteTarget | null>(null);
  const [creditsTarget, setCreditsTarget] = useState<AdminFillInCreditsTarget | null>(null);
  const [tab, setTab] = useState<DirectoryTab>('clinics');
  const [query, setQuery] = useState('');
  const [clinicSortKey, setClinicSortKey] = useState<ClinicSortKey>('clinicName');
  const [proSortKey, setProSortKey] = useState<ProSortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [expandedClinicIds, setExpandedClinicIds] = useState<string[]>([]);

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      overflow: 'hidden',
    },
    header: {
      paddingBottom: spacing.md,
      gap: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      flexWrap: 'wrap',
    },
    tabs: {
      flexDirection: 'row',
      gap: 6,
      padding: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.backgroundGrouped,
    },
    tab: {
      paddingVertical: 8,
      borderRadius: radii.pill,
      ...webPointer(),
    },
    tabActive: {
      backgroundColor: colors.surface,
    },
    tabLabel: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelSecondary,
    },
    tabLabelActive: {
      color: colors.labelPrimary,
    },
    count: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelTertiary,
    },
    search: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.backgroundGrouped,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      fontFamily: fontRegular,
      fontSize: 14,
      color: colors.labelPrimary,
    } satisfies TextStyle,
    sortRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    sortChipsScroll: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
    },
    sortChips: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 2,
    },
    sortChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: colors.backgroundGrouped,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      ...webPointer(),
    },
    sortChipActive: {
      backgroundColor: colors.primarySubtle,
      borderColor: colors.primary,
    },
    sortChipLabel: {
      fontFamily: fontSemibold,
      fontSize: 12,
      color: colors.labelSecondary,
    },
    sortChipLabelActive: {
      color: colors.primary,
    },
    sortDirBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundGrouped,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      ...webPointer(),
    },
    tableHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      backgroundColor: colors.backgroundGrouped,
      gap: spacing.sm,
    },
    headerCell: {
      fontFamily: fontSemibold,
      fontSize: 12,
      color: colors.labelTertiary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    headerPressable: {
      ...webPointer(),
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: spacing.lg,
      paddingVertical: 12,
      gap: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
    },
    expandBtn: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
      ...webPointer(),
    },
    nestedRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      gap: spacing.sm,
      backgroundColor: colors.fillSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    nestedCard: {
      gap: spacing.sm,
      paddingTop: spacing.sm,
      marginTop: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    cardRow: {
      gap: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    cardTop: {
      gap: 2,
    },
    cardMetaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.sm,
    },
    cardDates: {
      gap: 2,
    },
    zebra: {
      backgroundColor: colors.fillSubtle,
    },
    cellName: {
      fontFamily: fontSemibold,
      fontSize: 14,
      color: colors.labelPrimary,
    },
    cell: {
      flex: 1,
      minWidth: 90,
    },
    cellText: {
      fontFamily: fontRegular,
      fontSize: 13,
      color: colors.labelSecondary,
    },
    metaLabel: {
      fontFamily: fontSemibold,
      fontSize: 11,
      color: colors.labelTertiary,
      textTransform: 'uppercase',
      letterSpacing: 0.3,
    },
    empty: {
      padding: spacing.xl,
      alignItems: 'center',
    },
    emptyText: {
      fontFamily: fontSemibold,
      fontSize: 14,
      color: colors.labelTertiary,
    },
    actionsCell: {
      width: ACTIONS_COLUMN_WIDTH,
      alignItems: 'flex-end',
    },
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 2,
    },
    actionIconBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      ...webPointer(),
    },
    creditIconBtnHovered: {
      backgroundColor: colors.primarySubtle,
    },
    deleteIconBtnHovered: {
      backgroundColor: `${colors.destructive}14`,
    },
    cardActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.md,
    },
    creditLink: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      paddingVertical: 4,
      ...webPointer(),
    },
    creditLinkText: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.primary,
    },
    deleteLink: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      paddingVertical: 4,
      ...webPointer(),
    },
    deleteLinkText: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.destructive,
    },
  }));

  /** View + hover — never a Pressable row, so delete buttons are not nested <button>s on web. */
  const renderTableRow = (zebra: boolean, children: ReactNode) => (
    <DirectoryTableRow zebra={zebra} rowStyle={styles.row} zebraStyle={styles.zebra}>
      {children}
    </DirectoryTableRow>
  );

  const renderCreditsIcon = (target: AdminFillInCreditsTarget) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Adjust credits for ${target.name}`}
      onPress={() => setCreditsTarget(target)}
      style={({ hovered, pressed }) => [
        styles.actionIconBtn,
        webHover(hovered, pressed, styles.creditIconBtnHovered),
      ]}>
      <Ionicons name="ticket-outline" size={16} color={colors.primary} />
    </Pressable>
  );

  const renderClinicActionsIcon = (clinic: AdminStatsClinicRow) => {
    const deleteTargetRow = toClinicDeleteTarget(clinic);
    return (
      <View style={[styles.actionsCell, styles.actionsRow]}>
        {renderCreditsIcon(toClinicCreditsTarget(clinic))}
        {isPlatformAdminEmail(deleteTargetRow.email) ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${deleteTargetRow.name}`}
            onPress={() => setDeleteTarget(deleteTargetRow)}
            style={({ hovered, pressed }) => [
              styles.actionIconBtn,
              webHover(hovered, pressed, styles.deleteIconBtnHovered),
            ]}>
            <Ionicons name="trash-outline" size={16} color={colors.destructive} />
          </Pressable>
        )}
      </View>
    );
  };

  const renderSiteActionsIcon = (clinic: AdminStatsClinicRow, site: AdminStatsClinicLocation) => (
    <View style={[styles.actionsCell, styles.actionsRow]}>
      {renderCreditsIcon(toSiteCreditsTarget(clinic, site))}
    </View>
  );

  const renderDeleteIcon = (target: AdminDeleteTarget) => (
    <View style={styles.actionsCell}>
      {isPlatformAdminEmail(target.email) ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${target.name}`}
          onPress={() => setDeleteTarget(target)}
          style={({ hovered, pressed }) => [
            styles.actionIconBtn,
            webHover(hovered, pressed, styles.deleteIconBtnHovered),
          ]}>
          <Ionicons name="trash-outline" size={16} color={colors.destructive} />
        </Pressable>
      )}
    </View>
  );

  const renderCreditsLink = (target: AdminFillInCreditsTarget) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Adjust credits for ${target.name}`}
      onPress={() => setCreditsTarget(target)}
      style={styles.creditLink}>
      <Ionicons name="ticket-outline" size={14} color={colors.primary} />
      <Text style={styles.creditLinkText}>
        {target.allowGrantCredits ? 'Credits' : 'Restore free'}
      </Text>
    </Pressable>
  );

  const renderClinicCardActions = (clinic: AdminStatsClinicRow) => (
    <View style={styles.cardActions}>
      {renderCreditsLink(toClinicCreditsTarget(clinic))}
      {renderDeleteLink(toClinicDeleteTarget(clinic))}
    </View>
  );

  const clinicHasSites = (clinic: AdminStatsClinicRow) => (clinic.locations ?? []).length > 0;

  const placementsForClinic = (clinicId: string, locationId?: string | null) =>
    filledPlacements.filter((item) => {
      if (item.clinicId !== clinicId) return false;
      if (locationId) return item.locationId === locationId;
      return true;
    });

  const clinicCanExpand = (clinic: AdminStatsClinicRow) =>
    clinicHasSites(clinic) || placementsForClinic(clinic.id).length > 0;

  const isClinicExpanded = (clinic: AdminStatsClinicRow) =>
    clinicCanExpand(clinic) && expandedClinicIds.includes(clinic.id);

  const toggleClinicExpanded = (clinicId: string) => {
    setExpandedClinicIds((current) =>
      current.includes(clinicId)
        ? current.filter((id) => id !== clinicId)
        : [...current, clinicId],
    );
  };

  const renderGroupToggle = (clinic: AdminStatsClinicRow) => {
    if (!clinicCanExpand(clinic)) return null;
    const expanded = isClinicExpanded(clinic);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          expanded ? `Hide details for ${clinic.clinicName}` : `Show details for ${clinic.clinicName}`
        }
        onPress={() => toggleClinicExpanded(clinic.id)}
        style={styles.expandBtn}>
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={16}
          color={colors.labelTertiary}
        />
      </Pressable>
    );
  };

  const renderLocationStats = (site: AdminStatsClinicLocation) => (
    <>
      <AdminCreditsUsedBadge spent={site.creditsSpent ?? 0} purchased={0} />
      <AdminFreePostsBadge
        used={site.freeFillInsUsed ?? 0}
        allowance={site.freeAllowance ?? 0}
      />
    </>
  );

  const renderDeleteLink = (target: AdminDeleteTarget) =>
    isPlatformAdminEmail(target.email) ? null : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${target.name}`}
        onPress={() => setDeleteTarget(target)}
        style={styles.deleteLink}>
        <Ionicons name="trash-outline" size={14} color={colors.destructive} />
        <Text style={styles.deleteLinkText}>Delete account</Text>
      </Pressable>
    );

  const filteredClinics = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? clinics.filter(
          (c) =>
            c.clinicName.toLowerCase().includes(q) ||
            (c.email?.toLowerCase().includes(q) ?? false) ||
            c.accountType.toLowerCase().includes(q) ||
            (c.locations ?? []).some(
              (site) =>
                site.name.toLowerCase().includes(q) ||
                (site.city?.toLowerCase().includes(q) ?? false),
            ) ||
            String(c.creditBalance).includes(q) ||
            String(c.creditsSpent).includes(q) ||
            String(c.creditsPurchased).includes(q),
        )
      : [...clinics];

    list.sort((a, b) => {
      if (clinicSortKey === 'signedUpAt' || clinicSortKey === 'lastSignInAt') {
        const left = a[clinicSortKey] ? new Date(a[clinicSortKey] as string).getTime() : 0;
        const right = b[clinicSortKey] ? new Date(b[clinicSortKey] as string).getTime() : 0;
        const cmp = left - right;
        return sortAsc ? cmp : -cmp;
      }
      if (
        clinicSortKey === 'creditBalance' ||
        clinicSortKey === 'creditsSpent' ||
        clinicSortKey === 'freeFillInsUsed'
      ) {
        const cmp = a[clinicSortKey] - b[clinicSortKey];
        return sortAsc ? cmp : -cmp;
      }
      const left = String(a[clinicSortKey] ?? '');
      const right = String(b[clinicSortKey] ?? '');
      const cmp = left.localeCompare(right);
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [clinicSortKey, clinics, query, sortAsc]);

  const filteredPros = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? professionals.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.email?.toLowerCase().includes(q) ?? false) ||
            p.roles.some((role) => role.toLowerCase().includes(q)) ||
            (p.smsOptIn ? 'sms on' : 'sms off').includes(q),
        )
      : [...professionals];

    list.sort((a, b) => {
      if (proSortKey === 'signedUpAt' || proSortKey === 'lastSignInAt') {
        const left = a[proSortKey] ? new Date(a[proSortKey] as string).getTime() : 0;
        const right = b[proSortKey] ? new Date(b[proSortKey] as string).getTime() : 0;
        const cmp = left - right;
        return sortAsc ? cmp : -cmp;
      }
      if (proSortKey === 'smsOptIn') {
        const cmp = Number(a.smsOptIn) - Number(b.smsOptIn);
        return sortAsc ? cmp : -cmp;
      }
      const left = String(a[proSortKey] ?? '');
      const right = String(b[proSortKey] ?? '');
      const cmp = left.localeCompare(right);
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [proSortKey, professionals, query, sortAsc]);

  const switchTab = (next: DirectoryTab) => {
    setTab(next);
    setQuery('');
    setSortAsc(true);
    if (next === 'clinics') setClinicSortKey('clinicName');
    else setProSortKey('name');
  };

  const toggleClinicSort = (key: ClinicSortKey) => {
    if (clinicSortKey === key) {
      setSortAsc((prev) => !prev);
      return;
    }
    setClinicSortKey(key);
    setSortAsc(true);
  };

  const toggleProSort = (key: ProSortKey) => {
    if (proSortKey === key) {
      setSortAsc((prev) => !prev);
      return;
    }
    setProSortKey(key);
    setSortAsc(true);
  };

  const renderSortHeader = (
    active: boolean,
    label: string,
    onPress: () => void,
    flexStyle: ViewStyle,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sort by ${label}`}
      onPress={onPress}
      style={[styles.headerPressable, flexStyle]}>
      <Text style={[styles.headerCell, active && { color: colors.labelPrimary }]}>
        {label}
        {active ? (sortAsc ? ' ↑' : ' ↓') : ''}
      </Text>
    </Pressable>
  );

  const renderMobileSortBar = (
    options: Array<{ key: string; label: string }>,
    activeKey: string,
    onSelect: (key: string) => void,
  ) => (
    <View style={styles.sortRow}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.sortChipsScroll}
        contentContainerStyle={styles.sortChips}>
        {options.map((option) => {
          const active = option.key === activeKey;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Sort by ${option.label}`}
              onPress={() => onSelect(option.key)}
              style={[styles.sortChip, active && styles.sortChipActive]}>
              <Text style={[styles.sortChipLabel, active && styles.sortChipLabelActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sortAsc ? 'Sort ascending' : 'Sort descending'}
        onPress={() => setSortAsc((prev) => !prev)}
        style={styles.sortDirBtn}>
        <Text style={[styles.sortChipLabel, { color: colors.labelPrimary }]}>
          {sortAsc ? '↑' : '↓'}
        </Text>
      </Pressable>
    </View>
  );

  const shownCount = tab === 'clinics' ? filteredClinics.length : filteredPros.length;
  const totalCount = tab === 'clinics' ? clinics.length : professionals.length;
  const headerPad = {
    paddingHorizontal: useCards ? spacing.md : spacing.lg,
    paddingTop: useCards ? spacing.md : spacing.lg,
  };
  const cardRowPad = {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  };

  return (
    <View style={styles.card}>
      <View style={[styles.header, headerPad]}>
        <View style={styles.titleRow}>
          <View style={styles.tabs}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'clinics' }}
              onPress={() => switchTab('clinics')}
              style={[
                styles.tab,
                { paddingHorizontal: useCards ? 12 : 14 },
                tab === 'clinics' && styles.tabActive,
              ]}>
              <Text style={[styles.tabLabel, tab === 'clinics' && styles.tabLabelActive]}>
                Clinics
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'professionals' }}
              onPress={() => switchTab('professionals')}
              style={[
                styles.tab,
                { paddingHorizontal: useCards ? 12 : 14 },
                tab === 'professionals' && styles.tabActive,
              ]}>
              <Text style={[styles.tabLabel, tab === 'professionals' && styles.tabLabelActive]}>
                Professionals
              </Text>
            </Pressable>
          </View>
          <Text style={styles.count}>
            {shownCount.toLocaleString()} of {totalCount.toLocaleString()}
          </Text>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={
            tab === 'clinics'
              ? 'Search clinics, email, credits used…'
              : 'Search name, email, role, SMS…'
          }
          placeholderTextColor={colors.labelTertiary}
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        {useCards
          ? renderMobileSortBar(
              tab === 'clinics' ? CLINIC_SORT_OPTIONS : PRO_SORT_OPTIONS,
              tab === 'clinics' ? clinicSortKey : proSortKey,
              (key) => {
                if (tab === 'clinics') toggleClinicSort(key as ClinicSortKey);
                else toggleProSort(key as ProSortKey);
              },
            )
          : null}
      </View>

      {tab === 'clinics' ? (
        useCards ? (
          filteredClinics.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No clinics match this filter</Text>
            </View>
          ) : (
            filteredClinics.map((clinic, index) => (
              <View
                key={clinic.id}
                style={[styles.cardRow, cardRowPad, index % 2 === 1 && styles.zebra]}>
                <View style={styles.cardTop}>
                  <View style={styles.nameRow}>
                    {renderGroupToggle(clinic)}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.cellName} numberOfLines={2}>
                        {clinic.clinicName}
                      </Text>
                      <Text style={styles.cellText} numberOfLines={1}>
                        {clinic.email ?? '—'}
                      </Text>
                      <Text style={styles.cellText}>
                        {formatAdminAccountType(clinic.accountType)}
                        {clinicHasSites(clinic)
                          ? ` · ${clinic.locations.length} clinic${clinic.locations.length === 1 ? '' : 's'}`
                          : ''}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.cardMetaRow}>
                  <AdminCreditBadge balance={clinic.creditBalance} />
                  <AdminCreditsUsedBadge
                    spent={clinic.creditsSpent ?? 0}
                    purchased={clinic.creditsPurchased ?? 0}
                  />
                  <AdminFreePostsBadge
                    used={clinic.freeFillInsUsed}
                    allowance={clinic.freeAllowance}
                  />
                </View>
                <View style={styles.cardDates}>
                  <Text style={styles.metaLabel}>Signed up</Text>
                  <Text style={styles.cellText}>{formatAdminPeriodEnd(clinic.signedUpAt)}</Text>
                  <Text style={[styles.metaLabel, { marginTop: 6 }]}>Last signed in</Text>
                  <Text style={styles.cellText}>{formatAdminDateTime(clinic.lastSignInAt)}</Text>
                </View>
                {isClinicExpanded(clinic) ? (
                  <>
                    {clinic.locations.map((site) => (
                      <View key={site.id} style={styles.nestedCard}>
                        <Text style={styles.cellName} numberOfLines={2}>
                          {formatAdminClinicSiteLabel(site)}
                        </Text>
                        <View style={styles.cardMetaRow}>{renderLocationStats(site)}</View>
                        {renderCreditsLink(toSiteCreditsTarget(clinic, site))}
                        <AdminFilledPlacementList
                          items={placementsForClinic(clinic.id, site.id)}
                          emptyLabel="No filled roles or fill-ins at this clinic"
                        />
                      </View>
                    ))}
                    <AdminFilledPlacementList
                      items={
                        clinicHasSites(clinic)
                          ? placementsForClinic(clinic.id).filter((item) => !item.locationId)
                          : placementsForClinic(clinic.id)
                      }
                      emptyLabel={
                        clinicHasSites(clinic) ? '' : 'No filled roles or fill-ins yet'
                      }
                    />
                  </>
                ) : null}
                {renderClinicCardActions(clinic)}
              </View>
            ))
          )
        ) : (
          <>
            <View style={styles.tableHeader}>
              {renderSortHeader(
                clinicSortKey === 'clinicName',
                'Clinic',
                () => toggleClinicSort('clinicName'),
                { flex: 1.4, minWidth: 130 },
              )}
              {renderSortHeader(
                clinicSortKey === 'email',
                'Email',
                () => toggleClinicSort('email'),
                { flex: 1.4, minWidth: 160 },
              )}
              {renderSortHeader(
                clinicSortKey === 'creditBalance',
                'Balance',
                () => toggleClinicSort('creditBalance'),
                { flex: 0.75, minWidth: 70 },
              )}
              {renderSortHeader(
                clinicSortKey === 'creditsSpent',
                'Credits used',
                () => toggleClinicSort('creditsSpent'),
                { flex: 1, minWidth: 100 },
              )}
              {renderSortHeader(
                clinicSortKey === 'freeFillInsUsed',
                'Free used',
                () => toggleClinicSort('freeFillInsUsed'),
                { flex: 0.85, minWidth: 80 },
              )}
              {renderSortHeader(
                clinicSortKey === 'signedUpAt',
                'Signed up',
                () => toggleClinicSort('signedUpAt'),
                { flex: 1, minWidth: 100 },
              )}
              {renderSortHeader(
                clinicSortKey === 'lastSignInAt',
                'Last signed in',
                () => toggleClinicSort('lastSignInAt'),
                { flex: 1, minWidth: 100 },
              )}
              <View style={styles.actionsCell} />
            </View>
            {filteredClinics.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>No clinics match this filter</Text>
              </View>
            ) : (
              filteredClinics.map((clinic, index) => (
                <View key={clinic.id}>
                  {renderTableRow(
                    index % 2 === 1,
                    <>
                      <View style={{ flex: 1.4, minWidth: 130, gap: 2 }}>
                        <View style={styles.nameRow}>
                          {renderGroupToggle(clinic)}
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text style={styles.cellName} numberOfLines={1}>
                              {clinic.clinicName}
                            </Text>
                            <Text style={styles.cellText}>
                              {formatAdminAccountType(clinic.accountType)}
                              {clinicHasSites(clinic)
                                ? ` · ${clinic.locations.length} clinic${clinic.locations.length === 1 ? '' : 's'}`
                                : ''}
                            </Text>
                          </View>
                        </View>
                      </View>
                      <View style={[styles.cell, { flex: 1.4, minWidth: 160 }]}>
                        <Text style={styles.cellText} numberOfLines={1}>
                          {clinic.email ?? '—'}
                        </Text>
                      </View>
                      <View style={[styles.cell, { flex: 0.75, minWidth: 70 }]}>
                        <AdminCreditBadge balance={clinic.creditBalance} />
                      </View>
                      <View style={[styles.cell, { flex: 1, minWidth: 100 }]}>
                        <AdminCreditsUsedBadge
                          spent={clinic.creditsSpent ?? 0}
                          purchased={clinic.creditsPurchased ?? 0}
                        />
                      </View>
                      <View style={[styles.cell, { flex: 0.85, minWidth: 80 }]}>
                        <AdminFreePostsBadge
                          used={clinic.freeFillInsUsed}
                          allowance={clinic.freeAllowance}
                        />
                      </View>
                      <View style={[styles.cell, { flex: 1, minWidth: 100 }]}>
                        <Text style={styles.cellText}>
                          {formatAdminPeriodEnd(clinic.signedUpAt)}
                        </Text>
                      </View>
                      <View style={[styles.cell, { flex: 1, minWidth: 100 }]}>
                        <Text style={styles.cellText}>
                          {formatAdminDateTime(clinic.lastSignInAt)}
                        </Text>
                      </View>
                      {renderClinicActionsIcon(clinic)}
                    </>,
                  )}
                  {isClinicExpanded(clinic) ? (
                    <>
                      {clinic.locations.map((site) => (
                        <View key={site.id}>
                          <View style={styles.nestedRow}>
                            <View style={{ flex: 1.4, minWidth: 130, paddingLeft: 28 }}>
                              <Text style={styles.cellName} numberOfLines={1}>
                                {site.name}
                              </Text>
                              <Text style={styles.cellText} numberOfLines={1}>
                                {[site.city, site.province].filter(Boolean).join(', ') ||
                                  (site.isActive ? 'Clinic' : 'Inactive')}
                                {site.isActive ? '' : ' · inactive'}
                              </Text>
                            </View>
                            <View style={[styles.cell, { flex: 1.4, minWidth: 160 }]} />
                            <View style={[styles.cell, { flex: 0.75, minWidth: 70 }]}>
                              <Text style={styles.cellText}>—</Text>
                            </View>
                            <View style={[styles.cell, { flex: 1, minWidth: 100 }]}>
                              <AdminCreditsUsedBadge
                                spent={site.creditsSpent ?? 0}
                                purchased={0}
                              />
                            </View>
                            <View style={[styles.cell, { flex: 0.85, minWidth: 80 }]}>
                              <AdminFreePostsBadge
                                used={site.freeFillInsUsed ?? 0}
                                allowance={site.freeAllowance ?? 0}
                              />
                            </View>
                            <View style={[styles.cell, { flex: 1, minWidth: 100 }]} />
                            <View style={[styles.cell, { flex: 1, minWidth: 100 }]} />
                            {renderSiteActionsIcon(clinic, site)}
                          </View>
                          <View style={{ paddingLeft: 44, paddingRight: spacing.lg }}>
                            <AdminFilledPlacementList
                              items={placementsForClinic(clinic.id, site.id)}
                              emptyLabel=""
                            />
                          </View>
                        </View>
                      ))}
                      <View style={{ paddingLeft: clinicHasSites(clinic) ? 44 : 28, paddingRight: spacing.lg }}>
                        <AdminFilledPlacementList
                          items={
                            clinicHasSites(clinic)
                              ? placementsForClinic(clinic.id).filter((item) => !item.locationId)
                              : placementsForClinic(clinic.id)
                          }
                          emptyLabel=""
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              ))
            )}
          </>
        )
      ) : useCards ? (
        filteredPros.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No professionals match this filter</Text>
          </View>
        ) : (
          filteredPros.map((pro, index) => (
            <View
              key={pro.id}
              style={[styles.cardRow, cardRowPad, index % 2 === 1 && styles.zebra]}>
              <View style={styles.cardTop}>
                <Text style={styles.cellName} numberOfLines={2}>
                  {pro.name}
                </Text>
                <Text style={styles.cellText} numberOfLines={1}>
                  {pro.email ?? '—'}
                </Text>
                <Text style={styles.cellText} numberOfLines={2}>
                  {formatRoleTypesLabel(pro.roles) || '—'}
                </Text>
              </View>
              <View style={styles.cardMetaRow}>
                <AdminSmsPill optedIn={pro.smsOptIn} />
              </View>
              <View style={styles.cardDates}>
                <Text style={styles.metaLabel}>Signed up</Text>
                <Text style={styles.cellText}>{formatAdminPeriodEnd(pro.signedUpAt)}</Text>
                <Text style={[styles.metaLabel, { marginTop: 6 }]}>Last signed in</Text>
                <Text style={styles.cellText}>{formatAdminDateTime(pro.lastSignInAt)}</Text>
              </View>
              {renderDeleteLink(toProfessionalDeleteTarget(pro))}
            </View>
          ))
        )
      ) : (
        <>
          <View style={styles.tableHeader}>
            {renderSortHeader(
              proSortKey === 'name',
              'Name',
              () => toggleProSort('name'),
              { flex: 1.3, minWidth: 130 },
            )}
            {renderSortHeader(
              proSortKey === 'email',
              'Email',
              () => toggleProSort('email'),
              { flex: 1.3, minWidth: 150 },
            )}
            <Text style={[styles.headerCell, { flex: 1.1, minWidth: 110 }]}>Roles</Text>
            {renderSortHeader(
              proSortKey === 'smsOptIn',
              'SMS',
              () => toggleProSort('smsOptIn'),
              { flex: 0.7, minWidth: 70 },
            )}
            {renderSortHeader(
              proSortKey === 'signedUpAt',
              'Signed up',
              () => toggleProSort('signedUpAt'),
              { flex: 1, minWidth: 100 },
            )}
            {renderSortHeader(
              proSortKey === 'lastSignInAt',
              'Last signed in',
              () => toggleProSort('lastSignInAt'),
              { flex: 1.1, minWidth: 110 },
            )}
            <View style={styles.actionsCell} />
          </View>
          {filteredPros.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No professionals match this filter</Text>
            </View>
          ) : (
            filteredPros.map((pro, index) => (
              <View key={pro.id}>
                {renderTableRow(
                  index % 2 === 1,
                  <>
                    <View style={{ flex: 1.3, minWidth: 130 }}>
                      <Text style={styles.cellName} numberOfLines={1}>
                        {pro.name}
                      </Text>
                    </View>
                    <View style={[styles.cell, { flex: 1.3, minWidth: 150 }]}>
                      <Text style={styles.cellText} numberOfLines={1}>
                        {pro.email ?? '—'}
                      </Text>
                    </View>
                    <View style={[styles.cell, { flex: 1.1, minWidth: 110 }]}>
                      <Text style={styles.cellText} numberOfLines={2}>
                        {formatRoleTypesLabel(pro.roles) || '—'}
                      </Text>
                    </View>
                    <View style={[styles.cell, { flex: 0.7, minWidth: 70 }]}>
                      <AdminSmsPill optedIn={pro.smsOptIn} />
                    </View>
                    <View style={[styles.cell, { flex: 1, minWidth: 100 }]}>
                      <Text style={styles.cellText}>
                        {formatAdminPeriodEnd(pro.signedUpAt)}
                      </Text>
                    </View>
                    <View style={[styles.cell, { flex: 1.1, minWidth: 110 }]}>
                      <Text style={styles.cellText}>
                        {formatAdminDateTime(pro.lastSignInAt)}
                      </Text>
                    </View>
                    {renderDeleteIcon(toProfessionalDeleteTarget(pro))}
                  </>,
                )}
              </View>
            ))
          )}
        </>
      )}
      <AdminDeleteAccountDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(target) => {
          setDeleteTarget(null);
          onAccountDeleted?.(target);
        }}
      />
      <AdminFillInCreditsDialog
        target={creditsTarget}
        onClose={() => setCreditsTarget(null)}
        onAdjusted={() => {
          setCreditsTarget(null);
          onFillInCreditsAdjusted?.();
        }}
      />
    </View>
  );
}
