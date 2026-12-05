import type { ShiftPost, WorkerApplication } from '@chairside/api';
import { isWorkerFillInCoverRequestActive } from '@chairside/config';

import { parseISODate, startOfDay, todayISO } from '@/lib/dates';
import type { RoleTypeFilter, ShiftDateFilter, ShiftStatusFilter } from '@/lib/postingFilters';
import { filterShiftPosts } from '@/lib/postingFilters';

export type FillInsListMode = 'active' | 'drafts' | 'history';
export type FillInsTabMode = 'open' | 'pending' | 'confirmed' | 'history';

const IN_PROGRESS_STATUSES = ['applied', 'reviewed', 'in_progress'] as const;

/** Matches ACTIVE_SHIFT_COVER_STATUSES + hired — hide from Open browse. */
const OPEN_LIST_EXCLUDED_STATUSES = new Set([
  'applied',
  'reviewed',
  'in_progress',
  'interview_offered',
  'interview_scheduled',
  'hired',
]);

export function getWorkerOpenListExcludedShiftIds(
  applications: Array<Pick<WorkerApplication, 'shift_post_id' | 'status'>>,
): Set<string> {
  const excluded = new Set<string>();
  for (const application of applications) {
    if (!application.shift_post_id) continue;
    if (OPEN_LIST_EXCLUDED_STATUSES.has(application.status)) {
      excluded.add(application.shift_post_id);
    }
  }
  return excluded;
}

function isCancelledShiftApplication(application: WorkerApplication): boolean {
  return application.status === 'rejected' && Boolean(application.status_closed_by);
}

function isDeclinedShiftApplication(application: WorkerApplication): boolean {
  return application.status === 'rejected' && !application.status_closed_by;
}

export function isTodayOrUpcomingShiftDate(shiftDate: string | null | undefined): boolean {
  if (!shiftDate) return false;
  return shiftDate >= todayISO();
}

export function isPastShiftDate(shiftDate: string | null | undefined): boolean {
  if (!shiftDate) return false;
  const parsed = parseISODate(shiftDate);
  if (!parsed) return false;
  return parsed.getTime() < startOfDay(new Date()).getTime();
}

export function isExpiredLiveShift(shift: Pick<ShiftPost, 'status' | 'shift_date'>): boolean {
  return shift.status === 'live' && isPastShiftDate(shift.shift_date);
}

/** Which fill-ins inbox tab should stay selected for a given shift application. */
export function resolveWorkerFillInsTabMode(
  application:
    | Pick<
        WorkerApplication,
        'status' | 'shift_date' | 'status_closed_by' | 'post_status' | 'shift_post_id'
      >
    | null
    | undefined,
): Exclude<FillInsTabMode, 'open'> {
  if (!application) return 'pending';

  if (application.status === 'hired') {
    return isPastShiftDate(application.shift_date) ? 'history' : 'confirmed';
  }

  if (
    isWorkerFillInCoverRequestActive(application) &&
    IN_PROGRESS_STATUSES.includes(application.status as (typeof IN_PROGRESS_STATUSES)[number]) &&
    isTodayOrUpcomingShiftDate(application.shift_date)
  ) {
    return 'pending';
  }

  return 'history';
}

/**
 * Default Fill-ins hub tab: prefer upcoming confirmed, then in-progress requests,
 * otherwise Nearby. Deep-link `?tab=` should still win at the screen.
 */
export function resolveDefaultWorkerFillInsHubTab(counts: {
  upcomingConfirmed: number;
  upcomingPending: number;
}): FillInsTabMode {
  if (counts.upcomingConfirmed > 0) return 'confirmed';
  if (counts.upcomingPending > 0) return 'pending';
  return 'open';
}

