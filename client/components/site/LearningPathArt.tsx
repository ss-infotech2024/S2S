import type { LearningPathId } from "@/data/learningPaths";

/**
 * Decorative, technology-themed illustration for each learning path banner.
 * White line art drawn on top of the path's gradient. Motion comes from the
 * `.lp-flow` / `.lp-pulse` / `.lp-rise` classes in global.css (off for reduced motion).
 */
export default function LearningPathArt({ id, className }: { id: LearningPathId; className?: string }) {
  return (
    <svg viewBox="0 0 320 120" className={className} fill="none" aria-hidden="true" focusable="false">
      {id === "servicenow" && <TicketFlow />}
      {id === "n8n" && <NodeGraph />}
      {id === "databricks" && <Lakehouse />}
    </svg>
  );
}

/** Incident moving through New → In progress → Resolved. */
function TicketFlow() {
  const steps = [
    { x: 24, label: "New" },
    { x: 124, label: "In progress" },
    { x: 224, label: "Resolved" },
  ];
  return (
    <g stroke="white" strokeLinecap="round">
      <path d="M96 60 H124 M196 60 H224" strokeWidth="2" strokeDasharray="4 5" className="lp-flow" opacity="0.9" />
      {steps.map((s, i) => (
        <g key={s.label}>
          <rect x={s.x} y="38" width="72" height="44" rx="10" fill="white" fillOpacity={i === 2 ? 0.28 : 0.14} strokeWidth="1.5" strokeOpacity="0.7" />
          <line x1={s.x + 12} y1="54" x2={s.x + 44} y2="54" strokeWidth="2.5" strokeOpacity="0.9" />
          <line x1={s.x + 12} y1="66" x2={s.x + 58} y2="66" strokeWidth="2" strokeOpacity="0.5" />
          <text x={s.x + 36} y="100" textAnchor="middle" fill="white" stroke="none" fontSize="10" fontWeight="600" fontFamily="Inter, sans-serif" opacity="0.9">
            {s.label}
          </text>
        </g>
      ))}
      <circle cx="288" cy="40" r="10" fill="white" stroke="none" className="lp-pulse" />
      <path d="M283.5 40 l3 3 l5.5 -6" stroke="#059669" strokeWidth="2.2" strokeLinejoin="round" />
    </g>
  );
}

/** Trigger → API → branch → actions, like an automation canvas. */
function NodeGraph() {
  return (
    <g stroke="white" strokeLinecap="round">
      <path
        d="M58 60 C 82 60, 86 60, 112 60 M164 60 C 190 60, 190 34, 216 34 M164 60 C 190 60, 190 86, 216 86 M262 34 C 276 34, 278 60, 292 60 M262 86 C 276 86, 278 60, 292 60"
        strokeWidth="2"
        strokeDasharray="4 5"
        className="lp-flow"
        opacity="0.9"
      />
      {/* trigger */}
      <circle cx="40" cy="60" r="18" fill="white" fillOpacity="0.18" strokeWidth="1.5" strokeOpacity="0.8" />
      <path d="M42 50 l-8 12 h7 l-2 9 l9 -13 h-7 z" fill="white" stroke="none" />
      {/* nodes */}
      {[
        { x: 112, y: 42, w: 52 },
        { x: 216, y: 18, w: 46 },
        { x: 216, y: 70, w: 46 },
      ].map((n) => (
        <g key={`${n.x}-${n.y}`}>
          <rect x={n.x} y={n.y} width={n.w} height="34" rx="9" fill="white" fillOpacity="0.16" strokeWidth="1.5" strokeOpacity="0.75" />
          <line x1={n.x + 10} y1={n.y + 13} x2={n.x + n.w - 14} y2={n.y + 13} strokeWidth="2.5" strokeOpacity="0.9" />
          <line x1={n.x + 10} y1={n.y + 22} x2={n.x + n.w - 22} y2={n.y + 22} strokeWidth="2" strokeOpacity="0.5" />
        </g>
      ))}
      <text x="138" y="98" textAnchor="middle" fill="white" stroke="none" fontSize="10" fontWeight="600" fontFamily="Inter, sans-serif" opacity="0.9">
        {"{ JSON }"}
      </text>
      <circle cx="300" cy="60" r="9" fill="white" stroke="none" className="lp-pulse" />
    </g>
  );
}

/** Bronze → silver → gold layers with data rising through them. */
function Lakehouse() {
  const layers = [
    { y: 82, label: "Bronze", o: 0.14 },
    { y: 56, label: "Silver", o: 0.22 },
    { y: 30, label: "Gold", o: 0.34 },
  ];
  return (
    <g stroke="white" strokeLinecap="round">
      {layers.map((l) => (
        <g key={l.label}>
          <path d={`M88 ${l.y} L120 ${l.y - 16} H262 L230 ${l.y} Z`} fill="white" fillOpacity={l.o} strokeWidth="1.5" strokeOpacity="0.75" />
          <text x="272" y={l.y - 4} fill="white" stroke="none" fontSize="10" fontWeight="600" fontFamily="Inter, sans-serif" opacity="0.9">
            {l.label}
          </text>
        </g>
      ))}
      {[118, 160, 202].map((x, i) => (
        <circle key={x} cx={x} cy="104" r="3.5" fill="white" stroke="none" className="lp-rise" style={{ animationDelay: `${i * 0.7}s` }} />
      ))}
      {/* source files */}
      {[20, 46].map((x) => (
        <g key={x}>
          <path d={`M${x} 44 h16 l6 6 v26 h-22 z`} fill="white" fillOpacity="0.16" strokeWidth="1.5" strokeOpacity="0.75" />
          <line x1={x + 5} y1="60" x2={x + 17} y2="60" strokeWidth="1.8" strokeOpacity="0.7" />
          <line x1={x + 5} y1="67" x2={x + 14} y2="67" strokeWidth="1.8" strokeOpacity="0.5" />
        </g>
      ))}
      <path d="M72 60 H90" strokeWidth="2" strokeDasharray="4 5" className="lp-flow" opacity="0.9" />
    </g>
  );
}
