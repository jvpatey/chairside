import { getWorkerApplication, type WorkerApplication } from '@chairside/api';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { FormScreen } from '@/components/ui/FormScreen';
import { PageLoadingDetail } from '@/components/ui/PageLoadingState';
import { WorkerApplicationDetailCard } from '@/components/worker/WorkerApplicationDetailCard';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import {
  getWorkerApplicationPostingReturnOptions,
  getWorkerJobDetailRoute,
  getWorkerShiftDetailRoute,
  WORKER_PAST_FILLINS,
  type WorkerApplicationReturnTarget,
  type WorkerShiftReturnTarget,
} from '@/lib/routing';
import { useThemedStyles } from '@/theme';

/** Fill-in requests live on the fill-in page itself — map where Back should land. */
function getShiftReturnTarget(returnTo: WorkerApplicationReturnTarget): WorkerShiftReturnTarget {
  return returnTo === 'dashboard-fill-ins' || returnTo === 'dashboard-applications'
    ? 'dashboard-fill-ins'
    : 'fill-ins-tab';
}

type WorkerApplicationDetailPaneProps = {
  applicationId: string;
  returnTo?: WorkerApplicationReturnTarget;
  /** Split-view detail: Close clears selection instead of leaving the Applications hub. */
  onClose?: () => void;
  embedded?: boolean;
};

export function WorkerApplicationDetailPane({
  applicationId,
  returnTo = 'applications-tab',
  onClose,
  embedded = false,
}: WorkerApplicationDetailPaneProps) {
  const { user } = useAuth();
  const [application, setApplication] = useState<WorkerApplication | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const { markApplicationSeen, refreshPending } = useApplicationTabBadge();

  const styles = useThemedStyles(({ spacing }) => ({
    content: { gap: spacing.lg },
  }));

  const handleClosed = useCallback(async () => {
    setApplication(null);
    setFormError(null);
    onClose?.();
    await refreshPending();
  }, [onClose, refreshPending]);

  const load = useCallback(async () => {
    if (!user?.id || !applicationId) {
      setApplication(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const row = await getWorkerApplication(user.id, applicationId);
      if (!row) {
        const message = 'This application may have been removed.';
        setFormError(message);
        if (Platform.OS !== 'web') {
          Alert.alert('Application not found', message);
        }
        onClose?.();
        return;
      }
      if (row.post_type === 'shift') {
        // Fill-in requests (pending, confirmed, or closed/deleted) live in Fill-ins, not the job application screen.
        await markApplicationSeen(row.id);
        router.replace(
          row.shift_post_id
            ? getWorkerShiftDetailRoute(row.shift_post_id, getShiftReturnTarget(returnTo))
            : WORKER_PAST_FILLINS,
        );
        return;
      }

      setApplication(row);
      setFormError(null);
      await markApplicationSeen(row.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setFormError(message);
      if (Platform.OS !== 'web') {
        Alert.alert('Could not load application', message);
      }
      onClose?.();
    } finally {
      setIsLoading(false);
    }
  }, [applicationId, markApplicationSeen, onClose, returnTo, user?.id]);

  useRefreshOnFocus(load);

  const handleViewPosting = () => {
    if (!application) return;
    const postingReturnOptions = getWorkerApplicationPostingReturnOptions(
      application.id,
      returnTo,
    );
    if (application.post_type === 'job' && application.job_post_id) {
      router.push(getWorkerJobDetailRoute(application.job_post_id, postingReturnOptions));
      return;
    }
    if (application.post_type === 'shift' && application.shift_post_id) {
      router.push(getWorkerShiftDetailRoute(application.shift_post_id, postingReturnOptions));
    }
  };

  return (
    <FormScreen
      title={application ? 'Your application' : ''}
      accent="tertiary"
      onBack={onClose}
      backLabel={embedded ? 'Close' : undefined}
      transparentBackground={embedded && Platform.OS === 'web'}
    >
      <View style={styles.content}>
        <FormErrorBanner message={formError} />
        {isLoading ? (
          <PageLoadingDetail />
        ) : application ? (
          <WorkerApplicationDetailCard
            application={application}
            returnTo={returnTo}
            onViewPosting={handleViewPosting}
            onUpdated={() => void load()}
            onCancelled={() => void handleClosed()}
            onHidden={() => void handleClosed()}
          />
        ) : null}
      </View>
    </FormScreen>
  );
}
