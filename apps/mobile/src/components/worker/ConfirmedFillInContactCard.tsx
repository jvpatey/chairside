import type { ConfirmedFillInClinicContact } from '@chairside/api';
import { StyleSheet, Text, View } from 'react-native';

import { ConfirmedContactSection } from '@/components/ui/ConfirmedContactSection';
import type { MapsDestination } from '@/lib/mapsDirections';
import { fontBold, useThemedStyles } from '@/theme';

type ConfirmedFillInContactCardProps = {
  clinicName: string;
  dateLabel: string;
  isPast: boolean;
  address?: string | null;
  mapsDestination?: MapsDestination | null;
  contact: ConfirmedFillInClinicContact | null;
  isLoading?: boolean;
};

/** Worker's confirmed fill-in: you're booked, here's how to reach the clinic. */
export function ConfirmedFillInContactCard({
  clinicName,
  dateLabel,
  isPast,
  address,
  mapsDestination = null,
  contact,
  isLoading = false,
}: ConfirmedFillInContactCardProps) {
  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    card: {
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    headline: {
      fontSize: 18,
      lineHeight: 24,
      fontFamily: fontBold,
      fontWeight: '700' as const,
      color: colors.labelPrimary,
    },
    body: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.labelSecondary,
    },
  }));

  // "Tomorrow · Mon, Nov 30" → "tomorrow, Mon, Nov 30" so it reads inside a sentence.
  const sentenceDate = dateLabel.replace(
    /^(Today|Tomorrow) · /,
    (_match, day: string) => `${day.toLowerCase()}, `,
  );

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View>
        <Text style={styles.headline}>
          {isPast ? 'You covered this shift' : 'You’re confirmed'}
        </Text>
        <Text style={styles.body}>
          {isPast
            ? `Thanks for filling in at ${clinicName}.`
            : `You’re booked at ${clinicName} for ${sentenceDate}.`}
        </Text>
      </View>
      <ConfirmedContactSection
        message="Contact the clinic directly if you have any questions."
        phone={contact?.phone}
        email={contact?.email}
        contactName={contact?.contactName}
        address={address}
        mapsDestination={mapsDestination}
        isLoading={isLoading}
      />
    </View>
  );
}
