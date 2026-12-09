// Live course list from the backend (the same data the Admin Panel edits), merged over the
// static catalogue in courses.ts. If the API can't be reached, the static catalogue is used.
import { useEffect, useState } from "react";
import { courses as fallbackCourses, type Course, type CourseStatus } from "@/data/courses";
import { API } from "@/lib/studentApi";

const API_URL = (import.meta.env.VITE_ADMIN_API_URL as string | undefined)?.replace(/\/$/, "") || API;

interface ApiCourse {
  id?: string;
  slug?: string;
  title?: string;
  short?: string;
  description?: string;
  duration?: string;
  fees?: string | number;
  level?: string;
  category?: string;
  syllabus?: string[];
  modules?: Course["modules"];
  projects?: string[];
  outcomes?: string[];
  prerequisites?: string[];
  schedule?: string;
  image?: string;
  published?: boolean;
  status?: string;
}

const STATUSES: CourseStatus[] = ["available", "coming_soon", "inactive"];
const nonEmpty = <T,>(value: T[] | undefined) => (value && value.length ? value : undefined);

function toCourse(item: ApiCourse): Course {
  const id = item.slug || item.id || "";
  const existing = fallbackCourses.find((course) => course.id === id);
  return {
    ...existing,
    id,
    title: item.title || existing?.title || "Untitled Course",
    short: item.short || existing?.short || "",
    description: item.description || existing?.description || "",
    duration: item.duration || existing?.duration || "",
    fees: String(item.fees ?? existing?.fees ?? ""),
    level:
      item.level === "Beginner" || item.level === "Intermediate" || item.level === "Advanced"
        ? item.level
        : existing?.level || "Beginner",
    category: item.category || existing?.category || "General",
    syllabus: nonEmpty(item.syllabus) || existing?.syllabus || [],
    modules: nonEmpty(item.modules) || existing?.modules,
    projects: nonEmpty(item.projects) || existing?.projects,
    outcomes: nonEmpty(item.outcomes) || existing?.outcomes || [],
    prerequisites: nonEmpty(item.prerequisites) || existing?.prerequisites,
    schedule: item.schedule || existing?.schedule,
    image: item.image || existing?.image,
    // The Admin Panel decides the status; courses saved before statuses existed are available.
    status: STATUSES.includes(item.status as CourseStatus) ? (item.status as CourseStatus) : "available",
  } satisfies Course;
}

export async function fetchCourses(): Promise<Course[]> {
  const response = await fetch(`${API_URL}/api/courses`);
  if (!response.ok) throw new Error(`Courses API failed: ${response.status}`);
  const result: unknown = await response.json();

  // API normally returns an array; also support { value: [...] }.
  const data: ApiCourse[] = Array.isArray(result)
    ? result
    : result && typeof result === "object" && "value" in result && Array.isArray((result as { value: unknown }).value)
      ? (result as { value: ApiCourse[] }).value
      : [];
  if (!data.length) throw new Error("Courses API returned no courses");

  const live = data.filter((item) => item.published !== false).map(toCourse).filter((c) => c.status !== "inactive");
  // Keep the familiar catalogue order; courses added in the Admin Panel come after.
  const order = new Map(fallbackCourses.map((c, i) => [c.id, i]));
  return live.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
}

let cache: Course[] | null = null;
let inflight: Promise<Course[]> | null = null;

const staticCourses = () => fallbackCourses.filter((c) => c.status !== "inactive");

/** Course list for the website: static catalogue first, then the live list once it loads. */
export function useCourses(): Course[] {
  const [list, setList] = useState<Course[]>(cache ?? staticCourses());
  useEffect(() => {
    if (cache) return;
    let active = true;
    inflight ??= fetchCourses().catch(() => staticCourses());
    inflight.then((courses) => {
      cache = courses;
      if (active) setList(courses);
    });
    return () => { active = false; };
  }, []);
  return list;
}

/** One course by its URL id, preferring live data (status, title…) over the static catalogue. */
export function useCourse(id: string | undefined): Course | null {
  const list = useCourses();
  if (!id) return null;
  const found = list.find((c) => c.id === id);
  if (found) return found;
  const known = fallbackCourses.find((c) => c.id === id) ?? null;
  // Once live data has loaded, a catalogue course missing from it was hidden in the Admin Panel.
  return known && cache && list === cache ? { ...known, status: "inactive" } : known;
}
