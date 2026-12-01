/**
 * "What's happening at the centre" activities (home page, components/site/CentreLife.tsx).
 *
 * Titles and descriptions come from captions already used in GallerySection.jsx
 * and from what the photos themselves show. Photos are resized copies in
 * public/img/optimized/centre/ (originals live under public/img/).
 */

export interface CentreActivity {
  id: string;
  /** Short category label */
  kind: string;
  title: string;
  place: string;
  description: string;
  /** First photo is the hero of the stack; the next two sit behind it */
  photos: { src: string; alt: string; portrait?: boolean }[];
}

const p = (slug: string, i: number) => `/img/optimized/centre/${slug}-${i}.webp`;

export const centreActivities: CentreActivity[] = [
  {
    id: "industrial-visit",
    kind: "Industrial Visit",
    title: "Students at SS Infotech",
    place: "G H Raisoni Skill Tech University",
    description:
      "Students and faculty visited our centre for an industrial visit — interactive sessions, a technical presentation and plenty of questions from the floor.",
    photos: [
      { src: p("industrial-visit", 1), alt: "Group photo of students and faculty during the industrial visit at SS Infotech" },
      { src: p("industrial-visit", 2), alt: "Trainer in an interactive session with visiting students" },
      { src: p("industrial-visit", 3), alt: "Students raising hands to take part in the session", portrait: true },
    ],
  },
  {
    id: "genai-session",
    kind: "Technical Session",
    title: "GEN-AI live session",
    place: "College of Engineering and Technology",
    description: "A hands-on Generative AI session in the computer lab, with live demos explained on screen by our trainer.",
    photos: [
      { src: p("genai-session", 1), alt: "GEN-AI session with a live demo for students" },
      { src: p("genai-session", 2), alt: "Trainer explaining GEN-AI concepts on screen" },
      { src: p("genai-session", 3), alt: "Students attending the GEN-AI session in the computer lab", portrait: true },
    ],
  },
  {
    id: "placement-drive",
    kind: "Placement Drive",
    title: "Campus placement drive",
    place: "KKSU, Ramtek",
    description: "A campus placement drive with a guest address, career guidance for students and a felicitation on stage.",
    photos: [
      { src: p("placement-drive", 1), alt: "Guest speaker addressing students at the campus placement drive" },
      { src: p("placement-drive", 2), alt: "Felicitation of the guest during the campus placement drive" },
      { src: p("placement-drive", 3), alt: "Career guidance session for students during the placement drive" },
    ],
  },
  {
    id: "atos-mou",
    kind: "Industry MoU",
    title: "MoU meeting with ATOS",
    place: "SS Infotech, Nagpur",
    description: "The ATOS team visited SS Infotech for an MoU meeting — a welcome, felicitation and discussions with our team.",
    photos: [
      { src: p("atos-mou", 1), alt: "ATOS and SS Infotech team after the MoU meeting" },
      { src: p("atos-mou", 2), alt: "Welcome and felicitation during the MoU meeting" },
      { src: p("atos-mou", 3), alt: "Discussion during the MoU meeting" },
    ],
  },
  {
    id: "ycce-mou",
    kind: "Academic MoU",
    title: "MoU with YCCE",
    place: "Yeshwantrao Chavan College of Engineering",
    description: "Signing and exchanging an MoU between Yeshwantrao Chavan College of Engineering and SS Infotech.",
    photos: [
      { src: p("ycce-mou", 1), alt: "MoU exchange between YCCE and SS Infotech" },
      { src: p("ycce-mou", 2), alt: "MoU document handover at SS Infotech", portrait: true },
      { src: p("ycce-mou", 3), alt: "MoU signing", portrait: true },
    ],
  },
  {
    id: "independence-day",
    kind: "Celebration",
    title: "Independence Day at the centre",
    place: "SS Infotech, Nagpur",
    description: "Flag hoisting, a tricolour-decorated classroom and the whole team together with our students.",
    photos: [
      { src: p("independence-day", 1), alt: "Group photo with students and team on Independence Day" },
      { src: p("independence-day", 2), alt: "Students and staff together on Independence Day" },
      { src: p("independence-day", 3), alt: "Flag hoisting on Independence Day", portrait: true },
    ],
  },
];
