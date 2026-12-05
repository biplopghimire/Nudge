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

/**
 * A hue's tints, from main: `glow` and `haze` are soft fills, `ink` and `inkSoft`
 * are text on them, `strong` is the solid colour. Light mode uses pale fills and
 * dark ink; dark mode deep fills and light ink.
 */
export type Palette = { glow: string; haze: string; ink: string; inkSoft: string; strong: string };

const PALETTES: Record<Hue, { light: Palette; dark: Palette }> = {
  pink: {
    light: { glow: "#F4A3BE", haze: "#FBD3E0", ink: "#4B1528", inkSoft: "#993556", strong: "#D4537E" },
    dark: { glow: "#993556", haze: "#72243E", ink: "#FBEAF0", inkSoft: "#F4C0D1", strong: "#D4537E" },
  },
  violet: {
    light: { glow: "#B3ADF0", haze: "#DCD9FA", ink: "#26215C", inkSoft: "#534AB7", strong: "#7F77DD" },
    dark: { glow: "#534AB7", haze: "#3C3489", ink: "#EEEDFE", inkSoft: "#CECBF6", strong: "#7F77DD" },
  },
  amber: {
    light: { glow: "#F7C064", haze: "#FBE3B5", ink: "#412402", inkSoft: "#854F0B", strong: "#BA7517" },
    dark: { glow: "#854F0B", haze: "#633806", ink: "#FAEEDA", inkSoft: "#FAC775", strong: "#BA7517" },
  },
  teal: {
    light: { glow: "#7ED6B9", haze: "#C4EEDF", ink: "#04342C", inkSoft: "#0F6E56", strong: "#1D9E75" },
    dark: { glow: "#0F6E56", haze: "#085041", ink: "#E1F5EE", inkSoft: "#9FE1CB", strong: "#1D9E75" },
  },
  blue: {
    light: { glow: "#8EBFF0", haze: "#CFE3F8", ink: "#042C53", inkSoft: "#185FA5", strong: "#378ADD" },
    dark: { glow: "#185FA5", haze: "#0C447C", ink: "#E6F1FB", inkSoft: "#B5D4F4", strong: "#378ADD" },
  },
  coral: {
    light: { glow: "#F2A88C", haze: "#F9D6C8", ink: "#4A1B0C", inkSoft: "#993C1D", strong: "#D85A30" },
    dark: { glow: "#993C1D", haze: "#712B13", ink: "#FAECE7", inkSoft: "#F5C4B3", strong: "#D85A30" },
  },
};

/** A course's tints for light or dark mode. */
export function coursePalette(code: string, dark: boolean): Palette {
  return PALETTES[courseLook(code).hue][dark ? "dark" : "light"];
}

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
