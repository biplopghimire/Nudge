/**
 * Picking what to bring in from a Canvas course.
 *
 * Everything in the course (the syllabus, files, pages and assignments) is an item with a
 * tag. Tags are grouped into a few categories, and each category says how Nudge helps with
 * it, so a teacher decides by category and only opens one when they want to fine-tune.
 * Only items students can already open in Canvas can be picked (solution keys aside, since
 * they stay hidden); the rest come in through auto sync once they're published.
 */
import type {
  CanvasCourse,
  CanvasImportRequest,
  CanvasItem,
  CanvasItemStatus,
  CanvasItemTag,
  CanvasModule,
  CanvasPreviewResponse,
} from "@api";

import type { IconName } from "@/components/ui/icon";

export const SYLLABUS_KEY = "syllabus";

export type CanvasSelection = {
  keys: Set<string>; // picked items ("syllabus" for the syllabus page)
  tags: Record<string, CanvasItemTag>; // the teacher's corrections to Nudge's guesses
};

// ---- categories and how Nudge helps ----

export type CategoryId =
  "info" | "slides" | "notes" | "homework" | "activity" | "quiz" | "photo" | "other" | "solution";

export type Tone = "info" | "learning" | "practice" | "assessment" | "solution";

export type Category = {
  id: CategoryId;
  title: string;
  icon: IconName;
  help: string; // how Nudge helps, in a sentence (shown where there's room to explain)
  chip: string; // the same in one or two words, for badges
  tone: Tone;
};

