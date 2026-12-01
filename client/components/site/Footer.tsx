import { Link } from "react-router-dom";
import { ArrowRight, Globe, MapPin, Phone } from "lucide-react";
import { courses } from "@/data/courses";

const linkClass = "text-slate-400 transition-colors duration-200 hover:text-white";

const company = [
  { to: "/about", label: "About Us" },
  { to: "/placements", label: "Placements" },
  { to: "/blog", label: "Blog" },
  { to: "/verify-certificate", label: "Verify Certificate" },
  { to: "/contact", label: "Contact" },
];

const training = [
  { to: "/online-training", label: "Online Training" },
  { to: "/classroom-training", label: "Classroom Training" },
  { to: "/corporate-training", label: "Corporate Training" },
  { to: "/overseas", label: "Overseas" },
];

export default function Footer() {
  return (
    <footer className="bg-[#130d24] text-sm">
      {/* CTA strip */}
      <div className="border-b border-white/5">
        <div className="container flex flex-col items-center justify-between gap-4 py-8 text-center md:flex-row md:text-left">
          <div>
            <p className="text-lg font-semibold text-white">Not sure which program fits you?</p>
            <p className="text-slate-400">Talk to a counsellor — we'll help you pick the right course and batch.</p>
          </div>
          <Link
            to="/contact"
            className="group inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-[#2b1450] transition hover:-translate-y-0.5 hover:bg-fuchsia-50 active:scale-[0.98]"
          >
            Get free counselling
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="container grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr_1.3fr]">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            {/* The logo file has wide padding and a wordmark; crop to the round "S" mark */}
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white">
              <img src="/newlogo.png" alt="" className="absolute left-[-38px] top-[-30px] h-[120px] w-[120px] max-w-none" aria-hidden="true" />
            </span>
            <span className="text-base font-bold tracking-tight text-white">Skill Training Center</span>
          </div>
          <p className="max-w-xs leading-relaxed text-slate-400">
            Practical IT training with live projects, certification and placement support — in Nagpur and online.
          </p>
        </div>

        <nav aria-label="Company">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">Company</h4>
          <ul className="space-y-2">
            {company.map((l) => (
              <li key={l.to}><Link to={l.to} className={linkClass}>{l.label}</Link></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Training">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">Training</h4>
          <ul className="space-y-2">
            {training.map((l) => (
              <li key={l.to}><Link to={l.to} className={linkClass}>{l.label}</Link></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Programs">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">Programs</h4>
          <ul className="space-y-2">
            {courses.slice(0, 6).map((c) => (
              <li key={c.id}><Link to={`/courses/${c.id}`} className={linkClass}>{c.title}</Link></li>
            ))}
            <li><Link to="/courses" className="font-medium text-fuchsia-300 transition-colors hover:text-white">All programs →</Link></li>
          </ul>
        </nav>

        <div>
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">Visit Us</h4>
          <ul className="space-y-3 text-slate-400">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-300" aria-hidden="true" />
              <span className="leading-relaxed">
                Plot No.26, Khandwekar Bunglow, 2nd Floor, Near Lendra Park, Ramdaspeth, Nagpur-440010
              </span>
            </li>
            <li className="flex gap-2.5">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-300" aria-hidden="true" />
              <span>
                <a href="tel:+919399345989" className={linkClass}>9399345989</a>,{" "}
                <a href="tel:+918446691425" className={linkClass}>8446691425</a>
              </span>
            </li>
            <li className="flex gap-2.5">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-300" aria-hidden="true" />
              <a href="https://ssinfotech.co.in" target="_blank" rel="noreferrer" className={linkClass}>ssinfotech.co.in</a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/5 py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} Skill Training Center. All rights reserved.
      </div>
    </footer>
  );
}
