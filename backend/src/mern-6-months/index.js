// The 6-month (26-week) MERN curriculum: 5 daily tasks a week (Monday–Friday, 130 in total), one weekly
// assignment each Friday (26), three major projects and the final capstone.
//
// Every task of the original 8-week plan is kept (same document, same submissions, reviews and points)
// and moved to a slot in this plan; the migration in server/tasks.js adds the new tasks around them.
// Due days are working days from the student's start date (see server/workdays.js).
import { FULLSTACK_COURSE, LEGACY_DAILY, LEGACY_WEEKLY, LEGACY_MAJOR, LEGACY_FINAL } from "../fullstack-curriculum.js";
import { DAILY_GUIDES as LEGACY_GUIDES } from "../fullstack-guides.js";
import { PRACTICE, PROJECT, folderOf, guideOf } from "./helpers.js";
import { DAYS_01_09 } from "./days-01-09.js";
import { DAYS_10_18 } from "./days-10-18.js";
import { DAYS_19_26 } from "./days-19-26.js";
import { WEEKLY, PROJECT_GUIDES, FINAL_GUIDE } from "./weekly.js";

export const TOTAL_WEEKS = 26;
export const DAYS_PER_WEEK = 5;

export const MERN_WEEKS = [
  "Getting Started: Tools, Git & HTML", "CSS Fundamentals & Layout", "Responsive Design & Modern CSS",
  "JavaScript Fundamentals", "DOM & Events", "Arrays, Objects & Browser Storage", "Advanced JavaScript",
  "Asynchronous JavaScript & APIs", "Git & GitHub Team Workflow", "React Fundamentals", "React Effects, Refs & Styling",
  "Advanced React", "State Management & API Integration", "Node.js Fundamentals", "Express.js", "MongoDB",
  "Mongoose & Database-backed APIs", "Authentication & Authorization", "Full-Stack MERN Integration",
  "Files, Real-time & Integrations", "Testing & Debugging", "Security Fundamentals", "Performance Optimization",
  "Deployment & DevOps Basics", "Capstone: Plan & Build", "Capstone: Finish, Deploy & Present",
].map((title, i) => ({ number: i + 1, title }));

/** Course fields for the 6-month plan. Text fields are only replaced if they still hold the original 8-week wording. */
export const MERN_COURSE = {
  duration: "6 Months",
  task_weeks: MERN_WEEKS,
  description:
    "A 6-month (26-week), task-based program that takes you from your first web page to a deployed, tested and secured MERN application. You get a practical task every working day (Monday to Friday — weekends are off), a weekly assignment every Friday, three major projects and a final capstone, all reviewed by our trainers.",
  syllabus: [
    "Month 1 (Weeks 1–4): Tools, Git, HTML, CSS, responsive design and JavaScript fundamentals",
    "Month 2 (Weeks 5–9): DOM, advanced and asynchronous JavaScript, APIs and the Git team workflow",
    "Month 3 (Weeks 10–13): React fundamentals, advanced React, state management and API integration",
    "Month 4 (Weeks 14–18): Node.js, Express.js, MongoDB, Mongoose and authentication",
    "Month 5 (Weeks 19–22): Full-stack MERN integration, real-time features, testing and security",
    "Month 6 (Weeks 23–26): Performance, deployment, DevOps basics and the final capstone",
  ],
};
export const LEGACY_COURSE_TEXT = {
  duration: FULLSTACK_COURSE.duration,
  description: FULLSTACK_COURSE.description,
  syllabus: FULLSTACK_COURSE.syllabus,
};

/** Where the original projects and the final capstone sit in the 6-month plan. */
const PROJECT_SLOTS = [{ week: 6, due_day: 30 }, { week: 13, due_day: 65 }, { week: 20, due_day: 100 }];
const FINAL_SLOT = { week: 26, due_day: 130 };

const DAYS = [...DAYS_01_09, ...DAYS_10_18, ...DAYS_19_26];
const withShots = (req, type) => ({ ...req, screenshots: type === "daily" ? "required" : "optional" });

export const seedKey = (type, n) => `mern6:${type}:${n ?? "final"}`;

/**
 * Every task of the 6-month plan, in order. Each item has the task fields (no id / course_id) plus:
 *   seed_key — stable identity used by migrations
 *   legacy   — how to find the matching task of the original 8-week plan ({ type, day | week | index }), or null
 */
export function mernPlan() {
  const items = [];
  for (const d of DAYS) {
    const week = Math.ceil(d.day / DAYS_PER_WEEK);
    const schedule = { type: "daily", week, day: d.day, order: d.day, due_day: d.day };
    if (d.kind === "legacy") {
      const [, title, topic, description, instructions, expected_output, difficulty, requirements] = LEGACY_DAILY[d.legacyDay - 1];
      items.push({
        ...schedule, title, topic, description, instructions, expected_output, difficulty,
        requirements: withShots(requirements ?? PRACTICE, "daily"),
        guide: LEGACY_GUIDES[d.legacyDay] ?? null,
        seed_key: seedKey("daily", d.day), legacy: { type: "daily", day: d.legacyDay },
      });
    } else {
      items.push({
        ...schedule, title: d.title, topic: d.topic, description: d.description, instructions: d.instructions,
        expected_output: d.expected_output, difficulty: d.difficulty, requirements: withShots(d.requirements, "daily"),
        guide: guideOf(d.en, d.hi, folderOf(week, d.day)),
        seed_key: seedKey("daily", d.day), legacy: null,
      });
    }
  }
  for (const w of WEEKLY) {
    const schedule = { type: "weekly", week: w.week, day: null, order: 100 + w.week, due_day: w.week * DAYS_PER_WEEK };
    const guide = guideOf(w.en, w.hi, folderOf(w.week));
    if (w.kind === "legacy") {
      const [, title, topic, description, instructions, expected_output, difficulty] = LEGACY_WEEKLY[w.legacyWeek - 1];
      items.push({
        ...schedule, title, topic, description, instructions, expected_output, difficulty,
        requirements: withShots({ github: "required", live_url: "required", linkedin: "optional" }, "weekly"),
        guide, seed_key: seedKey("weekly", w.week), legacy: { type: "weekly", week: w.legacyWeek },
      });
    } else {
      items.push({
        ...schedule, title: w.title, topic: w.topic, description: w.description, instructions: w.instructions,
        expected_output: w.expected_output, difficulty: w.difficulty, requirements: withShots(w.requirements, "weekly"),
        guide, seed_key: seedKey("weekly", w.week), legacy: null,
      });
    }
  }
  LEGACY_MAJOR.forEach(([title, topic, description, instructions, expected_output, difficulty], i) => {
    const slot = PROJECT_SLOTS[i];
    items.push({
      type: "project", week: slot.week, day: null, order: 200 + i, due_day: slot.due_day,
      title, topic, description, instructions, expected_output, difficulty,
      requirements: withShots(PROJECT, "project"),
      guide: guideOf(...PROJECT_GUIDES[i], folderOf(slot.week)),
      seed_key: seedKey("project", i + 1), legacy: { type: "project", index: i },
    });
  });
  const [title, topic, description, instructions, expected_output, difficulty] = LEGACY_FINAL;
  items.push({
    type: "final", week: FINAL_SLOT.week, day: null, order: 300, due_day: FINAL_SLOT.due_day,
    title, topic, description, instructions, expected_output, difficulty,
    requirements: withShots(PROJECT, "final"),
    guide: guideOf(...FINAL_GUIDE, folderOf(FINAL_SLOT.week)),
    seed_key: seedKey("final"), legacy: { type: "final" },
  });
  return items;
}
