// Sidebar groups. Every page in `nav` (resources.ts) appears exactly once; routes are unchanged.
import {
  Award, BookOpen, BriefcaseBusiness, Building2, CalendarCheck, ClipboardCheck, ClipboardList, FileText, Film, ListTodo, ChartColumn,
  GraduationCap, Images, Inbox, LayoutDashboard, LayoutTemplate, ListChecks, MessageSquareQuote, MessagesSquare, MonitorPlay,
  Newspaper, Plane, School, Settings, SlidersHorizontal, Trophy, UserCheck, UserCog, Users, UsersRound, type LucideIcon,
} from "lucide-react";
import { nav } from "./resources";

export type NavItem = { to: string; label: string; icon: LucideIcon };
export type NavGroup = { id: string; label: string; icon: LucideIcon; items: NavItem[] };

const label = (to: string) => {
  const item = nav.find((n) => n.to === to);
  if (!item) throw new Error(`Sidebar: unknown route "${to}"`);
  return item.label;
};
const item = (to: string, icon: LucideIcon, text = label(to)): NavItem => ({ to, label: text, icon });

export const navGroups: NavGroup[] = [
  {
    id: "overview", label: "Overview", icon: LayoutDashboard,
    items: [item("dashboard", LayoutDashboard)],
  },
  {
    id: "students", label: "Student Management", icon: Users,
    items: [
      item("student-accounts", UserCog, "Student Accounts"),
      item("students", UsersRound, "Enrollments"),
      item("points", Trophy, "Points History"),
    ],
  },
  {
    id: "courses", label: "Learning Management", icon: BookOpen,
    items: [
      item("courses", GraduationCap, "All Courses"),
      item("course-tasks", ListChecks, "Curriculum & Tasks"),
      item("videos", Film, "Video Management"),
      item("mcqs", ListTodo, "MCQ Management"),
      item("video-comments", MessagesSquare, "Video Comments"),
      item("assignments", ClipboardList, "Lesson Assignments"),
    ],
  },
  {
    id: "evaluation", label: "Assessment & Evaluation", icon: ClipboardCheck,
    items: [
      item("assessment-results", ChartColumn, "Assessment Results"),
      item("task-reviews", ClipboardCheck, "Task Reviews"),
      item("weekly-verification", CalendarCheck, "Weekly Verification"),
      item("peer-reviews", UserCheck, "Peer Reviews"),
    ],
  },
  {
    id: "batches", label: "Batches & Training", icon: School,
    items: [
      item("online-training", MonitorPlay, "Online Batches"),
      item("classroom-training", School, "Classroom Batches"),
      item("corporate-training", Building2, "Corporate Training"),
      item("overseas", Plane, "Overseas Education"),
    ],
  },
  {
    id: "certificates", label: "Certificates", icon: Award,
    items: [item("certificates", Award, "Manage Certificates")],
  },
  {
    id: "website", label: "Website & Leads", icon: LayoutTemplate,
    items: [
      item("website-content", LayoutTemplate, "Homepage & Content"),
      item("enquiries", Inbox, "Contact Enquiries"),
      item("placements", BriefcaseBusiness, "Placements"),
      item("testimonials", MessageSquareQuote, "Testimonials"),
      item("blog", Newspaper, "Blog"),
      item("colleges-gallery", Images, "Colleges & Gallery"),
    ],
  },
  {
    id: "settings", label: "System Settings", icon: Settings,
    items: [
      item("settings", SlidersHorizontal, "General Settings"),
      item("lms-settings", FileText, "LMS Settings"),
    ],
  },
];

// Guard: every existing page is in the sidebar once, and nothing else is.
const placed = navGroups.flatMap((g) => g.items.map((i) => i.to));
const missing = nav.filter((n) => !placed.includes(n.to)).map((n) => n.to);
const dupes = placed.filter((to, i) => placed.indexOf(to) !== i);
if (missing.length || dupes.length) throw new Error(`Sidebar groups out of sync — missing: ${missing.join(", ") || "none"}; duplicated: ${dupes.join(", ") || "none"}`);

/** The group that contains a path such as "/course-tasks". */
export const groupOf = (pathname: string) => navGroups.find((g) => g.items.some((i) => pathname === `/${i.to}` || pathname.startsWith(`/${i.to}/`)));