function compareShiftApplicationsByDateAsc(a: WorkerApplication, b: WorkerApplication): number {
  const dateCompare = (a.shift_date ?? '').localeCompare(b.shift_date ?? '');
  if (dateCompare !== 0) return dateCompare;
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

function compareShiftApplicationsByDateDesc(a: WorkerApplication, b: WorkerApplication): number {
  const dateCompare = (b.shift_date ?? '').localeCompare(a.shift_date ?? '');
  if (dateCompare !== 0) return dateCompare;
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

export function partitionWorkerShiftApplications(applications: WorkerApplication[]) {
  const upcomingConfirmed = applications
    .filter((application) => application.status === 'hired' && isTodayOrUpcomingShiftDate(application.shift_date))
    .sort(compareShiftApplicationsByDateAsc);

  const pastConfirmed = applications
    .filter((application) => application.status === 'hired' && isPastShiftDate(application.shift_date))
    .sort(compareShiftApplicationsByDateDesc);

  const upcomingInProgress = applications
    .filter(
      (application) =>
        isWorkerFillInCoverRequestActive(application) &&
        IN_PROGRESS_STATUSES.includes(application.status as (typeof IN_PROGRESS_STATUSES)[number]) &&
        isTodayOrUpcomingShiftDate(application.shift_date),
    )
    .sort(compareShiftApplicationsByDateAsc);

  const cancelledApplications = applications
    .filter(isCancelledShiftApplication)
    .sort(compareShiftApplicationsByDateDesc);

  const declinedApplications = applications
    .filter(isDeclinedShiftApplication)
    .sort(compareShiftApplicationsByDateDesc);

  const upcomingCancelled = cancelledApplications.filter((application) =>
    isTodayOrUpcomingShiftDate(application.shift_date),
  );

  const pastCancelled = cancelledApplications.filter((application) =>
    isPastShiftDate(application.shift_date),
  );

  const pastInProgress = applications
    .filter(
      (application) =>
        isWorkerFillInCoverRequestActive(application) &&
        IN_PROGRESS_STATUSES.includes(application.status as (typeof IN_PROGRESS_STATUSES)[number]) &&
        isPastShiftDate(application.shift_date),
    )
    .sort(compareShiftApplicationsByDateDesc);

  return {
    upcomingConfirmed,
    pastConfirmed,
    upcomingInProgress,
    upcomingCancelled,
    pastInProgress,
    pastCancelled,
    cancelledApplications,
    declinedApplications,
  };
}

export function isHistoryShift(shift: ShiftPost): boolean {
  return (
    isPastShiftDate(shift.shift_date) ||
    shift.status === 'filled' ||
    shift.status === 'closed'
  );
}

export function filterShiftPostsForFillInsListMode(
  shifts: ShiftPost[],
  mode: FillInsListMode,
  statusFilter: ShiftStatusFilter,
  roleTypeFilter: RoleTypeFilter,
  dateFilter: ShiftDateFilter,
): ShiftPost[] {
  if (mode === 'active') {
    return filterShiftPosts(shifts, 'open', roleTypeFilter, 'all').filter((shift) =>
      isTodayOrUpcomingShiftDate(shift.shift_date),
    );
  }

  if (mode === 'drafts') {
    // Work in progress: most recently edited first, regardless of shift date.
    return filterShiftPosts(shifts, 'all', roleTypeFilter, 'all')
      .filter((shift) => shift.status === 'draft')
      .sort(
        (a, b) =>
          b.updated_at.localeCompare(a.updated_at) || b.created_at.localeCompare(a.created_at),
      );
  }

  return filterShiftPosts(shifts, statusFilter, roleTypeFilter, dateFilter)
    .filter(isHistoryShift)
    .sort((a, b) => {
      const dateCompare = (b.shift_date ?? '').localeCompare(a.shift_date ?? '');
      if (dateCompare !== 0) return dateCompare;
      return b.created_at.localeCompare(a.created_at);
    });
}

/** Open, today-or-upcoming fill-ins — excludes history. */
export function countActiveFillIns(shifts: ShiftPost[]): number {
  return filterShiftPostsForFillInsListMode(shifts, 'active', 'open', 'all', 'all').length;
}

export const FILL_INS_LIST_MODE_OPTIONS: { value: FillInsListMode; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'drafts', label: 'Drafts' },
  { value: 'history', label: 'History' },
];

export const FILL_INS_TAB_MODE_OPTIONS: { value: FillInsTabMode; label: string }[] = [
  { value: 'pending', label: 'Requested' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'history', label: 'History' },
  { value: 'open', label: 'Nearby' },
];

export function isFillInsTabMode(value: string | undefined): value is FillInsTabMode {
  return (
    value === 'open' || value === 'pending' || value === 'confirmed' || value === 'history'
  );
}
