import { useState, useEffect } from "react";
import Layout from "@/components/site/Layout";
import Hero from "@/components/site/Hero";
import ContactForm from "@/components/site/ContactForm";
import TopCourses from "@/components/site/TopCourses";
import AboutSection from "@/components/site/AboutSection";
import PlacementsSection, { BatchPlacementHighlights } from "@/components/site/PlacementsSection";
import CertificateGallery from "@/components/site/CertificateGallery";
import { Reveal } from "@/components/site/Reveal";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ChatBubbleLeftRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { StarIcon } from "@heroicons/react/24/solid";
import CentreLife from "@/components/site/CentreLife";
import InternshipPoster from "@/components/site/InternshipPoster";

// Student reviews; photos live in public/img/reviews/
const testimonials = [
  {
    quote: "The instructors are top-notch and the curriculum is very practical. I landed a job just two months after completing the course!",
    author: "Saniya Gajbe",
    photo: "/img/reviews/saniya-gajbe.jpg",
    course: "Python + DSA",
  },
  {
    quote: "Skill Training Center's course gave me the skills and confidence I needed to switch my career. The projects were invaluable for my portfolio.",
    author: "Shruti Hinge",
    photo: "/img/reviews/shruti-hinge.jpg",
    course: "Full Stack Development",
  },
  {
    quote: "Hands-on learning and personalized attention made all the difference. Highly recommend this course to anyone serious about data analysis.",
    author: "Aastha Dadure",
    photo: "/img/reviews/aastha-dadure.jpg",
    course: "Data Analytics",
  },
  {
    quote: "The projects were hands-on and very practical. I gained confidence in real-world data analysis and visualization techniques.",
    author: "Riya Karunde",
    photo: "/img/reviews/riya-karunde.jpg",
    course: "Data Science",
  },
  {
    quote: "The mentorship and guidance from Skill Training Center helped me grow faster than I expected. The career support was exceptional.",
    author: "Tejaswini Bhoyar",
    photo: "/img/reviews/tejaswini-bhoyar.jpg",
    course: "Machine Learning",
  },
  {
    quote: "The projects and real-life case studies really boosted my confidence. The interview preparation sessions were incredibly helpful.",
    author: "Harshada Wadhankar",
    photo: "/img/reviews/harshada-wadhankar.jpg",
    course: "Data Analytics",
  },
];

const initialsOf = (name: string) => name.split(" ").map((n) => n[0]).join("");

export default function Index() {
  const [activeTestimonial, setActiveTestimonial] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const reduceMotion = useReducedMotion();

  // Auto-rotate testimonials (off when the user prefers reduced motion)
  useEffect(() => {
    if (isPaused || reduceMotion) return;
    const interval = setInterval(() => {
      setActiveTestimonial((prev) => (prev + 1) % testimonials.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [isPaused, reduceMotion]);

  const nextTestimonial = () => setActiveTestimonial((prev) => (prev + 1) % testimonials.length);
  const prevTestimonial = () =>
    setActiveTestimonial((prev) => (prev - 1 + testimonials.length) % testimonials.length);

  const current = testimonials[activeTestimonial];

  return (
    <Layout>
      <div className="bg-white">
        <Hero />

        <BatchPlacementHighlights />

        <TopCourses showViewAllButton={true} limit={3} />

        <Reveal>
          <InternshipPoster />
        </Reveal>

        <CentreLife />

        <AboutSection />

        <PlacementsSection variant="home" />

        <CertificateGallery />

        {/* Testimonials */}
        <section id="testimonials" className="section bg-gradient-to-b from-white to-violet-50/60">
          <div className="container">
            <Reveal className="mx-auto mb-8 max-w-3xl text-center">
              <span className="eyebrow mb-4">
                <ChatBubbleLeftRightIcon className="h-4 w-4" />
                Student Voices
              </span>
              <h2 className="section-title">What Our Learners Say</h2>
              <p className="section-lead mx-auto max-w-2xl">
                Honest feedback from students who trained with us — on the mentors, the projects and the
                interview preparation that got them job-ready.
              </p>
            </Reveal>

            <Reveal
              delay={0.1}
              className="relative mx-auto max-w-4xl"
            >
              <div
                onMouseEnter={() => setIsPaused(true)}
                onMouseLeave={() => setIsPaused(false)}
                className="relative overflow-hidden rounded-2xl border border-border bg-white shadow-sm"
              >
                <div className="grid md:grid-cols-[1fr_220px]">
                  <div className="min-h-[260px] p-6 md:p-8">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeTestimonial}
                        initial={{ opacity: 0, x: 24 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -24 }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className="flex h-full flex-col justify-center"
                      >
                        <div className="mb-4 flex gap-0.5" role="img" aria-label="5 out of 5 stars">
                          {Array.from({ length: 5 }, (_, i) => (
                            <StarIcon key={i} className="h-4 w-4 text-amber-400" aria-hidden="true" />
                          ))}
                        </div>
                        <blockquote className="mb-6 text-base leading-relaxed text-foreground/80 md:text-lg">
                          “{current.quote}”
                        </blockquote>
                        <div className="flex items-center gap-3">
                          <Avatar photo={current.photo} name={current.author} className="h-11 w-11 md:hidden" />
                          <div>
                            <div className="font-semibold text-foreground">{current.author}</div>
                            <div className="text-sm text-primary">{current.course}</div>
                          </div>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  <div className="hidden items-center justify-center border-l border-border bg-gradient-to-br from-primary/5 to-fuchsia-500/5 p-6 md:flex">
                    <motion.div
                      key={activeTestimonial}
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.4 }}
                    >
                      <Avatar photo={current.photo} name={current.author} className="h-32 w-32 rounded-2xl shadow-md" />
                    </motion.div>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <div className="flex gap-1">
                  {testimonials.map((t, index) => (
                    <button
                      key={t.author}
                      onClick={() => setActiveTestimonial(index)}
                      aria-label={`Show review by ${t.author}`}
                      aria-current={activeTestimonial === index}
                      className="flex h-6 items-center px-0.5"
                    >
                      <span
                        className={`block h-2 rounded-full transition-all duration-300 ${
                          activeTestimonial === index ? "w-6 bg-primary" : "w-2 bg-slate-300 hover:bg-primary/50"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={prevTestimonial}
                    aria-label="Previous review"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-white shadow-sm transition hover:-translate-x-0.5 hover:border-primary/40 hover:text-primary"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <button
                    onClick={nextTestimonial}
                    aria-label="Next review"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-white shadow-sm transition hover:translate-x-0.5 hover:border-primary/40 hover:text-primary"
                  >
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <ContactForm />
      </div>
    </Layout>
  );
}

function Avatar({ photo, name, className }: { photo: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary to-fuchsia-600 font-semibold text-white ${className ?? ""}`}
    >
      {failed ? (
        initialsOf(name)
      ) : (
        <img
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </span>
  );
}
