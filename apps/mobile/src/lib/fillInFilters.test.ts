import type { ShiftPost, WorkerApplication } from '@chairside/api';
import { describe, expect, it } from 'vitest';

import {
  filterShiftPostsForFillInsListMode,
  getWorkerOpenListExcludedShiftIds,
  isFillInsTabMode,
  partitionWorkerShiftApplications,
  resolveDefaultWorkerFillInsHubTab,
  resolveWorkerFillInsTabMode,
} from '@/lib/fillInFilters';

function makeShiftPost(overrides: Partial<ShiftPost> & Pick<ShiftPost, 'id' | 'status' | 'shift_date'>): ShiftPost {
  return {
    clinic_id: 'clinic-1',
    title: 'Hygienist fill-in',
    role_type: 'hygienist',
    description: null,
    location: null,
    compensation: null,
    start_time: '09:00',
    end_time: '17:00',
    timezone: 'America/Toronto',
    created_at: '2026-08-09T12:00:00.000Z',
    updated_at: '2026-08-09T12:00:00.000Z',
    ...overrides,
  } as ShiftPost;
}

function makeApplication(
  overrides: Partial<WorkerApplication> & Pick<WorkerApplication, 'id' | 'status' | 'shift_date'>,
): WorkerApplication {
  return {
    job_post_id: null,
    shift_post_id: 'shift-1',
    clinic_id: 'clinic-1',
    clinic_name: 'Dental Clinic',
    post_title: 'Dental Hygienist',
    created_at: '2026-08-09T12:00:00.000Z',
    updated_at: '2026-08-09T12:00:00.000Z',
    status_note: null,
    status_closed_by: null,
    cover_message: null,
    interview_at: null,
    interview_timezone: null,
    interview_location: null,
    interview_notes: null,
    interview_proposed_at: null,
    interview_proposed_by: null,
    interview_proposed_timezone: null,
    interview_proposed_location: null,
    interview_proposed_notes: null,
    interview_proposal_message: null,
    worker_id: 'worker-1',
    worker_name: 'Jeffrey',
    ...overrides,
  } as WorkerApplication;
}

describe('partitionWorkerShiftApplications', () => {
  it('puts cover requests in upcomingInProgress, not confirmed', () => {
    const applied = makeApplication({
      id: 'app-applied',
      status: 'applied',
      shift_date: '2099-01-15',
      post_status: 'live',
    });
    const hired = makeApplication({
      id: 'app-hired',
      status: 'hired',
      shift_date: '2099-01-16',
      post_status: 'filled',
    });

    const result = partitionWorkerShiftApplications([applied, hired]);

    expect(result.upcomingInProgress.map((row) => row.id)).toEqual(['app-applied']);
    expect(result.upcomingConfirmed.map((row) => row.id)).toEqual(['app-hired']);
  });

  it('drops cover requests when the fill-in is filled, closed, or deleted', () => {
    const filled = makeApplication({
      id: 'app-filled',
      status: 'applied',
      shift_date: '2099-01-15',
      post_status: 'filled',
      shift_post_id: 'shift-filled',
    });
    const closed = makeApplication({
      id: 'app-closed',
      status: 'applied',
      shift_date: '2099-01-16',
      post_status: 'closed',
      shift_post_id: 'shift-closed',
    });
    const deleted = makeApplication({
      id: 'app-deleted',
      status: 'applied',
      shift_date: '2099-01-17',
      post_status: null,
      shift_post_id: null,
    });
    const live = makeApplication({
      id: 'app-live',
      status: 'applied',
      shift_date: '2099-01-18',
      post_status: 'live',
      shift_post_id: 'shift-live',
    });

    const result = partitionWorkerShiftApplications([filled, closed, deleted, live]);

    expect(result.upcomingInProgress.map((row) => row.id)).toEqual(['app-live']);
  });
});

describe('getWorkerOpenListExcludedShiftIds', () => {
  it('excludes pending and confirmed cover requests from Open browse', () => {
    const excluded = getWorkerOpenListExcludedShiftIds([
      makeApplication({
        id: 'app-applied',
        status: 'applied',
        shift_date: '2099-01-15',
        shift_post_id: 'shift-applied',
      }),
      makeApplication({
        id: 'app-hired',
        status: 'hired',
        shift_date: '2099-01-16',
        shift_post_id: 'shift-hired',
      }),
      makeApplication({
        id: 'app-declined',
        status: 'rejected',
        shift_date: '2099-01-17',
        shift_post_id: 'shift-declined',
      }),
    ]);

    expect([...excluded].sort()).toEqual(['shift-applied', 'shift-hired']);
  });
});

