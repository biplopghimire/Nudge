/**
 * The questions a new chat suggests, built from what the class already has: its latest
 * lecture, a topic from another file, and the assignment students are on now. Any slot without data
 * falls back to a general question, so there are always three.
 */
import type { Material } from "@api";

export const GENERIC_SUGGESTIONS = [
  "Explain the main idea from the last lecture",
  "What are the main topics in this class so far?",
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
  /** From 0 up to 1: which other file the topic comes from. Keep it the same while a chat is open. */
  pick?: number;
};

export function chatSuggestions({
  materials = [],
  assignmentTitle,
  today,
  pick = 0,
}: Input): string[] {
  const files = classMaterial(materials, today);
  const lecture = latestLecture(files);
  const topic = otherTopic(files, lecture, pick);
  const assignment = assignmentTitle?.trim();

  const suggestions = [
    lecture
      ? `Explain the main idea from ${shorten(lectureName(lecture))}`
      : GENERIC_SUGGESTIONS[0],
    topic ? `Help me understand ${shorten(topic)}` : GENERIC_SUGGESTIONS[1],
    assignment && !ASSESSMENT.test(assignment)
      ? `I'm stuck on ${shorten(assignment)}. Can you give me a hint?`
      : GENERIC_SUGGESTIONS[2],
  ];
  return [...new Set(suggestions)];
}

/**
 * Files a student can ask to have explained: read, explainable (not homework or a quiz), not dated
 * after today, and judged from their text to teach the course. The folder isn't enough, since a
 * flyer can be filed under any of them; a file that hasn't been judged yet is left out.
 */
function classMaterial(materials: readonly Material[], today: string): Material[] {
  return materials.filter(
    (m) =>
      m.courseContent === true &&
      m.helpLevel === "learning" &&
      m.status === "ready" &&
      !m.restricted &&
      !(m.dateInFile && m.dateInFile > today)
  );
}

/**
 * The newest file: the one with the latest date printed in it, unless files without a date were
 * uploaded after it. Then it's the last of those, so one dated lecture doesn't stick all term.
 */
function latestLecture(lectures: readonly Material[]): Material | undefined {
  let dated = -1;
  lectures.forEach((m, i) => {
    if (m.dateInFile && (dated < 0 || m.dateInFile >= lectures[dated].dateInFile!)) dated = i;
  });
  return lectures.slice(dated + 1).findLast((m) => !m.dateInFile) ?? lectures[dated];
}

const firstTopic = (material?: Material) => material?.topics.find((t) => t.trim())?.trim();

/** A topic from a file other than the lecture, for variety, or from the lecture if it's the only one. */
function otherTopic(
  files: readonly Material[],
  lecture: Material | undefined,
  pick: number
): string | undefined {
  const others = files.filter((m) => m !== lecture && firstTopic(m));
  return firstTopic(others[Math.floor(pick * others.length)] ?? lecture);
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
