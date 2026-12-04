import type { AvatarAccessory, AvatarState } from "@/components/brand/nudge-avatar";

/** Night runs 10 pm to 5 am; mornings run to 10 am. */
const isNight = (now: Date) => now.getHours() >= 22 || now.getHours() < 5;
const isMorning = (now: Date) => now.getHours() >= 5 && now.getHours() < 10;

/**
 * What the axolotl wears right now: a nightcap at night, a coffee in the morning, otherwise
 * something for the season (a scarf in winter, shades in summer), or nothing.
 */
export function accessoryFor(now: Date): AvatarAccessory | null {
  if (isNight(now)) return "nightcap";
  if (isMorning(now)) return "coffee";
  const month = now.getMonth();
  if (month === 11 || month <= 1) return "scarf";
  if (month >= 5 && month <= 7) return "shades";
  return null;
}

export type HomeMood = {
  state: AvatarState;
  /** alert: something needs the teacher (a pink bubble); calm: a plain one. */
  tone: "alert" | "calm";
  text: string;
  /** Where tapping the bubble goes, if anywhere. */
  action: "reports" | "add" | null;
};

/**
 * The axolotl's mood and its one line on Teacher Home, most pressing first: flagged answers,
 * then a past semester, files being read, no files yet, and otherwise all quiet.
 */
export function homeMood({
  unread,
  processing,
  noMaterials,
  isPast,
  now,
}: {
  unread: number;
  processing: number;
  noMaterials: boolean;
  isPast: boolean;
  now: Date;
}): HomeMood {
  if (unread > 0) {
    return {
      state: "alert",
      tone: "alert",
      text: `${unread} flagged ${unread === 1 ? "answer" : "answers"} to check`,
      action: "reports",
    };
  }
  if (isPast) {
    return {
      state: "sleepy",
      tone: "calm",
      text: "This class has wrapped up. Napping till next term.",
      action: null,
    };
  }
  if (processing > 0) {
    return {
      state: "reading",
      tone: "calm",
      text: `Reading ${processing} new ${processing === 1 ? "file" : "files"}…`,
      action: null,
    };
  }
  if (noMaterials) {
    // Students can't get answers from an empty course, so this one leads like a flag does.
    return {
      state: "idle",
      tone: "alert",
      text: "I'm hungry! Feed me some files.",
      action: "add",
    };
  }
  if (isNight(now)) {
    return { state: "sleepy", tone: "calm", text: "All quiet. Get some rest!", action: null };
  }
  return {
    state: "idle",
    tone: "calm",
    text: isMorning(now) ? "Morning! All quiet so far." : "All quiet. Nothing needs you.",
    action: null,
  };
}