describe('filterShiftPostsForFillInsListMode', () => {
  it('keeps manually filled upcoming shifts in History when date filter is all', () => {
    const filledUpcoming = makeShiftPost({
      id: 'shift-filled',
      status: 'filled',
      shift_date: '2099-01-15',
    });
    const liveUpcoming = makeShiftPost({
      id: 'shift-live',
      status: 'live',
      shift_date: '2099-01-16',
    });

    expect(
      filterShiftPostsForFillInsListMode([filledUpcoming, liveUpcoming], 'active', 'open', 'all', 'all').map(
        (shift) => shift.id,
      ),
    ).toEqual(['shift-live']);

    expect(
      filterShiftPostsForFillInsListMode([filledUpcoming, liveUpcoming], 'history', 'all', 'all', 'all').map(
        (shift) => shift.id,
      ),
    ).toEqual(['shift-filled']);

    expect(
      filterShiftPostsForFillInsListMode([filledUpcoming], 'history', 'all', 'all', 'past'),
    ).toEqual([]);
  });

  it('keeps drafts out of Active and History, listed by last edited in Drafts', () => {
    const olderDraft = makeShiftPost({
      id: 'shift-draft-old',
      status: 'draft',
      shift_date: '2099-01-15',
      updated_at: '2026-08-09T12:00:00.000Z',
    });
    const newerDraft = makeShiftPost({
      id: 'shift-draft-new',
      status: 'draft',
      shift_date: '2099-01-20',
      updated_at: '2026-08-10T12:00:00.000Z',
    });
    const live = makeShiftPost({
      id: 'shift-live',
      status: 'live',
      shift_date: '2099-01-16',
    });
    const shifts = [olderDraft, live, newerDraft];

    expect(
      filterShiftPostsForFillInsListMode(shifts, 'drafts', 'all', 'all', 'all').map((s) => s.id),
    ).toEqual(['shift-draft-new', 'shift-draft-old']);
    expect(
      filterShiftPostsForFillInsListMode(shifts, 'history', 'all', 'all', 'all').map((s) => s.id),
    ).toEqual([]);
    expect(
      filterShiftPostsForFillInsListMode(shifts, 'active', 'open', 'all', 'all').map((s) => s.id),
    ).toEqual(['shift-live']);
  });
});

describe('isFillInsTabMode', () => {
  it('accepts pending along with existing tabs', () => {
    expect(isFillInsTabMode('pending')).toBe(true);
    expect(isFillInsTabMode('confirmed')).toBe(true);
    expect(isFillInsTabMode('availability')).toBe(false);
  });
});

describe('resolveWorkerFillInsTabMode', () => {
  it('maps hired upcoming applications to confirmed', () => {
    expect(
      resolveWorkerFillInsTabMode({
        status: 'hired',
        shift_date: '2099-01-15',
        status_closed_by: null,
      }),
    ).toBe('confirmed');
  });

  it('maps pending cover requests to pending', () => {
    expect(
      resolveWorkerFillInsTabMode({
        status: 'applied',
        shift_date: '2099-01-15',
        status_closed_by: null,
        post_status: 'live',
        shift_post_id: 'shift-1',
      }),
    ).toBe('pending');
  });

  it('maps closed or deleted cover requests to history', () => {
    expect(
      resolveWorkerFillInsTabMode({
        status: 'applied',
        shift_date: '2099-01-15',
        status_closed_by: null,
        post_status: 'closed',
        shift_post_id: 'shift-1',
      }),
    ).toBe('history');
    expect(
      resolveWorkerFillInsTabMode({
        status: 'applied',
        shift_date: '2099-01-15',
        status_closed_by: null,
        post_status: null,
        shift_post_id: null,
      }),
    ).toBe('history');
  });
});

describe('resolveDefaultWorkerFillInsHubTab', () => {
  it('prefers confirmed when any upcoming confirmed exist', () => {
    expect(
      resolveDefaultWorkerFillInsHubTab({
        upcomingConfirmed: 1,
        upcomingPending: 2,
      }),
    ).toBe('confirmed');
  });

  it('falls back to pending when only in-progress requests exist', () => {
    expect(
      resolveDefaultWorkerFillInsHubTab({
        upcomingConfirmed: 0,
        upcomingPending: 1,
      }),
    ).toBe('pending');
  });

  it('defaults to nearby when neither inbox has upcoming items', () => {
    expect(
      resolveDefaultWorkerFillInsHubTab({
        upcomingConfirmed: 0,
        upcomingPending: 0,
      }),
    ).toBe('open');
  });
});
