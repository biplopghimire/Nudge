import { accessoryFor, homeMood } from "../axolotl-mood";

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
