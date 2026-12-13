import { Text, View } from 'react-native';

import { fontSemibold, useTheme, useThemedStyles } from '@/theme';

export function AdminCreditBadge({ balance }: { balance: number }) {
  const { colors } = useTheme();
  const hasCredits = balance > 0;
  const styles = useThemedStyles(() => ({
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    text: {
      fontFamily: fontSemibold,
      fontSize: 12,
    },
  }));

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: hasCredits ? colors.primarySubtle : colors.fillSubtle },
      ]}>
      <Text
        style={[
          styles.text,
          { color: hasCredits ? colors.primary : colors.labelSecondary },
        ]}>
        {balance} credit{balance === 1 ? '' : 's'}
      </Text>
    </View>
  );
}

export function AdminSmsPill({ optedIn }: { optedIn: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(() => ({
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    text: {
      fontFamily: fontSemibold,
      fontSize: 12,
    },
  }));

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: optedIn ? colors.tertiarySubtle : colors.fillSubtle },
      ]}>
      <Text
        style={[
          styles.text,
          { color: optedIn ? colors.tertiary : colors.labelSecondary },
        ]}>
        {optedIn ? 'SMS on' : 'SMS off'}
      </Text>
    </View>
  );
}

export function AdminFreePostsBadge({
  used,
  allowance,
}: {
  used: number;
  allowance: number;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(() => ({
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    text: {
      fontFamily: fontSemibold,
      fontSize: 12,
    },
  }));

  return (
    <View style={[styles.badge, { backgroundColor: colors.fillSubtle }]}>
      <Text style={[styles.text, { color: colors.labelSecondary }]}>
        {used}/{allowance} free used
      </Text>
    </View>
  );
}

/** Purchased fill-in credits this clinic has spent (net of refunds). */
export function AdminCreditsUsedBadge({
  spent,
  purchased,
}: {
  spent: number;
  purchased: number;
}) {
  const { colors } = useTheme();
  const hasActivity = spent > 0 || purchased > 0;
  const styles = useThemedStyles(() => ({
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    text: {
      fontFamily: fontSemibold,
      fontSize: 12,
    },
  }));

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: hasActivity ? colors.secondarySubtle : colors.fillSubtle },
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: hasActivity ? colors.secondary : colors.labelSecondary },
        ]}
      >
        {spent} used
        {purchased > 0 ? ` / ${purchased} bought` : ''}
      </Text>
    </View>
  );
}
