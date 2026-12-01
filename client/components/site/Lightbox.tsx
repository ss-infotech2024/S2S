import { useEffect } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";

export interface LightboxItem {
  src: string;
  alt: string;
  /** Link to the untouched original file */
  original?: string;
  caption?: string;
}

/** Full-screen image viewer with keyboard (← →) navigation. `index === null` closes it. */
export default function Lightbox({
  items,
  index,
  onChange,
  label,
}: {
  items: LightboxItem[];
  index: number | null;
  onChange: (i: number | null) => void;
  label: string;
}) {
  const total = items.length;
  const item = index === null ? null : items[index];

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onChange((index + 1) % total);
      if (e.key === "ArrowLeft") onChange((index - 1 + total) % total);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onChange, total]);

  const nav = "flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20";

  return (
    <DialogPrimitive.Root open={item !== null} onOpenChange={(open) => !open && onChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-[#12081f]/90 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 p-4 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          {item && index !== null && (
            <>
              <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                {item.alt}. Use the arrow keys to browse.
              </DialogPrimitive.Description>
              <img
                key={item.src}
                src={item.src}
                alt={item.alt}
                className="max-h-[calc(100dvh-8rem)] w-auto max-w-full rounded-xl object-contain shadow-2xl"
              />
              {item.caption && <p className="max-w-xl text-center text-sm text-white/80">{item.caption}</p>}
              <div className="flex items-center gap-2 text-white">
                <button type="button" onClick={() => onChange((index - 1 + total) % total)} aria-label="Previous image" className={nav}>
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <span className="min-w-16 text-center text-sm tabular-nums text-white/80">
                  {index + 1} / {total}
                </span>
                <button type="button" onClick={() => onChange((index + 1) % total)} aria-label="Next image" className={nav}>
                  <ChevronRight className="h-5 w-5" />
                </button>
                {item.original && (
                  <a
                    href={item.original}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-2 inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm transition hover:bg-white/20"
                  >
                    Full size <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
              <DialogPrimitive.Close
                aria-label="Close"
                className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </DialogPrimitive.Close>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
