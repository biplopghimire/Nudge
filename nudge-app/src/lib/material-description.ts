import type { Material, UpdateMaterialRequest } from "@api";

/**
 * What Nudge knows about a course file (its label, summary, topics and the date printed in it),
 * as the teacher edits it in the file sheet. Nudge lists every file with these, so a good label
 * and date let students say "lecture 10" or "yesterday's lecture" even when the file is scan0042.pdf.
 */

export const LIMITS = { label: 60, summary: 600, topics: 8, topic: 60 } as const;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export type DescriptionDraft = { label: string; summary: string; topics: string; date: string };

/** "2026-11-04" -> "Nov 4, 2026". */
export function fileDate(iso: string | null): string | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return `${MONTH_NAMES[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

/** The form's starting values for a file. */
export function draftOf(material: Material): DescriptionDraft {
  return {
    label: material.label ?? "",
    summary: material.summary ?? "",
    topics: material.topics.join(", "),
    date: fileDate(material.dateInFile) ?? "",
  };
}

/** "Choosing u, rewriting du\nlimits" -> three topics; blanks and repeats dropped, at most 8. */
export function topicsFrom(text: string): string[] {
  const topics: string[] = [];
  for (const piece of text.split(/[,\n;]/)) {
    const topic = piece.replace(/\s+/g, " ").trim().slice(0, LIMITS.topic);
    if (topic && !topics.some((t) => t.toLowerCase() === topic.toLowerCase())) topics.push(topic);
  }
  return topics.slice(0, LIMITS.topics);
}

const pad = (n: number) => String(n).padStart(2, "0");

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * A date the way a teacher types it: "Nov 4", "November 4, 2026", "11/4", "11/4/26" or "2026-11-04".
 * Without a year, `defaultYear` is used. "" means no date; null means it couldn't be read.
 */
export function parseFileDate(text: string, defaultYear: number): string | null | "" {
  const value = text
    .trim()
    .toLowerCase()
    .replace(/(\d)(st|nd|rd|th)\b/, "$1");
  if (!value) return "";
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = value.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
  if (match) {
    const year = match[3]
      ? Number(match[3].length === 2 ? `20${match[3]}` : match[3])
      : defaultYear;
    return isoDate(year, Number(match[1]), Number(match[2]));
  }
  match = value.match(/^([a-z]+)\.?\s+(\d{1,2}),?(?:\s+(\d{4}))?$/);
  if (match) {
    const month = MONTHS.indexOf(match[1].slice(0, 3)) + 1;
    if (!month) return null;
    return isoDate(match[3] ? Number(match[3]) : defaultYear, month, Number(match[2]));
  }
  return null;
}

/**
 * Only what changed since the file was loaded, ready to PATCH, or an error to show under the date.
 * An emptied field is sent as null so it clears.
 */
export function changesFrom(
  material: Material,
  draft: DescriptionDraft,
  today = new Date()
): { changes: UpdateMaterialRequest } | { error: string } {
  const defaultYear = Number(material.dateInFile?.slice(0, 4)) || today.getFullYear();
  const date = parseFileDate(draft.date, defaultYear);
  if (date === null) return { error: 'Try a date like "Nov 4" or "11/4/2026".' };

  const changes: UpdateMaterialRequest = {};
  const label = draft.label.replace(/\s+/g, " ").trim();
  const summary = draft.summary.replace(/\s+/g, " ").trim();
  const topics = topicsFrom(draft.topics);
  if (label !== (material.label ?? "")) changes.label = label || null;
  if (summary !== (material.summary ?? "")) changes.summary = summary || null;
  if (topics.join("\n") !== material.topics.join("\n")) changes.topics = topics;
  if ((date || null) !== material.dateInFile) changes.dateInFile = date || null;
  return { changes };
}

/** Whether there's anything to show in the "What Nudge knows" section yet. */
export function isDescribed(material: Material): boolean {
  return !!(material.label || material.summary || material.topics.length || material.dateInFile);
}
