import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Reveal } from "./Reveal";

/** Eyebrow + title + lead used by every home/landing section, so rhythm stays consistent. */
export default function SectionHeading({
  eyebrow,
  icon: Icon,
  title,
  accent,
  lead,
  align = "center",
  id,
  className,
  children,
}: {
  eyebrow: string;
  icon?: ComponentType<{ className?: string }>;
  title: string;
  /** Trailing words rendered in the brand gradient */
  accent?: string;
  lead?: ReactNode;
  align?: "center" | "left";
  id?: string;
  className?: string;
  /** Extra content beside the heading (e.g. a filter or a link) */
  children?: ReactNode;
}) {
  return (
    <Reveal
      className={cn(
        "mb-8 md:mb-10",
        align === "center" ? "mx-auto max-w-2xl text-center" : "flex flex-col gap-4 md:flex-row md:items-end md:justify-between",
        className,
      )}
    >
      <div className={align === "left" ? "max-w-2xl" : undefined}>
        <span className="eyebrow">
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
          {eyebrow}
        </span>
        <h2 id={id} className="section-title mt-3">
          {title}
          {accent && (
            <>
              {" "}
              <span className="text-gradient-brand">{accent}</span>
            </>
          )}
        </h2>
        {lead && <p className="section-lead">{lead}</p>}
      </div>
      {children}
    </Reveal>
  );
}
