import type { IconName } from "@/components/ui/icon";

/**
 * How a course looks wherever it shows up: an icon from its department and a
 * colour from its code. Same mapping and colours as main's course cards, without
 * the glass.
 */

/** The hues a course can take. Each course keeps its own, every time. */
export const HUES = ["pink", "violet", "amber", "teal", "blue", "coral"] as const;
export type Hue = (typeof HUES)[number];

/** Each hue's solid colour. It reads in both light and dark mode, under a white icon. */
export const HUE_COLORS: Record<Hue, string> = {
  pink: "#D4537E",
  violet: "#7F77DD",
  amber: "#BA7517",
  teal: "#1D9E75",
  blue: "#378ADD",
  coral: "#D85A30",
};

/** Icons for a department, by the number a course code starts with ("15-122" → 15). */
const DEPARTMENTS: Record<string, IconName> = {
  "02": "code",
  "05": "code",
  "10": "code",
  "11": "code",
  "15": "code",
  "17": "code",
  "67": "code",
  "21": "function",
  "36": "chart",
  "73": "chart",
  "70": "chart",
  "09": "flask",
  "33": "atom",
  "18": "cpu",
  "03": "leaf",
  "42": "leaf",
  "82": "globe",
  "48": "palette",
  "51": "palette",
  "54": "palette",
  "60": "palette",
};

/** A small stable hash, so the same code always lands on the same hue. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A course's icon, from its department, and its hue and colour, from its code. */
export function courseLook(code: string): { icon: IconName; hue: Hue; color: string } {
  const department = code.trim().split(/[-\s]/)[0] ?? "";
  const hue = HUES[hash(code.trim().toUpperCase()) % HUES.length];
  return { icon: DEPARTMENTS[department] ?? "book", hue, color: HUE_COLORS[hue] };
}
