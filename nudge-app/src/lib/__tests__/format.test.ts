import {
  dayGroup,
  dueLabel,
  fileSize,
  hasManyClasses,
  initials,
  readableMath,
  relativeTime,
  splitRunOnLists,
  topicMaterialSubtitle,
  trendingSubtitle,
} from "../format";

// Wednesday, November 5, 2025, 10:00 local time.
const NOW = new Date(2025, 10, 5, 10, 0);
const at = (days: number, hours = 10, minutes = 0) =>
  new Date(2025, 10, 5 + days, hours, minutes).toISOString();

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("dueLabel", () => {
  it("says today and tomorrow", () => {
    expect(dueLabel(at(0, 23, 59))).toBe("Due today");
    expect(dueLabel(at(1, 0, 1))).toBe("Due tomorrow");
  });

  it("names the weekday within the next week", () => {
    expect(dueLabel(at(2))).toBe("Due Friday");
    expect(dueLabel(at(6))).toBe("Due Tuesday");
  });

  it("gives the date a week or more out, and for past due dates", () => {
    expect(dueLabel(at(7))).toBe("Due Nov 12");
    expect(dueLabel(at(-3))).toBe("Due Nov 2");
  });
});

describe("relativeTime", () => {
  it("counts minutes, then hours earlier today", () => {
    expect(relativeTime(new Date(NOW.getTime() - 20_000).toISOString())).toBe("now");
    expect(relativeTime(at(0, 9, 59))).toBe("1m ago");
    expect(relativeTime(at(0, 9, 15))).toBe("45m ago");
    expect(relativeTime(at(0, 7))).toBe("3h ago");
  });

  it("uses the weekday for the past week and the date before that", () => {
    expect(relativeTime(at(-1, 23))).toBe("Tue");
    expect(relativeTime(at(-6))).toBe("Thu");
    expect(relativeTime(at(-7))).toBe("Oct 29");
  });
});

describe("dayGroup", () => {
  it("groups chats by how long ago they were", () => {
    expect(dayGroup(at(0, 0, 5))).toBe("Today");
    expect(dayGroup(at(-1))).toBe("This week");
    expect(dayGroup(at(-6))).toBe("This week");
    expect(dayGroup(at(-7))).toBe("Earlier");
  });
});

describe("fileSize", () => {
  it("picks bytes, KB or MB", () => {
    expect(fileSize(512)).toBe("512 B");
    expect(fileSize(1024)).toBe("1 KB");
    expect(fileSize(250_000)).toBe("244 KB");
    expect(fileSize(5 * 1024 * 1024 + 300_000)).toBe("5.3 MB");
  });
});

describe("initials", () => {
  it("takes the first letter, capitalized", () => {
    expect(initials("  ada lovelace")).toBe("A");
  });

  it("falls back to ? for an empty name", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("readableMath", () => {
  it("turns common LaTeX into Unicode", () => {
    expect(readableMath("Solve $x^2 + \\frac{a}{b} \\le \\pi$ now")).toBe(
      "Solve x² + (a)/(b) ≤ π now"
    );
    expect(readableMath("$$\\int_0^1 \\sqrt{x} \\, dx$$")).toBe("∫_0¹ √(x)   dx");
  });

  it("keeps exponents it has no superscript for", () => {
    expect(readableMath("$e^{9}$")).toBe("e^9");
  });

  it("leaves text without math alone", () => {
    expect(readableMath("Costs 5 dollars")).toBe("Costs 5 dollars");
  });
});

describe("splitRunOnLists", () => {
  it("puts numbered steps that ran together on their own lines", () => {
    expect(splitRunOnLists("To get G(s): 1. Form (sI - A). 2. Invert it. 3. Multiply by B.")).toBe(
      "To get G(s):\n\n1. Form (sI - A).\n2. Invert it.\n3. Multiply by B."
    );
  });

  it("splits a line that starts the run, and counts on from its number", () => {
    expect(splitRunOnLists("1. Form it 2) Invert it")).toBe("1. Form it\n2) Invert it");
    expect(splitRunOnLists("Next:\n3. Multiply 4. Add")).toBe("Next:\n3. Multiply\n4. Add");
  });

  it("leaves real lists, lone numbers and code alone", () => {
    const list = "1. Form it\n2. Invert it";
    expect(splitRunOnLists(list)).toBe(list);
    expect(splitRunOnLists("Step 1. is the hard one, then 3. later")).toBe(
      "Step 1. is the hard one, then 3. later"
    );
    expect(splitRunOnLists("Version 1.5 and 2.0")).toBe("Version 1.5 and 2.0");
    const code = "```\nx = 1. 2. 3.\n```\nafter 1. a 2. b";
    expect(splitRunOnLists(code)).toBe("```\nx = 1. 2. 3.\n```\nafter\n\n1. a\n2. b");
  });
});

describe("trendingSubtitle", () => {
  const topic = (studentCount: number) => ({
    id: "t1",
    courseId: "c1",
    courseCode: "67-272",
    section: "Sec 2",
    title: "Substitution in PS 4",
    studentCount,
  });

  it("says how many students asked", () => {
    expect(trendingSubtitle(topic(12), false)).toBe("12 students asked");
  });

  it("names the class and section when the teacher has more than one", () => {
    expect(trendingSubtitle(topic(7), true)).toBe("7 students asked · 67-272 · Sec 2");
  });
});

describe("hasManyClasses", () => {
  const course = (section: string) => ({
    id: section,
    code: "67-272",
    name: "Application Design and Development",
    section,
    semester: "Fall 2026",
    teacherName: "Prof. H",
    studentCount: 30,
    materialCount: 8,
  });
  const semesters = (current: string[]) => ({
    semesters: [
      { name: "Fall 2026", isCurrent: true, courses: current.map(course) },
      { name: "Spring 2026", isCurrent: false, courses: [course("Sec 1"), course("Sec 2")] },
    ],
  });

  it("is true for two sections this semester", () => {
    expect(hasManyClasses(semesters(["Sec 1", "Sec 2"]))).toBe(true);
  });

  it("ignores past semesters and courses that haven't loaded", () => {
    expect(hasManyClasses(semesters(["Sec 1"]))).toBe(false);
    expect(hasManyClasses(undefined)).toBe(false);
  });
});

describe("topicMaterialSubtitle", () => {
  const material = {
    id: "m1",
    title: "Lecture 6",
    kind: "slides" as const,
    pages: [4],
    citationCount: 3,
  };

  it("gives the kind, pages and how often Nudge cited it", () => {
    expect(topicMaterialSubtitle(material)).toBe("Slides · page 4 · cited 3 times");
    expect(topicMaterialSubtitle({ ...material, pages: [4, 5], citationCount: 1 })).toBe(
      "Slides · pages 4, 5 · cited once"
    );
  });

  it("leaves out what it doesn't know", () => {
    expect(
      topicMaterialSubtitle({ ...material, kind: "homework", pages: [], citationCount: 0 })
    ).toBe("Homework");
  });
});
