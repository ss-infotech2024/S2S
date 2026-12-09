// Working-day calendar: weekends are skipped for task due dates and peer review deadlines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstWorkingDay, workingDayDate, workingDayNumber, addWorkingDays, isWeekend, weekdayOf, weekOfDay } from "../server/workdays.js";
import { taskDueDate } from "../server/tasks.js";

// 2026-12-07 is a Monday.
const MON = "2026-12-07", FRI = "2026-12-11", SAT = "2026-12-12", SUN = "2026-12-13", NEXT_MON = "2026-12-14";

test("a course starting on Monday: days 1–5 are Monday–Friday and day 6 is the next Monday", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(n => workingDayDate(MON, n)),
    ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"]);
  assert.equal(workingDayDate(MON, 10), "2026-12-18");
  assert.equal(workingDayDate(MON, 130), "2027-06-04", "day 130 is the Friday of week 26");
});

test("a course starting on Friday: day 2 skips the weekend", () => {
  assert.equal(workingDayDate(FRI, 1), FRI);
  assert.equal(workingDayDate(FRI, 2), NEXT_MON);
  assert.equal(workingDayDate(FRI, 6), "2026-12-18");
});

test("a course starting on Saturday or Sunday begins on the following Monday", () => {
  for (const start of [SAT, SUN]) {
    assert.equal(firstWorkingDay(start), NEXT_MON);
    assert.equal(workingDayDate(start, 1), NEXT_MON);
    assert.equal(workingDayDate(start, 5), "2026-12-18");
  }
  assert.equal(firstWorkingDay(MON), MON);
});

test("no due date ever falls on a weekend, and due dates cross weekends correctly", () => {
  for (const start of [MON, "2026-12-09", FRI, SAT, SUN]) {
    for (let n = 1; n <= 130; n++) assert.equal(isWeekend(workingDayDate(start, n)), false, `${start} day ${n}`);
  }
  assert.equal(workingDayDate("2026-12-10", 3), NEXT_MON, "Thursday start: Thu, Fri, then Monday");
  assert.equal(workingDayNumber(MON, NEXT_MON), 6);
  assert.equal(workingDayNumber(MON, SUN), 5, "the weekend counts as the Friday before");
  assert.equal(workingDayNumber(MON, "2026-12-01"), 0);
});

test("peer review deadlines skip the weekend and keep the time of day", () => {
  assert.equal(addWorkingDays("2026-12-11T15:00:00.000Z", 2).toISOString(), "2026-12-15T15:00:00.000Z", "Friday + 2 → Tuesday");
  assert.equal(addWorkingDays("2026-12-08T09:30:00.000Z", 2).toISOString(), "2026-12-10T09:30:00.000Z", "Tuesday + 2 → Thursday");
  assert.equal(addWorkingDays("2026-12-12T10:00:00.000Z", 1).toISOString(), "2026-12-15T00:00:00.000Z", "Saturday counts from Monday");
  assert.equal(addWorkingDays("2026-12-10T12:00:00.000Z", 5).toISOString(), "2026-12-17T12:00:00.000Z");
});

test("task due dates: working days from the start, or the admin's fixed date", () => {
  assert.equal(taskDueDate({ due_day: 6 }, SAT), "2026-12-21");
  assert.equal(taskDueDate({ due_day: 5 }, MON), FRI);
  assert.equal(taskDueDate({ due_day: 5, due_date: "2027-01-02" }, MON), "2027-01-02", "a fixed date wins, even if it is a weekend");
  assert.equal(taskDueDate({ due_day: 5 }, null), "");
});

test("weekday labels and weeks follow the Monday–Friday schedule", () => {
  assert.deepEqual([1, 5, 6, 130].map(weekdayOf), ["Monday", "Friday", "Monday", "Friday"]);
  assert.deepEqual([1, 5, 6, 130].map(weekOfDay), [1, 1, 2, 26]);
});
