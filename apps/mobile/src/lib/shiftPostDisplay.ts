import type { ShiftPost } from '@chairside/api';
import { getRoleTypeLabel } from '@chairside/config';

import { formatFillInPostTitle } from '@chairside/config';

import {
  addDays,
  formatShiftDateLabel,
  isSameDay,
  parseISODate,
  startOfDay,
} from '@/lib/dates';
import { formatTimeRangePreview } from '@/lib/time';

export function formatShiftPostRoleTitle(roleType: string): string {
  return getRoleTypeLabel(roleType);
}

export function formatFillInRoleLabel(shiftDate: string): string {
  return formatFillInPostTitle(shiftDate);
}

export function formatShiftPostDateLabel(shiftDate: string | null | undefined): string {
  if (!shiftDate?.trim()) return 'Date TBD';
  const date = parseISODate(shiftDate);
  if (!date) return shiftDate;

  const label = formatShiftDateLabel(date);
  const today = startOfDay(new Date());

  if (isSameDay(date, today)) return `Today · ${label}`;
  if (isSameDay(date, addDays(today, 1))) return `Tomorrow · ${label}`;
  return label;
}

export const HOURS_TO_BE_DISCUSSED_LABEL = 'Hours to be discussed';

type ShiftHoursFields = Pick<ShiftPost, 'shift_date' | 'start_time' | 'end_time'> & {
  hours_tbd?: boolean | null;
};

/** Hours text for a fill-in: the time range, "Hours to be discussed", or null when unknown. */
function formatShiftHours(shift: ShiftHoursFields): string | null {
  if (shift.hours_tbd === true) return HOURS_TO_BE_DISCUSSED_LABEL;
  return formatTimeRangePreview(shift.start_time, shift.end_time);
}

export function formatShiftPostMeta(shift: ShiftHoursFields): string {
  const hasDate = Boolean(shift.shift_date?.trim());
  const hours = formatShiftHours(shift);
  if (!hasDate && !hours) return 'Schedule TBD';
  if (!hasDate) return hours!;
  const dateLabel = formatShiftPostDateLabel(shift.shift_date);
  return hours ? `${dateLabel} · ${hours}` : dateLabel;
}

/** Hours (and Today/Tomorrow when relevant) without repeating the written date. */
export function formatShiftPostTimeDetail(shift: ShiftHoursFields): string | null {
  const hours = formatShiftHours(shift);
  if (!hours) return null;

  const date = parseISODate(shift.shift_date);
  if (!date) return hours;

  const today = startOfDay(new Date());
  if (isSameDay(date, today)) return `Today · ${hours}`;
  if (isSameDay(date, addDays(today, 1))) return `Tomorrow · ${hours}`;
  return hours;
}
