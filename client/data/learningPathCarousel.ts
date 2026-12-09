/**
 * The 13 learning paths shown in the auto-sliding carousel of the
 * "Industry-ready learning paths" section (components/site/LearningPathCarousel.tsx).
 *
 * Logos: images in /public/home are reused where they exist (AI & ML, Unqork); official
 * technology logos live in /public/home/logos (Devicon, MIT licence); paths that are a
 * discipline rather than a product use a clean line icon instead.
 */
import type { LucideIcon } from "lucide-react";
import { BarChart3, Cloud, Layers, ShieldCheck, Target, UsersRound } from "lucide-react";

export type PathVisual =
  | {
      kind: "image"; src: string; alt: string;
      /** dark artwork that should fill the tile */ fill?: boolean;
      /** enlarge artwork that has lots of empty space around it */ zoom?: number;
    }
  | { kind: "stack"; logos: { src: string; alt: string }[] }
  | { kind: "icon"; icon: LucideIcon };

export interface CarouselPath {
  id: string;
  name: string;
  subtitle: string;
  visual: PathVisual;
  /** Tailwind classes for the logo tile tint */
  tint: string;
  /** Where the card leads: a course page if one exists, otherwise the enquiry page */
  href: string;
}

const logo = (file: string, alt: string): PathVisual => ({ kind: "image", src: `/home/logos/${file}`, alt });

export const carouselPaths: CarouselPath[] = [
  {
    id: "full-stack", name: "Full Stack Development", subtitle: "Front end, back end and databases — end to end",
    visual: { kind: "icon", icon: Layers }, tint: "bg-violet-50 text-violet-600 ring-violet-100", href: "/courses",
  },
  {
    id: "data-analytics", name: "Data Analytics", subtitle: "Python analysis, visualisation and predictive analytics",
    visual: { kind: "icon", icon: BarChart3 }, tint: "bg-sky-50 text-sky-600 ring-sky-100", href: "/courses/data-analytics",
  },
  {
    id: "cyber-security", name: "Cyber Security", subtitle: "Network security, threat detection and ethical hacking",
    visual: { kind: "icon", icon: ShieldCheck }, tint: "bg-emerald-50 text-emerald-600 ring-emerald-100", href: "/courses/cyber-security",
  },
  {
    id: "ui-ux", name: "UI/UX Design", subtitle: "User research, wireframing, prototyping and visual design",
    visual: logo("figma-original.svg", "Figma logo"), tint: "bg-rose-50 ring-rose-100", href: "/courses/ui-ux-design",
  },
  {
    id: "hr-operations", name: "HR Operations", subtitle: "People processes, onboarding, payroll and HR tools",
    visual: { kind: "icon", icon: UsersRound }, tint: "bg-amber-50 text-amber-600 ring-amber-100", href: "/contact",
  },
  {
    id: "product-management", name: "Product Management", subtitle: "Discovery, roadmaps and shipping with teams",
    visual: { kind: "icon", icon: Target }, tint: "bg-fuchsia-50 text-fuchsia-600 ring-fuchsia-100", href: "/contact",
  },
  {
    id: "mern", name: "MERN Stack Developer", subtitle: "MongoDB, Express, React and Node.js",
    visual: {
      kind: "stack",
      logos: [
        { src: "/home/logos/mongodb-original.svg", alt: "MongoDB logo" },
        { src: "/home/logos/react-original.svg", alt: "React logo" },
        { src: "/home/logos/nodejs-original.svg", alt: "Node.js logo" },
      ],
    },
    tint: "bg-emerald-50 ring-emerald-100", href: "/courses/fullstack-mern",
  },
  {
    id: "java", name: "Java Developer", subtitle: "Core Java, Spring Boot and microservices",
    visual: logo("java-original.svg", "Java logo"), tint: "bg-orange-50 ring-orange-100", href: "/courses/fullstack-java",
  },
  {
    id: "python", name: "Python Developer", subtitle: "Python, data structures and algorithms",
    visual: logo("python-original.svg", "Python logo"), tint: "bg-blue-50 ring-blue-100", href: "/courses/python-dsa",
  },
  {
    id: "ai-ml", name: "AI & ML", subtitle: "Machine learning foundations and practical AI",
    visual: { kind: "image", src: "/home/ai.png", alt: "AI and machine learning illustration", fill: true, zoom: 1.35 },
    tint: "bg-neutral-950 ring-neutral-800", href: "/courses/ai-machine-learning",
  },
  {
    id: "cloud", name: "Cloud Computing", subtitle: "Cloud basics, virtual machines and storage",
    visual: { kind: "icon", icon: Cloud }, tint: "bg-cyan-50 text-cyan-600 ring-cyan-100", href: "/courses/microsoft-azure",
  },
  {
    id: "aws", name: "AWS", subtitle: "EC2, S3, IAM and cloud architecture on AWS",
    visual: logo("amazonwebservices-original-wordmark.svg", "AWS logo"), tint: "bg-amber-50 ring-amber-100", href: "/contact",
  },
  {
    id: "unqork", name: "Unqork", subtitle: "No-code enterprise application development",
    visual: { kind: "image", src: "/home/unqork.png", alt: "Unqork logo", zoom: 1.6 }, tint: "bg-slate-50 ring-slate-200", href: "/contact",
  },
];
