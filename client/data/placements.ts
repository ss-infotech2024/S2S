/**
 * Placement banners from `public/Placement/`.
 *
 * Name, company and package below are transcribed from the text printed on each
 * banner — keep them in sync if a banner is replaced. The originals are never
 * served directly in grids; `public/Placement/optimized/` holds resized WebP
 * copies (`<n>-sm.webp` / `<n>-md.webp`, `landscape-<n>-sm.webp` / `-md.webp`).
 */

export interface IndividualPlacement {
  id: number;
  name: string;
  company: string;
  /** Package in LPA, as printed on the banner */
  lpa: number;
}

export interface CombinedPlacement {
  id: number;
  /** Students shown on the banner, in order */
  students: string[];
}

const P = "/Placement";

export const individualPlacements: IndividualPlacement[] = [
  { id: 13, name: "Tanmay Agnihotri", company: "IDFC FIRST Bank", lpa: 12 },
  { id: 14, name: "Jayesh Chakole", company: "Oracle", lpa: 12 },
  { id: 7, name: "Samiksha Tamboli", company: "NuSummit Technologies", lpa: 10 },
  { id: 11, name: "Prajakta Dengre", company: "PwC", lpa: 9 },
  { id: 12, name: "Mrunal Umredkar", company: "Capgemini", lpa: 6.5 },
  { id: 5, name: "Nehal Mane", company: "HCLTech", lpa: 4.5 },
  { id: 8, name: "Riya Chauhan", company: "Tech Mahindra", lpa: 4.5 },
  { id: 9, name: "Minal Gharde", company: "Tech Mahindra", lpa: 4.5 },
  { id: 10, name: "Pratik Ahir", company: "Tech Mahindra", lpa: 4.5 },
  { id: 3, name: "Nihal Bansod", company: "Teleperformance", lpa: 4.2 },
  { id: 6, name: "Kaushik Morya", company: "Technetics IT Services", lpa: 3.8 },
  { id: 1, name: "Dev Paliya", company: "HotelKey", lpa: 3.7 },
  { id: 15, name: "Vedhai Satpute", company: "Tech Mahindra", lpa: 3.6 },
  { id: 16, name: "Vedhai Satpute", company: "Starnext", lpa: 3.6 },
  { id: 2, name: "Atharva Wankhede", company: "HotelKey", lpa: 3.5 },
  { id: 4, name: "Shravni Thete", company: "HCLTech", lpa: 3.2 },
];

export const combinedPlacements: CombinedPlacement[] = [
  { id: 1, students: ["Shravni Thete", "Nihal Bansod", "Dev Paliya", "Atharva Wankhede"] },
  { id: 2, students: ["Nehal Mane", "Kaushik Morya", "Samiksha Tamboli", "Riya Chauhan"] },
  { id: 3, students: ["Minal Gharde", "Kaushik Morya", "Prajakta Dengre", "Mrunal Umredkar"] },
  { id: 4, students: ["Tanmay Agnihotri", "Jayesh Chakole", "Vedhai Satpute", "Kunal Farkade"] },
];

/**
 * Bump a banner's number here whenever its PNG is replaced (and its WebP copies
 * regenerated), so browsers and CDNs fetch the new file instead of a cached one.
 */
const bannerVersion: Record<number, number> = {
  11: 2, // banner re-designed on 2026-12-01
};

export const individualImage = (id: number) => {
  const v = bannerVersion[id] ? `?v=${bannerVersion[id]}` : "";
  return {
    sm: `${P}/optimized/${id}-sm.webp${v}`,
    md: `${P}/optimized/${id}-md.webp${v}`,
    original: `${P}/${id}.png${v}`,
  };
};

export const combinedImage = (id: number) => ({
  sm: `${P}/optimized/landscape-${id}-sm.webp`,
  md: `${P}/optimized/landscape-${id}-md.webp`,
  // The source file name contains a space and parentheses
  original: encodeURI(`${P}/landscape (${id}).png`),
});

export const formatLpa = (lpa: number) => `₹${lpa} LPA`;

/** Figures derived only from the banners above — nothing estimated. */
export function placementSummary() {
  const companies = Array.from(new Set(individualPlacements.map((p) => p.company)));
  const students = new Set([
    ...individualPlacements.map((p) => p.name),
    ...combinedPlacements.flatMap((c) => c.students),
  ]);
  return {
    companies,
    studentCount: students.size,
    companyCount: companies.length,
    highestLpa: Math.max(...individualPlacements.map((p) => p.lpa)),
  };
}
