// Course plans for task-based courses.
// When the MERN course moved from 8 weeks to 6 months, students who had already started keep the
// original 8-week plan: their progress and certificate count only the original tasks (flagged
// `plan_8_week`), and the new tasks are shown to them as optional. An admin can move a student to
// the full plan at any time. Everyone else follows every published task of the course.

export const LEGACY_PLAN = "8-week";
export const FULL_PLAN = "6-month";

export const planOf = (student, courseId) => (student?.taskPlans?.[courseId] === LEGACY_PLAN ? LEGACY_PLAN : FULL_PLAN);

/** The tasks that count towards progress and the certificate for this student. */
export function planTasks(tasks, student, courseId) {
  if (planOf(student, courseId) !== LEGACY_PLAN) return tasks;
  const original = tasks.filter(t => t.plan_8_week === true);
  return original.length ? original : tasks;
}
