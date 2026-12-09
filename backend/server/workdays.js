// Working-day calendar for task-based courses: Monday to Friday count, Saturday and Sunday are skipped.
// Every due date and peer review deadline goes through these helpers, so the student website,
// the admin panel and the API always agree. Dates are "YYYY-MM-DD" strings in UTC, like the rest of the LMS.

const DAY_MS = 864e5;
const toDate = iso => new Date(`${iso}T00:00:00Z`);
const toIso = d => d.toISOString().slice(0, 10);

export const WORKING_DAYS_PER_WEEK = 5;
export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/** True for Saturday and Sunday. */
export const isWeekend = date => {
  const day = (typeof date === "string" ? toDate(date) : date).getUTCDay();
  return day === 0 || day === 6;
};

/** The date itself on a weekday; the following Monday when it falls on a weekend. */
export function firstWorkingDay(iso) {
  const d = toDate(iso);
  while (isWeekend(d)) d.setUTCDate(d.getUTCDate() + 1);
  return toIso(d);
}

/** The date of working day `n` of a course that starts on `startIso` (day 1 = the first working day). */
export function workingDayDate(startIso, n) {
  const d = toDate(firstWorkingDay(startIso));
  let left = Math.max(1, Math.trunc(Number(n)) || 1) - 1;
  // Whole weeks first (5 working days = 7 calendar days), then single days.
  d.setUTCDate(d.getUTCDate() + Math.floor(left / WORKING_DAYS_PER_WEEK) * 7);
  left %= WORKING_DAYS_PER_WEEK;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!isWeekend(d)) left -= 1;
  }
  return toIso(d);
}

/** Which working day of the course `iso` is (0 before the course starts; a weekend counts as the Friday before). */
export function workingDayNumber(startIso, iso) {
  const start = toDate(firstWorkingDay(startIso));
  const end = toDate(iso);
  if (end < start) return 0;
  let n = 0;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) if (!isWeekend(d)) n += 1;
  return n;
}

/**
 * A moment `days` working days after `from` (a Date or ISO timestamp), keeping the time of day.
 * Used for peer review deadlines: assigned Friday 15:00 with 2 days → due Tuesday 15:00.
 * Starting on a weekend counts from Monday 00:00.
 */
export function addWorkingDays(from, days) {
  const d = new Date(from);
  if (isWeekend(d)) {
    while (isWeekend(d)) d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(0, 0, 0, 0);
  }
  let left = Math.max(0, Math.trunc(Number(days)) || 0);
  while (left > 0) {
    d.setTime(d.getTime() + DAY_MS);
    if (!isWeekend(d)) left -= 1;
  }
  return d;
}

/** Monday–Friday label for working day `n` (day 1 is a Monday when the course starts on a Monday). */
export const weekdayOf = n => WEEKDAY_NAMES[(Math.max(1, Math.trunc(Number(n)) || 1) - 1) % WORKING_DAYS_PER_WEEK];

/** Course week (1-based) that working day `n` falls in. */
export const weekOfDay = n => Math.ceil(Math.max(1, Math.trunc(Number(n)) || 1) / WORKING_DAYS_PER_WEEK);
