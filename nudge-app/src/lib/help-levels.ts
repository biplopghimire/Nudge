/** How much Nudge helps with a course file, in the words teachers see. Matches the API's HelpLevel. */
import type { HelpLevel } from "@api";

import type { IconName } from "@/components/ui/icon";

export const HELP_LEVELS: { level: HelpLevel; title: string; help: string; chip: string; icon: IconName }[] = [
  { level: "info", title: "Course info", help: "Answers directly", chip: "Answers", icon: "book" },
  { level: "learning", title: "Learning material", help: "Explains fully", chip: "Full help", icon: "doc" },
  { level: "practice", title: "Homework or activity", help: "Guides, never gives answers", chip: "Hints only", icon: "flag" },
  { level: "assessment", title: "Quiz or exam", help: "Won't help solve", chip: "No solving", icon: "lock" },
  { level: "solution", title: "Answer key", help: "Checks work, never shown or mentioned", chip: "Private", icon: "key" },
];

export const HELP_LEVEL = Object.fromEntries(HELP_LEVELS.map((l) => [l.level, l])) as Record<
  HelpLevel,
  (typeof HELP_LEVELS)[number]
>;

/** The chip on a course file: "Guides only", "Private key". */
export const levelChip = (level: HelpLevel) => HELP_LEVEL[level].chip;

/** "Nudge guides, never gives answers" */
export const nudgeHelps = (level: HelpLevel) => {
  const help = HELP_LEVEL[level].help;
  return `Nudge ${help.charAt(0).toLowerCase()}${help.slice(1)}`;
};
