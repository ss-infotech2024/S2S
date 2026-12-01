import { Award, BriefcaseBusiness, Code2, MonitorPlay, Sparkles } from "lucide-react";
import SectionHeading from "./SectionHeading";
import { Reveal, Stagger, StaggerItem } from "./Reveal";

/** Each pillar is illustrated with a real photo from public/img (resized copies in img/optimized). */
const pillars = [
  {
    image: "/img/optimized/workshop-800.webp",
    alt: "Trainer running a resume building and interview techniques session for students",
    title: "Resume & interview workshops",
    text: "Resume building and interview technique sessions are part of the program, not an afterthought.",
  },
  {
    image: "/img/optimized/gd-800.webp",
    alt: "Students practising a group discussion in a classroom",
    title: "Group discussions & soft skills",
    text: "Regular GD and communication practice, so you can speak confidently in front of panels and teams.",
  },
  {
    image: "/img/optimized/jobfair-800.webp",
    alt: "Job fair organised with SS Infotech at a polytechnic college",
    title: "Job fairs & hiring drives",
    text: "Job fairs and placement drives that put learners in front of recruiters directly.",
  },
  {
    image: "/img/optimized/group-800.webp",
    alt: "College students holding certificates after completing a training program",
    title: "Campus programs & certification",
    text: "Training programs with colleges, ending with a certificate for every learner who completes them.",
  },
];

const includes = [
  { icon: Code2, label: "Live industry projects" },
  { icon: MonitorPlay, label: "Classroom & live online batches" },
  { icon: Award, label: "Certification on completion" },
  { icon: BriefcaseBusiness, label: "Placement support" },
];

export default function AboutSection() {
  return (
    <section id="about" aria-labelledby="about-heading" className="bg-white py-14 md:py-16">
      <div className="container max-w-6xl">
        <SectionHeading
          id="about-heading"
          align="left"
          eyebrow="Why SS Training Center"
          icon={Sparkles}
          title="Training built around"
          accent="getting hired"
          lead="Skill Training Center (SS Infotech) is a software training and IT solutions organisation with a presence in Nagpur and Pune. Every program pairs an industry-aligned curriculum with practical work, so you leave with skills employers can see."
        />

        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((p) => (
            <StaggerItem key={p.title}>
              <article className="group h-full overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/25 hover:shadow-lg hover:shadow-violet-900/10">
                <div className="aspect-[16/10] overflow-hidden bg-violet-50">
                  <img
                    src={p.image}
                    alt={p.alt}
                    width={800}
                    height={500}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                </div>
                <div className="p-4">
                  <h3 className="font-semibold text-foreground">{p.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{p.text}</p>
                </div>
              </article>
            </StaggerItem>
          ))}
        </Stagger>

        <Reveal className="mt-8">
          <ul className="grid grid-cols-2 gap-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5 lg:grid-cols-4">
            {includes.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm font-medium text-foreground/85">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-sm">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
