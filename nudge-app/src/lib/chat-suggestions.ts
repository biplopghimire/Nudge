/**
 * The questions a new chat suggests, built from what the class already has: its latest
 * lecture, a topic from it, and the assignment students are on now. Any slot without data
 * falls back to a general question, so there are always three.
 */
import type { Material } from "@api";

export const GENERIC_SUGGESTIONS = [
  "Explain the main idea from the last lecture",
  "Where in the slides is this covered?",
  "I'm stuck. Can you give me a hint?",
] as const;

/** Longest name a suggestion quotes before it's cut off, so the cards stay short. */
const MAX_NAME = 40;

/** Quizzes and exams: Nudge won't help solve them, so it doesn't offer a hint on one. */
const ASSESSMENT = /\b(quiz|quizzes|exam|exams|midterm|final|test)\b/i;

type Input = {
  /** The class's files, oldest first, as the API sends them. Students never get solution keys. */
  materials?: readonly Material[];
  /** The assignment the chat is about, or the class's current one. */
  assignmentTitle?: string | null;
  /** "2026-12-05": lectures dated after this are ignored. */
  today: string;
};

export function chatSuggestions({ materials = [], assignmentTitle, today }: Input): string[] {
  const lecture = latestLecture(materials, today);
  const topic = lecture?.topics.find((t) => t.trim());
  const assignment = assignmentTitle?.trim();

  const suggestions = [
    lecture
      ? `Explain the main idea from ${shorten(lectureName(lecture))}`
      : GENERIC_SUGGESTIONS[0],
    topic ? `Help me understand ${shorten(topic.trim())}` : GENERIC_SUGGESTIONS[1],
    assignment && !ASSESSMENT.test(assignment)
      ? `I'm stuck on ${shorten(assignment)}. Can you give me a hint?`
      : GENERIC_SUGGESTIONS[2],
  ];
  return [...new Set(suggestions)];
}

/**
 * The newest lecture-type file that's been read: the latest date printed in one, up to today,
 * or else the last one uploaded.
 */
function latestLecture(materials: readonly Material[], today: string): Material | undefined {
  const lectures = materials.filter(
    (m) => m.helpLevel === "learning" && m.status === "ready" && !m.restricted
  );
  const dated = lectures
    .filter((m) => m.dateInFile && m.dateInFile <= today)
    .sort((a, b) => (a.dateInFile! < b.dateInFile! ? -1 : a.dateInFile! > b.dateInFile! ? 1 : 0));
  return dated.at(-1) ?? lectures.at(-1);
}

/** What the file calls itself ("Lecture 10"), or its file name without the extension. */
function lectureName(material: Material): string {
  return material.label?.trim() || material.title.replace(/\.[a-z0-9]{2,4}$/i, "").trim();
}

/** A date as "2026-12-05" in the phone's own time zone. */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, " ");
  return clean.length <= MAX_NAME ? clean : `${clean.slice(0, MAX_NAME - 1).trimEnd()}…`;
}