export const CATEGORIES: Category[] = [
  {
    id: "info",
    title: "Course info",
    icon: "book",
    help: "Answers directly",
    chip: "Answers",
    tone: "info",
  },
  {
    id: "slides",
    title: "Slides",
    icon: "doc",
    help: "Explains fully",
    chip: "Full help",
    tone: "learning",
  },
  {
    id: "notes",
    title: "Readings",
    icon: "doc",
    help: "Explains fully",
    chip: "Full help",
    tone: "learning",
  },
  {
    id: "homework",
    title: "Homework",
    icon: "flag",
    help: "Guides, never gives answers",
    chip: "Hints only",
    tone: "practice",
  },
  {
    id: "activity",
    title: "Activities",
    icon: "flag",
    help: "Guides, never gives answers",
    chip: "Hints only",
    tone: "practice",
  },
  {
    id: "quiz",
    title: "Quizzes",
    icon: "lock",
    help: "Won't help solve",
    chip: "No solving",
    tone: "assessment",
  },
  {
    id: "photo",
    title: "Photos",
    icon: "photo",
    help: "Explains fully",
    chip: "Full help",
    tone: "learning",
  },
  {
    id: "other",
    title: "Other",
    icon: "file",
    help: "Explains fully",
    chip: "Full help",
    tone: "learning",
  },
  {
    id: "solution",
    title: "Answer keys",
    icon: "key",
    help: "Checks work, never shown or mentioned",
    chip: "Private",
    tone: "solution",
  },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  CategoryId,
  Category
>;

export const categoryOf = (tag: CanvasItemTag): CategoryId => (tag === "syllabus" ? "info" : tag);

/** What to call one item of a tag, for the "change type" menu and chips. */
export const TAG_LABEL: Record<CanvasItemTag, string> = {
  syllabus: "Course info",
  slides: "Slides",
  notes: "Reading",
  homework: "Homework",
  activity: "Activity",
  quiz: "Quiz or exam",
  photo: "Photo",
  other: "Other",
  solution: "Answer key",
};

export const TAG_ORDER: CanvasItemTag[] = [
  "syllabus",
  "slides",
  "notes",
  "homework",
  "activity",
  "quiz",
  "photo",
  "other",
  "solution",
];

// ---- items ----

/** The preview's items, with the syllabus page as one more item so it's picked like the rest. */
export function allItems(preview: CanvasPreviewResponse): CanvasItem[] {
  const syllabus: CanvasItem[] =
    preview.syllabus.status === "unsupported"
      ? []
      : [
          {
            key: SYLLABUS_KEY,
            kind: "page",
            name: "Syllabus",
            tag: "syllabus",
            availability: "published",
            availableFrom: null,
            status: preview.syllabus.status,
            reason: null,
            folder: null,
            contentType: null,
            sizeBytes: null,
            dueAt: null,
            snippet: null,
            updatedAt: null,
            thumbnailPath: null,
            previewPath: preview.syllabus.previewPath,
          },
        ];
  return [...syllabus, ...preview.items.filter((item) => item.status !== "unsupported")];
}

export const tagOf = (item: CanvasItem, tags: Record<string, CanvasItemTag> = {}): CanvasItemTag =>
  tags[item.key] ?? item.tag;

export const isNewOrSkipped = (status: CanvasItemStatus) =>
  status === "new" || status === "skipped";

export const isReleased = (item: CanvasItem) => item.availability === "published";

/** Can be ticked: not in Nudge yet, and students can already open it (solution keys stay hidden, so they can). */
export const isPickable = (item: CanvasItem, tags: Record<string, CanvasItemTag> = {}) =>
  isNewOrSkipped(item.status) && (isReleased(item) || tagOf(item, tags) === "solution");

/** Not in Nudge yet, but waiting for the teacher to publish it in Canvas. */
export const isWaiting = (item: CanvasItem, tags: Record<string, CanvasItemTag> = {}) =>
  isNewOrSkipped(item.status) && !isPickable(item, tags);

/** Everything new and published starts picked, except solution keys. */
export function initialSelection(preview: CanvasPreviewResponse): CanvasSelection {
  return {
    keys: new Set(
      allItems(preview)
        .filter((item) => item.status === "new" && isReleased(item) && item.tag !== "solution")
        .map((item) => item.key)
    ),
    tags: {},
  };
}

export function toggle(selection: CanvasSelection, key: string): CanvasSelection {
  const keys = new Set(selection.keys);
  if (keys.has(key)) keys.delete(key);
  else keys.add(key);
  return { ...selection, keys };
}

/** Pick all of `keys` if any is unpicked, otherwise unpick them all. */
export function toggleAll(selection: CanvasSelection, keys: string[]): CanvasSelection {
  const next = new Set(selection.keys);
  const allOn = keys.length > 0 && keys.every((key) => next.has(key));
  for (const key of keys) {
    if (allOn) next.delete(key);
    else next.add(key);
  }
  return { ...selection, keys: next };
}

/** Change what an item is. Something that can't be picked any more (unpublished, no longer a key) is unpicked. */
export function retag(
  selection: CanvasSelection,
  item: CanvasItem,
  tag: CanvasItemTag
): CanvasSelection {
  const tags = { ...selection.tags };
  if (tag === item.tag) delete tags[item.key];
  else tags[item.key] = tag;
  const keys = new Set(selection.keys);
  if (!isPickable(item, tags)) keys.delete(item.key);
  return { keys, tags };
}

// ---- the overview ----

export type CategorySummary = {
  category: Category;
  items: CanvasItem[]; // every item in it, pickable first
  pickable: string[];
  picked: number;
  waiting: number; // not published yet
  inNudge: number;
};

export function summarize(items: CanvasItem[], selection: CanvasSelection): CategorySummary[] {
  return CATEGORIES.map((category) => {
    const inCategory = items.filter(
      (item) => categoryOf(tagOf(item, selection.tags)) === category.id
    );
    const pickable = inCategory
      .filter((item) => isPickable(item, selection.tags))
      .map((item) => item.key);
    return {
      category,
      items: sortItems(inCategory, selection.tags),
      pickable,
      picked: pickable.filter((key) => selection.keys.has(key)).length,
      waiting: inCategory.filter((item) => isWaiting(item, selection.tags)).length,
      inNudge: inCategory.filter((item) => item.status === "imported").length,
    };
  }).filter((summary) => summary.items.length > 0);
}

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Pickable first, then waiting to be published, then already in Nudge; A to Z within each. */
export function sortItems(
  items: CanvasItem[],
  tags: Record<string, CanvasItemTag> = {}
): CanvasItem[] {
  const rank = (item: CanvasItem) => (isPickable(item, tags) ? 0 : isWaiting(item, tags) ? 1 : 2);
  return [...items].sort((a, b) => rank(a) - rank(b) || byName.compare(a.name, b.name));
}

/** What isn't coming in now, for the one quiet line under the summary. */
export function keptOut(items: CanvasItem[], selection: CanvasSelection) {
  return {
    waiting: items.filter((item) => isWaiting(item, selection.tags)).length,
    keys: items.filter(
      (item) =>
        tagOf(item, selection.tags) === "solution" &&
        isPickable(item, selection.tags) &&
        !selection.keys.has(item.key)
    ).length,
    inNudge: items.filter((item) => item.status === "imported").length,
  };
}

/** A few picked items with real pictures, for the stack on the summary screen. */
export function coverItems(
  items: CanvasItem[],
  selection: CanvasSelection,
  count = 3
): CanvasItem[] {
  return items.filter((item) => selection.keys.has(item.key) && item.thumbnailPath).slice(0, count);
}

/** "Import 42 items" / "Import the syllabus" / "Pick something to import". */
export function importLabel(selection: CanvasSelection, verb = "Import"): string {
  const count = selection.keys.size;
  if (count === 0) return "Pick something to import";
  if (count === 1 && selection.keys.has(SYLLABUS_KEY)) return `${verb} the syllabus`;
  return `${verb} ${count} ${count === 1 ? "item" : "items"}`;
}

// ---- browsing everything ----

export type Grouping = "module" | "folder";

export type ItemGroup = { key: string; title: string; items: CanvasItem[] };

/** "Lecture_Slides" -> "Lecture Slides", "Labs/Week2" -> "Labs › Week 2", null -> "Course files". */
export function folderLabel(folder: string | null): string {
  if (!folder) return "Course files";
  return folder
    .split("/")
    .map((part) => {
      const words = part
        .replace(/_+/g, " ")
        .replace(/([a-z])(\d)/gi, "$1 $2")
        .replace(/\s+/g, " ")
        .trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    })
    .join(" › ");
}

export function matches(
  item: CanvasItem,
  query: string,
  tags: Record<string, CanvasItemTag> = {}
): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack =
    `${item.name} ${folderLabel(item.folder)} ${TAG_LABEL[tagOf(item, tags)]} ${item.snippet ?? ""}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

const GROUP_ORDER: Record<string, number> = { "Course info": 0, Pages: 1, Assignments: 2 };

/**
 * Items grouped by module (in the course's order; anything in no module goes last) or by
 * folder for files, with pages and assignments in their own groups.
 */
export function groupItems(
  items: CanvasItem[],
  grouping: Grouping,
  modules: CanvasModule[],
  tags: Record<string, CanvasItemTag> = {}
): ItemGroup[] {
  if (grouping === "module" && modules.length) {
    const groups: ItemGroup[] = [];
    const placed = new Set<string>();
    const byKey = new Map(items.map((item) => [item.key, item]));
    for (const module of modules) {
      const inModule = module.itemKeys
        .map((key) => byKey.get(key))
        .filter((item): item is CanvasItem => !!item);
      inModule.forEach((item) => placed.add(item.key));
      if (inModule.length)
        groups.push({ key: module.id, title: module.name, items: sortItems(inModule, tags) });
    }
    const rest = items.filter((item) => !placed.has(item.key));
    if (rest.length)
      groups.push({ key: "none", title: "Not in a module", items: sortItems(rest, tags) });
    return groups;
  }
  const buckets = new Map<string, CanvasItem[]>();
  for (const item of items) {
    const title =
      item.key === SYLLABUS_KEY
        ? "Course info"
        : item.kind === "page"
          ? "Pages"
          : item.kind === "assignment"
            ? "Assignments"
            : folderLabel(item.folder);
    buckets.set(title, [...(buckets.get(title) ?? []), item]);
  }
  const rank = (title: string) => GROUP_ORDER[title] ?? (title === "Course files" ? 3 : 4);
  return [...buckets.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || byName.compare(a, b))
    .map(([title, inGroup]) => ({ key: title, title, items: sortItems(inGroup, tags) }));
}

// ---- the import ----

export function importRequest(
  canvasCourseId: string,
  selection: CanvasSelection,
  autoSync: boolean
): CanvasImportRequest {
  const keys = [...selection.keys];
  return {
    canvasCourseId,
    syllabus: selection.keys.has(SYLLABUS_KEY),
    itemKeys: keys.filter((key) => key !== SYLLABUS_KEY),
    tags: Object.keys(selection.tags).length ? selection.tags : null,
    autoSync,
  };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "12 files and 9 deadlines" for what an import brought in. */
export function importedSummary(materials: number, assignments: number): string {
  const parts = [
    materials ? plural(materials, "file", "files") : null,
    assignments ? plural(assignments, "deadline", "deadlines") : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(" and ") : "nothing new";
}

export type PendingCanvasImport = {
  course: CanvasCourse;
  request: CanvasImportRequest;
  summary: string;
};

let pending: PendingCanvasImport | null = null;

/** The review screen leaves its pick here; the New course screen takes it when it regains focus. */
export const pendingCanvasImport = {
  set(value: PendingCanvasImport) {
    pending = value;
  },
  take(): PendingCanvasImport | null {
    const value = pending;
    pending = null;
    return value;
  },
};
