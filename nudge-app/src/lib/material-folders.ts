/**
 * The teacher's course files, sorted into folders by what they are.
 *
 * A folder is decided by how Nudge helps with a file first (quizzes and answer keys
 * have their own folders whatever their kind), then by its kind. Each folder has
 * its own colour, so the same kind of file always sits in the same colour.
 */
import type { HelpLevel, Material } from "@api";

export type FolderId =
  "info" | "slides" | "notes" | "homework" | "quiz" | "photo" | "other" | "solution";

export type Folder = {
  id: FolderId;
  title: string;
  level: HelpLevel; // how Nudge helps with what's inside
  tone: "light" | "dark"; // milk glass or smoked glass
  /** The folder's own colour, top to bottom, like a paper folder. */
  tint: [string, string];
};

export const FOLDERS: Folder[] = [
  {
    id: "info",
    title: "Course info",
    level: "info",
    tone: "light",
    tint: ["#c4ebe0", "#93d2c1"],
  },
  {
    id: "slides",
    title: "Slides",
    level: "learning",
    tone: "light",
    tint: ["#cddcf1", "#9fbbe0"],
  },
  {
    id: "notes",
    title: "Readings",
    level: "learning",
    tone: "light",
    tint: ["#dbe7c8", "#b0cd94"],
  },
  {
    id: "homework",
    title: "Homework",
    level: "practice",
    tone: "light",
    tint: ["#f9ddb0", "#f0bd6e"],
  },
  {
    id: "quiz",
    title: "Quizzes",
    level: "assessment",
    tone: "dark",
    tint: ["#5c2b2b", "#2a1414"],
  },
  {
    id: "photo",
    title: "Photos",
    level: "learning",
    tone: "light",
    tint: ["#e6d8f1", "#c5abdd"],
  },
  {
    id: "other",
    title: "Other",
    level: "learning",
    tone: "light",
    tint: ["#e6e9ed", "#c6ccd4"],
  },
  {
    id: "solution",
    title: "Answer keys",
    level: "solution",
    tone: "dark",
    tint: ["#3c3c42", "#18181b"],
  },
];

export const FOLDER_BY_ID = Object.fromEntries(FOLDERS.map((f) => [f.id, f])) as Record<
  FolderId,
  Folder
>;

export function folderOf(material: Material): FolderId {
  if (material.restricted || material.helpLevel === "solution") return "solution";
  if (material.helpLevel === "assessment") return "quiz";
  switch (material.kind) {
    case "syllabus":
      return "info";
    case "slides":
      return "slides";
    case "notes":
      return "notes";
    case "homework":
      return "homework";
    case "photo":
      return "photo";
    default:
      return material.helpLevel === "practice"
        ? "homework"
        : material.helpLevel === "info"
          ? "info"
          : "other";
  }
}

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export type FolderGroup = { folder: Folder; materials: Material[] };

/** Folders that have something in them, in a fixed order, files A to Z (Lecture 2 before Lecture 10). */
export function groupMaterials(materials: Material[]): FolderGroup[] {
  return FOLDERS.map((folder) => ({
    folder,
    materials: materials
      .filter((m) => m.status !== "failed" && folderOf(m) === folder.id)
      .sort((a, b) => byName.compare(a.title, b.title)),
  })).filter((group) => group.materials.length > 0);
}

/** Files Nudge couldn't read: shown above the folders, each with Retry. */
export function needsAttention(materials: Material[]): Material[] {
  return materials.filter((m) => m.status === "failed");
}

/** While files are being read, one line for all of them: how many, and how far along overall. */
export function readingProgress(
  materials: Material[]
): { reading: number; total: number; percent: number } | null {
  const reading = materials.filter((m) => m.status === "processing");
  if (!reading.length) return null;
  const counted = materials.filter((m) => m.status !== "failed");
  const percent = Math.round(
    counted.reduce((sum, m) => sum + (m.status === "ready" ? 100 : m.progress), 0) / counted.length
  );
  return { reading: reading.length, total: counted.length, percent };
}

/** The files peeking out of a folder: the ones with pictures first, newest names last (nearest the glass). */
export function coverMaterials(materials: Material[], count = 3): Material[] {
  const pictured = materials.filter((m) => m.thumbnailPath);
  const rest = materials.filter((m) => !m.thumbnailPath);
  return [...pictured, ...rest].slice(0, count).reverse();
}

/** "Lecture_07_Callbacks.pdf" -> "Lecture 07 Callbacks". */
export const materialName = (title: string) =>
  title
    .replace(/\.(pdf|png|jpe?g|heic|webp|html?)$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const fileCount = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** Search names in a folder; every word has to match. */
export function searchMaterials(materials: Material[], query: string): Material[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return materials;
  return materials.filter((m) => {
    const name = materialName(m.title).toLowerCase();
    return words.every((word) => name.includes(word));
  });
}

// ---- files added while the teacher is on the course page ----

/**
 * The files to show in "Just added": everything still being read or that failed (whenever it
 * was added), plus what was added this visit and has since gone into its folder.
 * Failed first (they need the teacher), then being read, then done.
 */
export function recentMaterials(materials: Material[], recentIds: ReadonlySet<string>): Material[] {
  const rank = (m: Material) => (m.status === "failed" ? 0 : m.status === "processing" ? 1 : 2);
  return materials
    .filter((m) => m.status !== "ready" || recentIds.has(m.id))
    .sort((a, b) => rank(a) - rank(b));
}

export type RecentSummary = { total: number; reading: number; failed: number; percent: number };

export function summarizeRecent(recent: Material[], uploading = 0): RecentSummary {
  const reading = recent.filter((m) => m.status === "processing").length;
  const failed = recent.filter((m) => m.status === "failed").length;
  const counted = recent.filter((m) => m.status !== "failed");
  const percent = counted.length
    ? Math.round(
        counted.reduce((sum, m) => sum + (m.status === "ready" ? 100 : m.progress), 0) /
          counted.length
      )
    : 0;
  return { total: recent.length + uploading, reading: reading + uploading, failed, percent };
}

/** "Uploading 2…", "Reading 3 of 5", "1 couldn't be read", "All 5 are in their folders". */
export function recentHeadline(summary: RecentSummary, uploading = 0): string {
  if (uploading) return `Uploading ${uploading}…`;
  if (summary.reading) return `Reading ${summary.reading} of ${summary.total}`;
  if (summary.failed) return `${summary.failed} couldn't be read`;
  if (summary.total === 1) return "In its folder";
  return summary.total === 2
    ? "Both are in their folders"
    : `All ${summary.total} are in their folders`;
}

/** How many files that just came in landed in each folder, for the "3 new" mark on it. */
export function newPerFolder(
  materials: Material[],
  recentIds: ReadonlySet<string>
): Partial<Record<FolderId, number>> {
  const counts: Partial<Record<FolderId, number>> = {};
  for (const m of materials) {
    if (m.status !== "ready" || !recentIds.has(m.id)) continue;
    const folder = folderOf(m);
    counts[folder] = (counts[folder] ?? 0) + 1;
  }
  return counts;
}
