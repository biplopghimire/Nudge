import { canvasSubtitle, nudgeCourseCode } from "../canvas-connect";

describe("nudgeCourseCode", () => {
  it("writes CMU course numbers the Nudge way", () => {
    expect(nudgeCourseCode("67272")).toBe("67-272");
    expect(nudgeCourseCode("95422-A")).toBe("95-422");
    expect(nudgeCourseCode("67-443")).toBe("67-443");
  });

  it("leaves other codes alone", () => {
    expect(nudgeCourseCode(" Career Launch ")).toBe("Career Launch");
  });
});

describe("canvasSubtitle", () => {
  it("shows the term and Nudge's role in the course", () => {
    expect(
      canvasSubtitle({ id: "1", name: "x", courseCode: "1", term: "Fall 2026", role: "ta" })
    ).toBe("Fall 2026 · TA");
    expect(canvasSubtitle({ id: "1", name: "x", courseCode: "1", term: null, role: null })).toBe(
      ""
    );
  });
});
