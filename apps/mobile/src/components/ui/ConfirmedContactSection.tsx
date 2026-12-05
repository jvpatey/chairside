import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApplicationClinicMapsLink } from '@/components/worker/ApplicationClinicMapsLink';
import { SourcedListingContactActions } from '@/components/worker/SourcedListingContactActions';
import type { MapsDestination } from '@/lib/mapsDirections';
import { colorWithAlpha, fontSemibold, useTheme, useThemedStyles } from '@/theme';

type ConfirmedContactSectionProps = {
  /** e.g. "Contact the clinic directly if you have any questions." */
  message: string;
  phone?: string | null;
  email?: string | null;
  contactName?: string | null;
  address?: string | null;
  /** When set with an address, shows Get directions under the address row. */
  mapsDestination?: MapsDestination | null;
  isLoading?: boolean;
};

/**
 * Direct-contact block for a confirmed fill-in (both sides): guidance line,
 * tap-to-call / tap-to-email rows, and optional address.
 */
export function ConfirmedContactSection({
  message,
  phone,
  email,
  contactName,
  address,
  mapsDestination = null,
  isLoading = false,
}: ConfirmedContactSectionProps) {
  const { colors, isDark } = useTheme();
  const hasChannels = Boolean(phone || email);

  const styles = useThemedStyles(({ colors: c, spacing, radii }) => ({
    wrap: {
      gap: spacing.xs,
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colorWithAlpha(c.success, isDark ? 0.14 : 0.07),
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colorWithAlpha(c.success, isDark ? 0.4 : 0.3),
    },
    noteRow: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.sm,
    },
    note: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: c.labelPrimary,
    },
    muted: {
      fontSize: 13,
      lineHeight: 18,
      color: c.labelSecondary,
    },
    addressRow: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    addressIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: c.primarySubtle,
    },
    addressText: { flex: 1, minWidth: 0, gap: 2, paddingTop: 2 },
    addressLabel: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '600' as const,
      letterSpacing: 0.2,
      color: c.labelTertiary,
    },
    addressValue: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600' as const,
      letterSpacing: -0.2,
      color: c.labelPrimary,
    },
    directions: {
      alignSelf: 'flex-start' as const,
      marginTop: spacing.xs,
    },
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.noteRow}>
        <Ionicons name="checkmark-circle" size={18} color={colors.success} />
        <Text style={styles.note}>{message}</Text>
      </View>
      {contactName ? <Text style={styles.muted}>Ask for {contactName}</Text> : null}
      {isLoading ? (
        <ActivityIndicator style={{ alignSelf: 'flex-start', marginVertical: 8 }} />
      ) : hasChannels ? (
        <SourcedListingContactActions
          contact={{ contact_phone: phone, contact_email: email }}
          sections="rows"
        />
      ) : (
        <Text style={styles.muted}>No phone or email on file.</Text>
      )}
      {address ? (
        <View style={styles.addressRow}>
          <View style={styles.addressIcon}>
            <Ionicons name="location-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.addressText}>
            <Text style={styles.addressLabel}>Address</Text>
            <Text style={styles.addressValue}>{address}</Text>
            {mapsDestination ? (
              <View style={styles.directions}>
                <ApplicationClinicMapsLink
                  destination={mapsDestination}
                  label="Get directions"
                />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
