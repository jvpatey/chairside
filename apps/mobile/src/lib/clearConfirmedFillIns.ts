import { hideClinicApplication } from '@chairside/api';
import * as Haptics from 'expo-haptics';
import { Alert } from 'react-native';

import { showConfirmActionSheet } from '@/lib/confirmActionSheet';

/**
 * Clears every confirmed fill-in from the clinic's list after one confirmation.
 * Fill-ins stay confirmed and nobody is notified — they are only hidden.
 */
export function confirmClearAllConfirmedFillIns({
  clinicId,
  applicationIds,
  onCleared,
}: {
  clinicId: string;
  applicationIds: string[];
  onCleared?: () => void;
}) {
  const count = applicationIds.length;
  if (count === 0) return;

  showConfirmActionSheet({
    title: count === 1 ? 'Clear confirmed fill-in?' : `Clear ${count} confirmed fill-ins?`,
    message:
      'This removes them from your confirmed list. The fill-ins stay confirmed and nobody is notified.',
    confirmLabel: 'Clear all',
    onConfirm: async () => {
      const results = await Promise.allSettled(
        applicationIds.map((applicationId) => hideClinicApplication(clinicId, applicationId)),
      );
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed < count) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      onCleared?.();
      if (failed > 0) {
        Alert.alert(
          'Some fill-ins could not be cleared',
          `${failed} of ${count} could not be cleared. Please try again.`,
        );
      }
    },
  });
}
