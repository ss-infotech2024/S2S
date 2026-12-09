// Detailed task explanation with an inline English / Hinglish switch.
import { useState } from "react";
import { AlertTriangle, BookOpen, Camera, Github, Languages, Lightbulb, ListChecks, Target, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CourseTask, GuideSections } from "@/lib/studentApi";

const HEADINGS = {
  en: {
    what: "What is the task?", why: "Why are you doing it?", concepts: "Concepts you need", steps: "Steps to follow",
    output: "What the final output should look like", screenshots: "Screenshots to capture", github: "What to upload to GitHub",
    mistakes: "Common mistakes to avoid", submission: "Submission requirements",
  },
  hi: {
    what: "Task mein karna kya hai?", why: "Ye task kyun kar rahe ho?", concepts: "Kaunse concepts use honge", steps: "Kaise start karna hai — steps",
    output: "Final output kaisa dikhna chahiye", screenshots: "Kaunse screenshots lene hain", github: "GitHub par kya upload karna hai",
    mistakes: "In galtiyon se bacho", submission: "Submission mein kya dena hai",
  },
};

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={cn("mt-1.5 space-y-1 pl-5 text-sm text-slate-700", ordered ? "list-decimal" : "list-disc")}>
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </Tag>
  );
}

function Section({ icon: Icon, title, children, tone }: { icon: typeof BookOpen; title: string; children: React.ReactNode; tone?: string }) {
  return (
    <section className={cn("rounded-xl border border-slate-200 p-4", tone)}>
      <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><Icon className="h-4 w-4 text-violet-600" /> {title}</h4>
      {children}
    </section>
  );
}

function Body({ g, lang }: { g: GuideSections; lang: "en" | "hi" }) {
  const h = HEADINGS[lang];
  return (
    <div className="space-y-3">
      <Section icon={BookOpen} title={h.what}><p className="mt-1.5 text-sm leading-relaxed text-slate-700">{g.what}</p></Section>
      {g.why && <Section icon={Lightbulb} title={h.why}><p className="mt-1.5 text-sm leading-relaxed text-slate-700">{g.why}</p></Section>}
      {g.concepts.length > 0 && <Section icon={Lightbulb} title={h.concepts}><List items={g.concepts} /></Section>}
      {g.steps.length > 0 && <Section icon={ListChecks} title={h.steps}><List items={g.steps} ordered /></Section>}
      {g.output && (
        <Section icon={Target} title={h.output} tone="bg-violet-50/60 border-violet-100">
          <p className="mt-1.5 text-sm text-slate-700">{g.output}</p>
        </Section>
      )}
      {g.screenshots.length > 0 && <Section icon={Camera} title={h.screenshots}><List items={g.screenshots} /></Section>}
      {g.github && <Section icon={Github} title={h.github}><p className="mt-1.5 text-sm text-slate-700">{g.github}</p></Section>}
      {g.mistakes.length > 0 && (
        <Section icon={AlertTriangle} title={h.mistakes} tone="bg-amber-50/60 border-amber-100"><List items={g.mistakes} /></Section>
      )}
      {g.submission.length > 0 && <Section icon={Upload} title={h.submission}><List items={g.submission} /></Section>}
    </div>
  );
}

export default function TaskGuide({ task }: { task: CourseTask }) {
  const [lang, setLang] = useState<"en" | "hi">("en");
  if (!task.guide) return null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Task explanation</h3>
        <div className="inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Explanation language">
          <button
            type="button" role="tab" aria-selected={lang === "en"} onClick={() => setLang("en")}
            className={cn("rounded-md px-3 py-1 text-xs font-semibold transition", lang === "en" ? "bg-white text-primary shadow-sm" : "text-slate-600")}
          >
            English
          </button>
          <button
            type="button" role="tab" aria-selected={lang === "hi"} onClick={() => setLang("hi")}
            className={cn("inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition", lang === "hi" ? "bg-white text-primary shadow-sm" : "text-slate-600")}
          >
            <Languages className="h-3.5 w-3.5" /> Explain in Hinglish
          </button>
        </div>
      </div>
      {lang === "hi" && task.guide.hi_fallback && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Is task ka poora Hinglish explanation abhi add nahi hua hai — neeche simple summary aur English steps diye gaye hain.
        </p>
      )}
      <Body g={lang === "en" ? task.guide.en : task.guide.hi} lang={lang} />
    </div>
  );
}
