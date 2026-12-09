// Building blocks for the 26-week (6-month) MERN curriculum.
export const B = "Beginner", I = "Intermediate", A = "Advanced";

// Submission requirements (screenshots are added per task type when the tasks are built).
export const PRACTICE = { github: "required", live_url: "optional", linkedin: "optional" };
export const PAGE = { github: "required", live_url: "required", linkedin: "optional" };
export const PROJECT = { github: "required", live_url: "required", linkedin: "required" };

/**
 * A new daily task.
 * en = [why, concepts[], screenshots[], mistakes[]]
 * hi = [what, why, steps[], output, screenshots[], mistakes[]]
 */
export const N = (day, title, topic, difficulty, description, instructions, expected_output, en, hi, requirements = PRACTICE) =>
  ({ kind: "new", day, title, topic, difficulty, description, instructions, expected_output, en, hi, requirements });

/** A daily task carried over from the original 8-week plan (same task, same submissions), now on working day `day`. */
export const R = (day, legacyDay) => ({ kind: "legacy", day, legacyDay });

/** A new weekly assignment (same en / hi shapes as N). */
export const WK = (week, title, topic, difficulty, requirements, description, instructions, expected_output, en, hi) =>
  ({ kind: "new", week, title, topic, difficulty, requirements, description, instructions, expected_output, en, hi });

/** A weekly assignment carried over from the original plan, with its new English/Hinglish explanation. */
export const RWK = (week, legacyWeek, en, hi) => ({ kind: "legacy", week, legacyWeek, en, hi });

const pad = (n, w) => String(n).padStart(w, "0");
export const folderOf = (week, day) => day ? `week-${pad(week, 2)}/day-${pad(day, 3)}` : `week-${pad(week, 2)}/assignment`;

/** Turns the compact en / hi arrays into a stored guide. */
export function guideOf(en, hi, folder) {
  const [why, concepts, screenshots, mistakes] = en;
  const [what, hwhy, steps, output, hshots, hmistakes] = hi;
  const project = folder.endsWith("/assignment");
  return {
    en: {
      why, concepts, screenshots, mistakes,
      github: project
        ? `Push the project to its own public GitHub repository (or the ${folder} folder of fullstack-journey) with a README, and submit that link.`
        : `Push your work to the ${folder} folder of your fullstack-journey repository and submit the link to that folder.`,
    },
    hi: {
      what, why: hwhy, steps, output, screenshots: hshots, mistakes: hmistakes,
      github: project
        ? `Project ko apni alag public GitHub repository mein (ya fullstack-journey ke ${folder} folder mein) README ke saath push karo aur wahi link submit karo.`
        : `Apna kaam fullstack-journey repository ke ${folder} folder mein push karo aur us folder ka link submit karo.`,
    },
  };
}
