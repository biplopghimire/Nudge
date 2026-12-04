import { accessoryFor, homeMood, studentMood } from "../axolotl-mood";

// Months are 0-based: new Date(2026, 3, …) is April.
const at = (month: number, hour: number) => new Date(2026, month, 15, hour, 30);

describe("what the axolotl wears", () => {
  it("wears a nightcap at night and holds a coffee in the morning, whatever the season", () => {
    expect(accessoryFor(at(3, 23))).toBe("nightcap");
    expect(accessoryFor(at(6, 2))).toBe("nightcap");
    expect(accessoryFor(at(0, 7))).toBe("coffee");
  });

  it("dresses for the season the rest of the day", () => {
    expect(accessoryFor(at(11, 14))).toBe("scarf");
    expect(accessoryFor(at(1, 14))).toBe("scarf");
    expect(accessoryFor(at(6, 14))).toBe("shades");
    expect(accessoryFor(at(3, 14))).toBeNull();
    expect(accessoryFor(at(9, 14))).toBeNull();
  });
});

describe("the axolotl's line on Teacher Home", () => {
  const calm = { unread: 0, processing: 0, noMaterials: false, isPast: false, now: at(3, 14) };

  it("leads with flagged answers, even on a past class, and taps through to them", () => {
    const mood = homeMood({ ...calm, unread: 2, isPast: true, processing: 1 });
    expect(mood).toEqual({
      state: "alert",
      tone: "alert",
      text: "2 flagged answers to check",
      action: "reports",
    });
    expect(homeMood({ ...calm, unread: 1 }).text).toBe("1 flagged answer to check");
  });

  it("naps through a past semester", () => {
    expect(homeMood({ ...calm, isPast: true }).state).toBe("sleepy");
  });

  it("puts its glasses on while files are read", () => {
    const mood = homeMood({ ...calm, processing: 3 });
    expect(mood.state).toBe("reading");
    expect(mood.text).toBe("Reading 3 new files…");
    expect(homeMood({ ...calm, processing: 1 }).text).toBe("Reading 1 new file…");
  });

  it("asks for files when there are none, and taps through to adding them", () => {
    expect(homeMood({ ...calm, noMaterials: true })).toEqual({
      state: "idle",
      tone: "alert",
      text: "I'm hungry! Feed me some files.",
      action: "add",
    });
  });

  it("is calm otherwise, dozing at night", () => {
    expect(homeMood(calm)).toEqual({
      state: "idle",
      tone: "calm",
      text: "All quiet. Nothing needs you.",
      action: null,
    });
    expect(homeMood({ ...calm, now: at(3, 8) }).text).toBe("Morning! All quiet so far.");
    expect(homeMood({ ...calm, now: at(3, 23) }).state).toBe("sleepy");
  });
});

describe("the axolotl's line on student Home", () => {
  const due = (days: number, now: Date) => ({
    id: "ps4",
    courseId: "c1",
    courseCode: "15-122",
    title: "Problem Set 4",
    shortTitle: "PS 4",
    dueAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59).toISOString(),
  });

  it("offers to start what's due next", () => {
    const now = at(3, 14);
    expect(studentMood({ upNext: due(1, now), hasCourses: true, now })).toEqual({
      state: "idle",
      tone: "calm",
      text: "PS 4 is due tomorrow. Want to start?",
      action: "start",
    });
  });

  it("turns pink when the work is due today", () => {
    const now = at(3, 14);
    const mood = studentMood({ upNext: due(0, now), hasCourses: true, now });
    expect(mood.tone).toBe("alert");
    expect(mood.text).toBe("PS 4 is due today. Let's start!");
  });

  it("is sleepy at night but still says what's next", () => {
    const now = at(3, 23);
    const mood = studentMood({ upNext: due(1, now), hasCourses: true, now });
    expect(mood.state).toBe("sleepy");
    expect(mood.action).toBe("start");
  });

  it("says when you're caught up, or how to start with no courses", () => {
    const now = at(3, 14);
    expect(studentMood({ upNext: null, hasCourses: true, now }).text).toBe("You're all caught up!");
    expect(studentMood({ upNext: null, hasCourses: false, now }).text).toBe(
      "Join a course and I'll help you study."
    );
  });
});
