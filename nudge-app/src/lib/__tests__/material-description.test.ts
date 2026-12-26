import type { Material } from "@api";

import {
  changesFrom,
  draftOf,
  fileDate,
  isDescribed,
  parseFileDate,
  topicsFrom,
} from "../material-description";

const material = (extra: Partial<Material> = {}): Material => ({
  id: "m1",
  courseId: "c1",
  title: "scan0042.pdf",
  kind: "slides",
  sizeBytes: 10,
  restricted: false,
  helpLevel: "learning",
  status: "ready",
  progress: 100,
  stage: null,
  etaSeconds: null,
  error: null,
  label: "Lecture 10",
  summary: "Slides on augmented BSTs.",
  topics: ["Reduced values", "Range queries"],
  dateInFile: "2026-11-04",
  courseContent: true,
  thumbnailPath: null,
  filePath: null,
  ...extra,
});

describe("dates a teacher types", () => {
  it.each([
    ["Nov 4", "2026-11-04"],
    ["november 4th, 2025", "2025-11-04"],
    ["11/4", "2026-11-04"],
    ["11/4/27", "2027-11-04"],
    ["2026-1-9", "2026-01-09"],
    ["", ""],
  ])("reads %j", (text, expected) => {
    expect(parseFileDate(text, 2026)).toBe(expected);
  });

  it.each(["next tuesday", "Feb 30", "13/1", "Smarch 3"])("can't read %j", (text) => {
    expect(parseFileDate(text, 2026)).toBeNull();
  });

  it("shows a saved date the way people write it", () => {
    expect(fileDate("2026-11-04")).toBe("Nov 4, 2026");
    expect(fileDate(null)).toBeNull();
  });
});

describe("topics", () => {
  it("splits on commas and lines, drops blanks and repeats, keeps 8", () => {
    expect(topicsFrom("Reduced values,  range   queries\n\nreduced VALUES; Treaps")).toEqual([
      "Reduced values",
      "range queries",
      "Treaps",
    ]);
    expect(topicsFrom(Array.from({ length: 10 }, (_, i) => `t${i}`).join(","))).toHaveLength(8);
  });
});

describe("saving an edit", () => {
  it("sends nothing when nothing changed", () => {
    const file = material();
    expect(changesFrom(file, draftOf(file))).toEqual({ changes: {} });
  });

  it("sends only what changed, and clears emptied fields", () => {
    const file = material();
    const draft = {
      ...draftOf(file),
      label: " Lecture  10b ",
      summary: "",
      topics: "Reduced values",
    };
    expect(changesFrom(file, draft)).toEqual({
      changes: { label: "Lecture 10b", summary: null, topics: ["Reduced values"] },
    });
  });

  it("reads the date, using the saved year when none is typed", () => {
    const file = material();
    expect(changesFrom(file, { ...draftOf(file), date: "Nov 6" })).toEqual({
      changes: { dateInFile: "2026-11-06" },
    });
    expect(changesFrom(file, { ...draftOf(file), date: "" })).toEqual({
      changes: { dateInFile: null },
    });
    expect(changesFrom(file, { ...draftOf(file), date: "soon" })).toEqual({
      error: 'Try a date like "Nov 4" or "11/4/2026".',
    });
  });

  it("uses this year for a file without a date yet", () => {
    const file = material({ dateInFile: null });
    const today = new Date(2027, 0, 15);
    expect(changesFrom(file, { ...draftOf(file), date: "Jan 12" }, today)).toEqual({
      changes: { dateInFile: "2027-01-12" },
    });
  });

  it("knows when a file hasn't been described", () => {
    expect(isDescribed(material())).toBe(true);
    expect(
      isDescribed(material({ label: null, summary: null, topics: [], dateInFile: null }))
    ).toBe(false);
  });
});
