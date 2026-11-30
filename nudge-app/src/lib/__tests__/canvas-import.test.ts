import type { CanvasItem, CanvasPreviewResponse } from "@api";

import {
  allItems,
  folderLabel,
  groupItems,
  coverItems,
  importedSummary,
  importLabel,
  importRequest,
  initialSelection,
  isPickable,
  isWaiting,
  keptOut,
  matches,
  pendingCanvasImport,
  retag,
  summarize,
  SYLLABUS_KEY,
  toggle,
  toggleAll,
} from "../canvas-import";

const item = (key: string, extra: Partial<CanvasItem> = {}): CanvasItem => ({
  key,
  kind: "file",
  name: key,
  tag: "notes",
  availability: "published",
  availableFrom: null,
  status: "new",
  reason: null,
  folder: null,
  contentType: "application/pdf",
  sizeBytes: 10,
  dueAt: null,
  snippet: null,
  updatedAt: null,
  thumbnailPath: null,
  previewPath: null,
  ...extra,
});

const lecture = item("file:1", { name: "Lecture 1.pdf", tag: "slides", folder: "Lectures" });
const draft = item("file:2", {
  name: "Lecture 9 draft.pdf",
  tag: "slides",
  availability: "unpublished",
});
const key = item("file:3", { name: "PS1 Key.pdf", tag: "solution", availability: "unpublished" });
const done = item("file:4", { name: "Lecture 0.pdf", tag: "slides", status: "imported" });
const hw = item("assignment:9", {
  kind: "assignment",
  name: "HW 1",
  tag: "homework",
  dueAt: "2026-10-01T00:00:00Z",
  snippet: "Write a parser",
});
const page = item("page:oh", { kind: "page", name: "Office hours", tag: "syllabus" });
const zip = item("file:5", { name: "code.zip", status: "unsupported" });

const preview: CanvasPreviewResponse = {
  course: {
    id: "1001",
    name: "App Design",
    courseCode: "67272",
    term: "Fall 2026",
    role: "teacher",
  },
  syllabus: { status: "new", reason: null, previewPath: "/canvas/previews/x" },
  items: [lecture, draft, key, done, hw, page, zip],
  modules: [
    { id: "m1", name: "Week 1", published: true, itemKeys: ["file:1", "assignment:9"] },
    { id: "m2", name: "Week 9", published: false, itemKeys: ["file:2"] },
  ],
  maxFiles: 100,
  warnings: [],
};

describe("items", () => {
  it("adds the syllabus as an item and leaves out what can't be imported", () => {
    const keys = allItems(preview).map((i) => i.key);
    expect(keys[0]).toBe(SYLLABUS_KEY);
    expect(keys).not.toContain("file:5");
  });

  it("only published items can be picked, except solution keys", () => {
    expect([lecture, draft, key, done].map((i) => isPickable(i))).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(isWaiting(draft)).toBe(true);
  });

  it("starts with everything new and published picked, but no solution keys", () => {
    expect([...initialSelection(preview).keys].sort()).toEqual(
      [SYLLABUS_KEY, "assignment:9", "file:1", "page:oh"].sort()
    );
  });
});

describe("categories", () => {
  it("groups items by what they are and counts them", () => {
    const summaries = summarize(allItems(preview), initialSelection(preview));
    const byId = Object.fromEntries(summaries.map((s) => [s.category.id, s]));
    expect(byId.info.items.map((i) => i.key)).toEqual(["page:oh", SYLLABUS_KEY]);
    expect(byId.info.picked).toBe(2);
    expect(byId.slides.pickable).toEqual(["file:1"]);
    expect(byId.slides.waiting).toBe(1);
    expect(byId.slides.inNudge).toBe(1);
    expect(byId.solution.picked).toBe(0);
    expect(byId.homework.category.help).toMatch(/never gives answers/);
  });

  it("ticks a whole category, or unticks it when it's all ticked", () => {
    let selection = initialSelection(preview);
    selection = toggleAll(selection, ["file:1", "file:3"]);
    expect(selection.keys.has("file:3")).toBe(true);
    selection = toggleAll(selection, ["file:1", "file:3"]);
    expect(selection.keys.has("file:1")).toBe(false);
  });

  it("moving an item to another category follows it, and unpublished ones can't stay picked", () => {
    let selection = initialSelection(preview);
    selection = retag(selection, draft, "solution");
    expect(isPickable(draft, selection.tags)).toBe(true);
    selection = toggle(selection, draft.key);
    selection = retag(selection, draft, "slides");
    expect(selection.tags).toEqual({});
    expect(selection.keys.has(draft.key)).toBe(false);
  });
});

