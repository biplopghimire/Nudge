import type { Material } from "@api";

import { chatSuggestions, GENERIC_SUGGESTIONS } from "../chat-suggestions";

const TODAY = "2026-12-05";

let nextId = 0;
const material = (fields: Partial<Material>): Material => ({
  id: `m${++nextId}`,
  courseId: "c1",
  title: "Lecture.pdf",
  kind: "slides",
  sizeBytes: 1000,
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
  thumbnailPath: null,
  filePath: null,
  ...fields,
});

describe("chatSuggestions", () => {
  it("names the latest lecture, a topic from another file, and the current assignment", () => {
    const materials = [
      material({ label: "Lecture 9", dateInFile: "2026-11-30", topics: ["u-substitution"] }),
      material({ label: "Lecture 10", dateInFile: "2026-12-02", topics: ["integration by parts"] }),
    ];
    expect(chatSuggestions({ materials, assignmentTitle: "Problem Set 4", today: TODAY })).toEqual([
      "Explain the main idea from Lecture 10",
      "Help me understand u-substitution",
      "I'm stuck on Problem Set 4. Can you give me a hint?",
    ]);
  });

  it("falls back to general questions when the class has nothing yet", () => {
    expect(chatSuggestions({ today: TODAY })).toEqual([...GENERIC_SUGGESTIONS]);
    expect(chatSuggestions({ materials: [], assignmentTitle: null, today: TODAY })).toEqual([
      ...GENERIC_SUGGESTIONS,
    ]);
  });

  it.each(["slides", "notes", "photo", "other"] as const)(
    "never uses a flyer, even one filed under %s",
    (kind) => {
      const lecture = material({ label: "Lecture 1", topics: ["MVC"] });
      const flyer = material({
        kind,
        label: "Innovation Challenge",
        topics: ["Prizes"],
        dateInFile: "2026-12-04",
        courseContent: false,
      });
      expect(chatSuggestions({ materials: [lecture, flyer], today: TODAY }).slice(0, 2)).toEqual([
        "Explain the main idea from Lecture 1",
        "Help me understand MVC",
      ]);
      expect(chatSuggestions({ materials: [flyer], today: TODAY })).toEqual([
        ...GENERIC_SUGGESTIONS,
      ]);
    }
  );

  it("uses class material whatever folder it's in", () => {
    const materials = [material({ kind: "photo", label: "Whiteboard, Nov 3" })];
    expect(chatSuggestions({ materials, today: TODAY })[0]).toBe(
      "Explain the main idea from Whiteboard, Nov 3"
    );
  });

  it("leaves out files that haven't been judged yet", () => {
    const materials = [material({ label: "Mystery", topics: ["Mystery"], courseContent: null })];
    expect(chatSuggestions({ materials, today: TODAY })).toEqual([...GENERIC_SUGGESTIONS]);
  });

  it("picks the topic from any of the other files, but not the lecture's own", () => {
    const materials = ["a", "b", "c"].map((topic) => material({ topics: [topic] }));
    const topics = [0, 0.49, 0.5, 0.99].map(
      (pick) => chatSuggestions({ materials, today: TODAY, pick })[1]
    );
    expect(topics).toEqual(["a", "a", "b", "b"].map((t) => `Help me understand ${t}`));
  });

  it("moves on from a dated lecture when files without a date are uploaded after it", () => {
    const first = material({ label: "Lecture 1", dateInFile: "2026-09-01" });
    const second = material({ label: "Lecture 2" });
    const older = material({ label: "Lecture 0", dateInFile: "2026-08-30" });
    const name = (materials: Material[]) => chatSuggestions({ materials, today: TODAY })[0];
    expect(name([first, second, older])).toBe("Explain the main idea from Lecture 2");
    expect(name([second, first, older])).toBe("Explain the main idea from Lecture 1");
  });

  it("ignores lectures dated after today", () => {
    const materials = [
      material({ label: "Lecture 10", dateInFile: "2026-12-02" }),
      material({ label: "Lecture 11", dateInFile: "2026-12-09" }),
    ];
    expect(chatSuggestions({ materials, today: TODAY })[0]).toBe(
      "Explain the main idea from Lecture 10"
    );
  });

  it("uses the last uploaded lecture when none has a date", () => {
    const materials = [material({ label: "Lecture 1" }), material({ label: "Lecture 2" })];
    expect(chatSuggestions({ materials, today: TODAY })[0]).toBe(
      "Explain the main idea from Lecture 2"
    );
  });

  it("only picks lectures and readings that have been read", () => {
    const materials = [
      material({ label: "Lecture 3" }),
      material({ label: "Homework 3", helpLevel: "practice" }),
      material({ label: "Syllabus", helpLevel: "info" }),
      material({ label: "Lecture 4", status: "processing" }),
    ];
    expect(chatSuggestions({ materials, today: TODAY })[0]).toBe(
      "Explain the main idea from Lecture 3"
    );
  });

  it("uses the file name without its extension when there's no label", () => {
    const materials = [material({ title: "Lecture 6 - Substitution.pdf" })];
    expect(chatSuggestions({ materials, today: TODAY })[0]).toBe(
      "Explain the main idea from Lecture 6 - Substitution"
    );
  });

  it("keeps the general question in a slot with no data", () => {
    const materials = [material({ label: "Lecture 2", topics: [] })];
    expect(chatSuggestions({ materials, assignmentTitle: "PS 1", today: TODAY })).toEqual([
      "Explain the main idea from Lecture 2",
      GENERIC_SUGGESTIONS[1],
      "I'm stuck on PS 1. Can you give me a hint?",
    ]);
  });

  it.each(["Quiz 3", "Midterm Exam", "Final", "Unit test 2"])(
    "doesn't offer a hint on %s",
    (assignmentTitle) => {
      expect(chatSuggestions({ assignmentTitle, today: TODAY })[2]).toBe(GENERIC_SUGGESTIONS[2]);
    }
  );

  it("keeps long names whole, since tapping a card sends its question", () => {
    const materials = [
      material({
        label: "Lecture 12",
        topics: ["the fundamental theorem of\ncalculus and its many applications"],
      }),
    ];
    const [, topic] = chatSuggestions({ materials, today: TODAY });
    expect(topic).toBe(
      "Help me understand the fundamental theorem of calculus and its many applications"
    );
  });
});
