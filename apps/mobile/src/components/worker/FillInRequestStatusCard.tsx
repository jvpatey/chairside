import type { WorkerApplication } from '@chairside/api';
import { formatApplicationDate } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import {
  getApplicationStatusSummary,
  type ApplicationStatusSummary,
} from '@/lib/applicationStatusSummary';
import { colorWithAlpha, fontBold, fontSemibold, useTheme, useThemedStyles } from '@/theme';

type FillInRequestStatusCardProps = {
  application: WorkerApplication;
};

function statusIcon(
  variant: ApplicationStatusSummary['variant'],
): keyof typeof Ionicons.glyphMap {
  switch (variant) {
    case 'success':
      return 'checkmark-circle-outline';
    case 'warning':
      return 'alert-circle-outline';
    case 'info':
      return 'paper-plane-outline';
    default:
      return 'pulse-outline';
  }
}

/** Status block for the worker's own cover request, shown on the fill-in page. */
export function FillInRequestStatusCard({ application }: FillInRequestStatusCardProps) {
  const { colors, isDark } = useTheme();
  const summary = getApplicationStatusSummary(
    {
      status: application.status,
      postType: 'shift',
      statusNote: application.status_note,
      statusClosedBy: application.status_closed_by,
      clinicAccountDeleted: application.clinic_account_deleted,
      shiftDate: application.shift_date,
    },
    'worker',
  );

  const styles = useThemedStyles(({ colors: c, spacing, typography, radii }) => ({
    card: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.separator,
    },
    iconBadge: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    text: { flex: 1, minWidth: 0, gap: 2 },
    eyebrow: {
      fontSize: 11,
      lineHeight: 14,
      fontFamily: fontSemibold,
      fontWeight: '600',
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: c.labelTertiary,
    },
    headline: {
      fontSize: 17,
      lineHeight: 23,
      fontFamily: fontBold,
      fontWeight: '700',
      color: c.labelPrimary,
    },
    body: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 21,
      color: c.labelSecondary,
    },
  }));

  if (!summary) return null;

  const requestedOn = formatApplicationDate(application.created_at);
  const iconColor = summary.variant === 'warning' ? colors.warning : colors.tertiary;
  const badgeBg =
    summary.variant === 'warning'
      ? colorWithAlpha(colors.warning, isDark ? 0.22 : 0.14)
      : colors.tertiarySubtle;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={[styles.iconBadge, { backgroundColor: badgeBg }]}>
        <Ionicons name={statusIcon(summary.variant)} size={19} color={iconColor} />
      </View>
      <View style={styles.text}>
        <Text style={styles.eyebrow}>Your request{requestedOn ? ` · ${requestedOn}` : ''}</Text>
        <Text style={styles.headline}>{summary.headline}</Text>
        <Text style={styles.body}>
          {summary.nextStep ?? summary.description}
        </Text>
      </View>
    </View>
  );
}
