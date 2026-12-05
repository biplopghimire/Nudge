import { carouselOrder, courseLook, HUES } from "../course-look";

describe("how a course card looks", () => {
  it("picks an icon from the department", () => {
    expect(courseLook("15-122").icon).toBe("code");
    expect(courseLook("21-241").icon).toBe("function");
    expect(courseLook("09-105").icon).toBe("flask");
    expect(courseLook("99-999").icon).toBe("book");
    expect(courseLook("CS 101").icon).toBe("book");
  });

  it("keeps the same hue for the same course every time", () => {
    expect(courseLook("15-122").hue).toBe(courseLook("15-122").hue);
    expect(courseLook(" 15-122 ").hue).toBe(courseLook("15-122").hue);
    expect(HUES).toContain(courseLook("67-272").hue);
  });
});

describe("the carousel's order", () => {
  const ids = (order: { courses: { id: string }[]; start: number }) => ({
    ids: order.courses.map((c) => c.id),
    start: order.start,
  });

  it("puts the course with work due soonest in the middle of three", () => {
    const courses = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(ids(carouselOrder(courses, "c"))).toEqual({ ids: ["a", "c", "b"], start: 1 });
    expect(ids(carouselOrder(courses, "a"))).toEqual({ ids: ["b", "a", "c"], start: 1 });
  });

  it("starts on the due course first of two, and in the middle of more", () => {
    expect(ids(carouselOrder([{ id: "a" }, { id: "b" }], "b"))).toEqual({
      ids: ["b", "a"],
      start: 0,
    });
    const five = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    expect(ids(carouselOrder(five, "e"))).toEqual({ ids: ["a", "b", "e", "c", "d"], start: 2 });
  });

  it("leaves the order alone when nothing is due", () => {
    const courses = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(carouselOrder(courses, undefined)).toEqual({ courses, start: 0 });
    expect(carouselOrder(courses, "gone")).toEqual({ courses, start: 0 });
  });
});