describe("the summary", () => {
  it("counts what's left out in one line", () => {
    expect(keptOut(allItems(preview), initialSelection(preview))).toEqual({
      waiting: 1,
      keys: 1,
      inNudge: 1,
    });
  });

  it("shows pictures of picked items only", () => {
    const pictured = {
      ...preview,
      items: preview.items.map((i) => ({ ...i, thumbnailPath: `/t/${i.key}` })),
    };
    expect(coverItems(allItems(pictured), initialSelection(pictured)).map((i) => i.key)).toEqual([
      "file:1",
      "assignment:9",
      "page:oh",
    ]);
  });
});

describe("browsing", () => {
  it("groups by module in course order, with the rest last", () => {
    const groups = groupItems(allItems(preview), "module", preview.modules);
    expect(groups.map((g) => g.title)).toEqual(["Week 1", "Week 9", "Not in a module"]);
    expect(groups[0].items.map((i) => i.key)).toEqual(["assignment:9", "file:1"]);
  });

  it("groups by folder, with course info, pages and assignments first", () => {
    const groups = groupItems(allItems(preview), "folder", []);
    expect(groups.map((g) => g.title)).toEqual([
      "Course info",
      "Pages",
      "Assignments",
      "Course files",
      "Lectures",
    ]);
  });

  it("reads folder names like a person wrote them", () => {
    expect(folderLabel(null)).toBe("Course files");
    expect(folderLabel("Lecture_Slides")).toBe("Lecture Slides");
    expect(folderLabel("Labs/Week2")).toBe("Labs › Week 2");
  });

  it("searches names, folders, types and assignment instructions", () => {
    expect(matches(hw, "parser")).toBe(true);
    expect(matches(lecture, "lectures")).toBe(true);
    expect(matches(key, "answer key")).toBe(true);
    expect(matches(lecture, "quiz")).toBe(false);
  });
});

describe("the import", () => {
  it("builds the request with the syllabus separate", () => {
    const selection = toggle(initialSelection(preview), "file:3");
    expect(importRequest("1001", selection, true)).toEqual({
      canvasCourseId: "1001",
      syllabus: true,
      itemKeys: expect.arrayContaining(["file:1", "file:3", "assignment:9", "page:oh"]),
      tags: null,
      autoSync: true,
    });
    const corrected = retag(selection, lecture, "notes");
    expect(importRequest("1001", corrected, false).tags).toEqual({ "file:1": "notes" });
  });

  it("labels the button and the result", () => {
    expect(importLabel({ keys: new Set(), tags: {} })).toBe("Pick something to import");
    expect(importLabel({ keys: new Set([SYLLABUS_KEY]), tags: {} })).toBe("Import the syllabus");
    expect(importLabel({ keys: new Set(["a", "b"]), tags: {} }, "Use")).toBe("Use 2 items");
    expect(importedSummary(12, 9)).toBe("12 files and 9 deadlines");
    expect(importedSummary(1, 0)).toBe("1 file");
  });

  it("hands the pick over once", () => {
    pendingCanvasImport.set({
      course: preview.course,
      request: importRequest("1001", initialSelection(preview), true),
      summary: "x",
    });
    expect(pendingCanvasImport.take()?.course.id).toBe("1001");
    expect(pendingCanvasImport.take()).toBeNull();
  });
});
