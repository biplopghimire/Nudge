import type { Material } from "@api";

import {
  coverMaterials,
  fileCount,
  folderOf,
  groupMaterials,
  materialName,
  needsAttention,
  newPerFolder,
  recentHeadline,
  recentMaterials,
  readingProgress,
  searchMaterials,
  summarizeRecent,
} from "../material-folders";

const material = (id: string, extra: Partial<Material> = {}): Material => ({
  id,
  courseId: "c1",
  title: `${id}.pdf`,
  kind: "notes",
  sizeBytes: 10,
  restricted: false,
  helpLevel: "learning",
  status: "ready",
  progress: 100,
  stage: null,
  etaSeconds: null,
  error: null,
  label: null,
  summary: null,
  topics: [],
  dateInFile: null,
  courseContent: true,
  thumbnailPath: `/materials/thumbnails/${id}`,
  filePath: `/materials/files/${id}`,
  ...extra,
});

describe("which folder a file goes in", () => {
  it("follows what kind of file it is", () => {
    expect(folderOf(material("a", { kind: "syllabus", helpLevel: "info" }))).toBe("info");
    expect(folderOf(material("b", { kind: "slides" }))).toBe("slides");
    expect(folderOf(material("c", { kind: "notes" }))).toBe("notes");
    expect(folderOf(material("d", { kind: "homework", helpLevel: "practice" }))).toBe("homework");
    expect(folderOf(material("e", { kind: "photo" }))).toBe("photo");
    expect(folderOf(material("f", { kind: "other" }))).toBe("other");
  });

  it("puts quizzes and answer keys in their own folders whatever their kind", () => {
    expect(folderOf(material("q", { kind: "other", helpLevel: "assessment" }))).toBe("quiz");
    expect(
      folderOf(material("k", { kind: "homework", restricted: true, helpLevel: "solution" }))
    ).toBe("solution");
    expect(folderOf(material("k2", { kind: "notes", helpLevel: "solution" }))).toBe("solution");
  });

  it("files other things by how Nudge helps with them", () => {
    expect(folderOf(material("p", { kind: "other", helpLevel: "practice" }))).toBe("homework");
    expect(folderOf(material("i", { kind: "other", helpLevel: "info" }))).toBe("info");
  });
});

describe("the folders", () => {
  const files = [
    material("Lecture 10", { kind: "slides" }),
    material("Lecture 2", { kind: "slides" }),
    material("HW 1", { kind: "homework", helpLevel: "practice" }),
    material("Broken", { kind: "slides", status: "failed", error: "Unreadable" }),
    material("New", { kind: "slides", status: "processing", progress: 40 }),
  ];

  it("shows only folders with something in them, in a fixed order, files in natural order", () => {
    const groups = groupMaterials(files);
    expect(groups.map((g) => g.folder.id)).toEqual(["slides", "homework"]);
    expect(groups[0].materials.map((m) => m.id)).toEqual(["Lecture 2", "Lecture 10", "New"]);
  });

  it("keeps files that failed out of the folders and lists them on their own", () => {
    expect(needsAttention(files).map((m) => m.id)).toEqual(["Broken"]);
  });

  it("sums up everything being read in one line", () => {
    expect(readingProgress(files)).toEqual({ reading: 1, total: 4, percent: 85 });
    expect(readingProgress([material("done")])).toBeNull();
  });

  it("puts files with pictures in front of the stack", () => {
    const covers = coverMaterials([
      material("plain", { thumbnailPath: null }),
      material("one"),
      material("two"),
    ]);
    expect(covers.map((m) => m.id)).toEqual(["plain", "two", "one"]); // last is nearest the glass
    expect(coverMaterials([material("solo")])).toHaveLength(1);
  });
});

describe("names and search", () => {
  it("reads names like a person wrote them", () => {
    expect(materialName("Lecture_07_Callbacks.pdf")).toBe("Lecture 07 Callbacks");
    expect(materialName("office-hours.html")).toBe("office-hours");
    expect(fileCount(1)).toBe("1 file");
    expect(fileCount(30)).toBe("30 files");
  });

  it("finds files when every word matches", () => {
    const files = [
      material("Lecture_07_Callbacks"),
      material("Lecture 8 Routes"),
      material("HW 1"),
    ];
    expect(searchMaterials(files, "lecture call").map((m) => m.id)).toEqual([
      "Lecture_07_Callbacks",
    ]);
    expect(searchMaterials(files, "  ")).toHaveLength(3);
    expect(searchMaterials(files, "quiz")).toHaveLength(0);
  });
});

describe("just added", () => {
  const files = [
    material("old"),
    material("new slides", { kind: "slides" }),
    material("quiz", { kind: "other", helpLevel: "assessment" }),
    material("reading", { status: "processing", progress: 40 }),
    material("broken", { status: "failed", error: "Unreadable" }),
  ];
  const recentIds = new Set(["new slides", "quiz", "reading", "broken"]);

  it("shows what was just added, plus anything still being read or failed, failed first", () => {
    expect(recentMaterials(files, recentIds).map((m) => m.id)).toEqual([
      "broken",
      "reading",
      "new slides",
      "quiz",
    ]);
    // something still being read shows even if it wasn't added on this visit
    expect(recentMaterials(files, new Set()).map((m) => m.id)).toEqual(["broken", "reading"]);
  });

  it("sums it up in one line", () => {
    const summary = summarizeRecent(recentMaterials(files, recentIds));
    expect(summary).toEqual({ total: 4, reading: 1, failed: 1, percent: 80 });
    expect(recentHeadline(summary)).toBe("Reading 1 of 4");
    expect(recentHeadline(summarizeRecent([], 2), 2)).toBe("Uploading 2…");
    expect(recentHeadline(summarizeRecent([files[4]]))).toBe("1 couldn't be read");
    expect(recentHeadline(summarizeRecent([files[1], files[2]]))).toBe("Both are in their folders");
    expect(recentHeadline(summarizeRecent([files[1]]))).toBe("In its folder");
    expect(recentHeadline(summarizeRecent([files[0], files[1], files[2]]))).toBe(
      "All 3 are in their folders"
    );
  });

  it("marks the folders new files went into", () => {
    expect(newPerFolder(files, recentIds)).toEqual({ slides: 1, quiz: 1 });
  });
});
