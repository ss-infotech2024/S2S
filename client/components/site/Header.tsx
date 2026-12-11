import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogIn, BookOpen, LayoutDashboard, ClipboardList, LogOut, ChevronDown, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";
import { API, AUTH_CHANGED_EVENT, logoutStudent } from "@/lib/studentApi";

type NavItem = { to: string; label: string; description?: string };

const trainingItems: NavItem[] = [
  { to: "/online-training", label: "Online Training", description: "Live, instructor-led batches" },
  { to: "/classroom-training", label: "Classroom Training", description: "In person at our Nagpur centre" },
  { to: "/corporate-training", label: "Corporate Training", description: "Upskilling for teams & colleges" },
  { to: "/overseas", label: "Overseas", description: "Study & career guidance abroad" },
];

const primaryItems: NavItem[] = [
  { to: "/", label: "Home" },
  { to: "/courses", label: "Courses" },
];

const secondaryItems: NavItem[] = [
  { to: "/placements", label: "Placements" },
  // { to: "/my-enrollments", label: "My Enrollments" },
  { to: "/blog", label: "Blog" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

const desktopLink = (isActive: boolean) =>
  cn(
    "relative isolate whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-200 hover:text-primary",
    isActive ? "bg-accent text-primary" : "text-foreground/75",
  );

/** Soft pill that glides between desktop nav items on hover. */
function HoverPill({ show }: { show: boolean }) {
  return show ? (
    <motion.span
      layoutId="nav-hover-pill"
      aria-hidden="true"
      className="absolute inset-0 -z-10 rounded-md bg-accent"
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
    />
  ) : null;
}

const mobileLink = (isActive: boolean) =>
  cn(
    "rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
    isActive ? "bg-accent text-primary" : "text-foreground/80",
  );

/** Desktop "Training" menu: opens on hover, click and keyboard focus. */
function TrainingMenu({ hovered, onHover }: { hovered: boolean; onHover: () => void }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const active = trainingItems.some((t) => pathname.startsWith(t.to));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={() => {
        setOpen(true);
        onHover();
      }}
      onMouseLeave={() => setOpen(false)}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className={cn(desktopLink(active), "inline-flex items-center gap-1")}
      >
        <HoverPill show={hovered} />
        Training
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18 }}
            className="absolute left-1/2 top-full z-[60] w-72 -translate-x-1/2 pt-2"
          >
            <div className="rounded-xl border border-border bg-white p-1.5 shadow-xl shadow-violet-900/10">
              {trainingItems.map((t) => (
                <NavLink
                  key={t.to}
                  to={t.to}
                  className={({ isActive }) =>
                    cn("block rounded-lg px-3 py-2 transition-colors hover:bg-violet-50", isActive && "bg-violet-50")
                  }
                >
                  <span className="block text-sm font-semibold text-foreground">{t.label}</span>
                  <span className="block text-xs text-muted-foreground">{t.description}</span>
                </NavLink>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type Student = {
  studentId?: string;
  name: string;
  email: string;
  course?: string;
};

export default function Header() {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 220, damping: 40, restDelta: 0.001 });
  const [profileOpen, setProfileOpen] = useState(false);
  const [student, setStudent] = useState<Student | null>(null);
  
  const [authLoading, setAuthLoading] = useState(true);
  const lastScrollY = useRef(0);
  const profileRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const loadStudent = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/student-auth/me`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        setStudent(null);
        return;
      }
      const result = await response.json();
      const profile = result.student ?? result;
      if (typeof profile?.name === "string" && typeof profile?.email === "string") {
        setStudent({
          studentId: profile.studentId,
          name: profile.name,
          email: profile.email,
          course: profile.course,
        });
      } else {
        setStudent(null);
      }
    } catch {
      setStudent(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudent();
  }, [loadStudent]);

  useEffect(() => {
    const refresh = () => void loadStudent();
    window.addEventListener(AUTH_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, refresh);
  }, [loadStudent]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    lastScrollY.current = window.scrollY;
    setScrolled(window.scrollY > 12);
    const handleScroll = () => {
      const currentY = window.scrollY;
      setScrolled(currentY > 12);
      const delta = currentY - lastScrollY.current;
      if (Math.abs(delta) < 6) return;
      if (currentY <= 80) setHidden(false);
      else if (delta > 0) {
        setHidden(true);
        setOpen(false);
        setProfileOpen(false);
      } else setHidden(false);
      lastScrollY.current = currentY;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleLogout = async () => {
    try {
      await logoutStudent();
    } catch {
      // Still clear the local display if the server cannot be reached.
    } finally {
      setStudent(null);
      setProfileOpen(false);
      setOpen(false);
      navigate("/", { replace: true });
    }
  };

  const studentName = student?.name?.trim() || "Student";
  const initials = studentName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  const profileAction = (mobile = false) => (
    <div className={cn("relative", mobile && "w-full")} ref={mobile ? undefined : profileRef}>
      <button
        type="button"
        onClick={() => setProfileOpen((value) => !value)}
        aria-expanded={profileOpen}
        className={cn(
          "flex items-center gap-2 rounded-lg border border-border bg-white py-1 pl-1 pr-2.5 text-left text-sm font-semibold text-slate-800 transition hover:border-primary/30 hover:bg-accent",
          mobile && "w-full",
        )}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block max-w-32 truncate text-[13px] leading-tight">{studentName}</span>
          <span className="block text-[11px] font-normal leading-tight text-slate-500">Student account</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", profileOpen && "rotate-180")} />
      </button>
      {profileOpen && (
        <div className={cn(
          "z-[60] mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl",
          mobile ? "w-full" : "absolute right-0 top-full w-60",
        )}>
          <div className="border-b border-slate-100 px-3 py-3">
            <p className="truncate text-sm font-semibold text-slate-900">{studentName}</p>
            <p className="truncate text-xs text-slate-500">{student?.email}</p>
          </div>
          <Link to="/student-dashboard" onClick={() => { setProfileOpen(false); setOpen(false); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-violet-50 hover:text-violet-800">
            <LayoutDashboard className="h-4 w-4" /> Student Dashboard
          </Link>
          <Link to="/student-dashboard#my-courses" onClick={() => { setProfileOpen(false); setOpen(false); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-violet-50 hover:text-violet-800">
            <BookOpen className="h-4 w-4" /> My Courses
          </Link>
          <Link to="/student-dashboard/profile" onClick={() => { setProfileOpen(false); setOpen(false); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-violet-50 hover:text-violet-800">
            <UserCog className="h-4 w-4" /> My Profile &amp; Cloudinary
          </Link>
          {/* <Link to="/my-enrollments" onClick={() => { setProfileOpen(false); setOpen(false); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-violet-50 hover:text-violet-800">
            <ClipboardList className="h-4 w-4" /> My Enrollments
          </Link> */}
          <button type="button" onClick={() => void handleLogout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50">
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
      )}
    </div>
  );

  const authAction = (mobile = false) => {
    if (authLoading) return <div className={cn("h-9 animate-pulse rounded-lg bg-slate-100", mobile ? "w-full" : "w-36")} />;
    if (student) return profileAction(mobile);
    return (
      <Button asChild size="sm" className={cn("bg-primary text-primary-foreground hover:bg-primary/90", mobile && "w-full")}>
        <Link to="/login" onClick={() => setOpen(false)}>
          <LogIn className="h-4 w-4" />
          Login / Register
        </Link>
      </Button>
    );
  };

  return (
    <header className={cn(
      "sticky top-0 z-50 w-full border-b backdrop-blur transition-[transform,background-color,box-shadow,border-color] duration-300 ease-in-out will-change-transform",
      scrolled
        ? "border-border bg-white/90 shadow-[0_8px_30px_-12px_rgba(43,20,80,0.25)] supports-[backdrop-filter]:bg-white/80"
        : "border-transparent bg-white/95 supports-[backdrop-filter]:bg-white/70",
      hidden ? "-translate-y-full" : "translate-y-0",
    )}>
      <motion.div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gradient-to-r from-violet-600 via-fuchsia-500 to-violet-600"
        style={{ scaleX: progress }}
      />
      <div className="container flex h-16 items-center justify-between gap-4">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Skill Training Center home">
          <img src="/newlogo.png" alt="Skill Training Center Logo" className="h-16 w-[136px] object-cover" />
        </Link>
        <nav className="hidden items-center gap-0.5 min-[1080px]:flex">
          <div className="flex items-center gap-0.5" onMouseLeave={() => setHoveredNav(null)}>
            {primaryItems.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === "/"} onMouseEnter={() => setHoveredNav(item.to)} className={({ isActive }) => desktopLink(isActive)}>
                <HoverPill show={hoveredNav === item.to} />
                {item.label}
              </NavLink>
            ))}
            <TrainingMenu hovered={hoveredNav === "training"} onHover={() => setHoveredNav("training")} />
            {secondaryItems.map((item) => (
              <NavLink key={item.to} to={item.to} onMouseEnter={() => setHoveredNav(item.to)} className={({ isActive }) => desktopLink(isActive)}>
                <HoverPill show={hoveredNav === item.to} />
                {item.label}
              </NavLink>
            ))}
          </div>
          <div className="ml-3">{authAction()}</div>
        </nav>
        <button type="button" className="inline-flex items-center justify-center rounded-md p-2 text-foreground min-[1080px]:hidden" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M3 6h18" className={cn("origin-center transition-transform duration-300", open && "translate-y-[6px] rotate-45")} />
            <path d="M3 12h18" className={cn("transition-opacity duration-200", open && "opacity-0")} />
            <path d="M3 18h18" className={cn("origin-center transition-transform duration-300", open && "-translate-y-[6px] -rotate-45")} />
          </svg>
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-border/50 bg-white min-[1080px]:hidden"
          >
            <nav className="container grid max-h-[calc(100dvh-4rem)] gap-1 overflow-y-auto py-3">
              {primaryItems.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => mobileLink(isActive)} onClick={() => setOpen(false)}>
                  {item.label}
                </NavLink>
              ))}
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Training</p>
              {trainingItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => cn(mobileLink(isActive), "ml-2")} onClick={() => setOpen(false)}>
                  {item.label}
                </NavLink>
              ))}
              <div className="my-1 border-t border-border/60" />
              {secondaryItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => mobileLink(isActive)} onClick={() => setOpen(false)}>
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-2 border-t border-border pt-3">{authAction(true)}</div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
