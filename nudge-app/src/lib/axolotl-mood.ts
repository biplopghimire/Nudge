import type { Assignment } from "@api";

import type { AvatarAccessory, AvatarState } from "@/components/brand/nudge-avatar";
import { dueLabel } from "@/lib/format";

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
  /** alert: something needs you (a pink bubble); calm: a plain one. */
  tone: "alert" | "calm";
  text: string;
  /** Where tapping the bubble goes, if anywhere: reports, adding files, or starting the work due. */
  action: "reports" | "add" | "start" | null;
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

/**
 * The axolotl's line on student Home: what's due next, and an offer to start it. Work due today
 * turns the bubble pink. At night it still says what's next, sleepily.
 */
export function studentMood({
  upNext,
  hasCourses,
  now,
}: {
  upNext: Assignment | null;
  hasCourses: boolean;
  now: Date;
}): HomeMood {
  const sleepy = isNight(now);
  if (!hasCourses) {
    return {
      state: "idle",
      tone: "calm",
      text: "Join a course and I'll help you study.",
      action: null,
    };
  }
  if (!upNext) {
    return {
      state: sleepy ? "sleepy" : "idle",
      tone: "calm",
      text: "You're all caught up!",
      action: null,
    };
  }
  const due = dueLabel(upNext.dueAt, now);
  const today = due === "Due today";
  return {
    state: sleepy ? "sleepy" : "idle",
    tone: today ? "alert" : "calm",
    text: `${upNext.shortTitle} is ${due.replace(/^Due/, "due")}. ${today ? "Let's start!" : "Want to start?"}`,
    action: "start",
  };
}
