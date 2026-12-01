import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Award, ChevronDown, Expand } from "lucide-react";
import { certificatePhotos } from "@/data/certificates";
import SectionHeading from "./SectionHeading";
import Lightbox from "./Lightbox";
import { Reveal } from "./Reveal";

const items = certificatePhotos.map((p) => ({ src: p.md, alt: p.alt, original: p.original }));

/**
 * Certificate distribution photos in a masonry layout (CSS columns), so the
 * portrait and square photos keep their own aspect ratio — nothing is cropped.
 */
export default function CertificateGallery({ initial = 8 }: { initial?: number }) {
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const visible = showAll ? certificatePhotos : certificatePhotos.slice(0, initial);

  return (
    <section id="certificates" aria-labelledby="certificates-heading" className="relative overflow-hidden bg-gradient-to-b from-white via-violet-50/50 to-white py-14 md:py-16">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="bg-glow absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-violet-300/20 blur-3xl" />
      </div>

      <div className="container relative max-w-6xl">
        <SectionHeading
          id="certificates-heading"
          eyebrow="Certificate Distribution"
          icon={Award}
          title="Celebrating every"
          accent="milestone"
          lead="Finishing a program here ends with a certificate handed over in person. These are moments from our recent certificate distribution sessions with learners who completed their training."
        />

        <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4">
          <AnimatePresence initial={false}>
            {visible.map((p, i) => (
              <motion.figure
                key={p.n}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.5, delay: (i % 4) * 0.06, ease: [0.22, 1, 0.36, 1] }}
                className="mb-3 break-inside-avoid sm:mb-4"
              >
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  aria-label={`View photo ${i + 1} of ${certificatePhotos.length}`}
                  className="group relative block w-full overflow-hidden rounded-xl border border-violet-100 bg-violet-50 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-violet-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  style={{ aspectRatio: `${p.width} / ${p.height}` }}
                >
                  <img
                    src={p.sm}
                    srcSet={`${p.sm} 480w, ${p.md} 960w`}
                    sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw"
                    width={p.width}
                    height={p.height}
                    alt={p.alt}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                  <span className="absolute inset-0 flex items-end justify-end bg-gradient-to-t from-[#2b1450]/50 via-transparent to-transparent p-2 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#2b1450] shadow">
                      <Expand className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </span>
                </button>
              </motion.figure>
            ))}
          </AnimatePresence>
        </div>

        {certificatePhotos.length > initial && (
          <Reveal className="mt-6 flex justify-center">
            <button type="button" onClick={() => setShowAll((v) => !v)} className="btn-secondary" aria-expanded={showAll}>
              {showAll ? "Show fewer photos" : `Show all ${certificatePhotos.length} photos`}
              <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${showAll ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </Reveal>
        )}
      </div>

      <Lightbox
        items={showAll ? items : items.slice(0, initial)}
        index={open}
        onChange={setOpen}
        label="Certificate distribution photo"
      />
    </section>
  );
}
