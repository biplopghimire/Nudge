import type { IconName } from "@/components/ui/icon";

/** The hues a course card can take. Each course keeps its own, every time. */
export const HUES = ["pink", "violet", "amber", "teal", "blue", "coral"] as const;
export type Hue = (typeof HUES)[number];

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

/** How a course's card looks: its icon, from its department, and its hue, from its code. */
export function courseLook(code: string): { icon: IconName; hue: Hue } {
  const department = code.trim().split(/[-\s]/)[0] ?? "";
  return {
    icon: DEPARTMENTS[department] ?? "book",
    hue: HUES[hash(code.trim().toUpperCase()) % HUES.length],
  };
}

/**
 * The order courses go round the carousel, and which one starts in the middle: the one with
 * work due soonest sits in the middle slot (the first of two, the second of three), with the
 * rest around it in the order they came.
 */
export function carouselOrder<T extends { id: string }>(
  courses: T[],
  firstId: string | undefined
): { courses: T[]; start: number } {
  const first = courses.find((course) => course.id === firstId);
  if (!first) return { courses, start: 0 };
  const rest = courses.filter((course) => course !== first);
  const start = Math.floor((courses.length - 1) / 2);
  return { courses: [...rest.slice(0, start), first, ...rest.slice(start)], start };
}
