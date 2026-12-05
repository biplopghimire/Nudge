import { courseLook, HUE_COLORS, HUES } from "../course-look";

describe("how a course looks", () => {
  it("picks an icon from the department", () => {
    expect(courseLook("67-272").icon).toBe("code");
    expect(courseLook("15-122").icon).toBe("code");
    expect(courseLook("21-241").icon).toBe("function");
    expect(courseLook("09-105").icon).toBe("flask");
    expect(courseLook("99-999").icon).toBe("book");
    expect(courseLook("CS 101").icon).toBe("book");
  });

  it("keeps the same colour for the same course every time", () => {
    expect(courseLook("15-122").hue).toBe(courseLook("15-122").hue);
    expect(courseLook(" 15-122 ").hue).toBe(courseLook("15-122").hue);
    expect(HUES).toContain(courseLook("67-272").hue);
    expect(courseLook("67-272").color).toBe(HUE_COLORS[courseLook("67-272").hue]);
  });
});
