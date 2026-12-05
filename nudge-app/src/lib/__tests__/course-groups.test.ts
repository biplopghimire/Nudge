import type { Course, Semester } from "@api";

import { groupCourses, sectionsLabel } from "../course-groups";

const course = (id: string, code: string, section: string, semester = "Fall 2026"): Course => ({
  id,
  code,
  name: `Course ${code}`,
  section,
  semester,
  teacherName: "Prof. H",
  materialCount: 0,
  studentCount: 0,
});

const semesters: Semester[] = [
  {
    name: "Spring 2026",
    isCurrent: false,
    courses: [course("old", "67-250", "Sec 2", "Spring 2026")],
  },
  {
    name: "Fall 2026",
    isCurrent: true,
    courses: [
      course("b", "67-272", "Sec 10"),
      course("c", "15-213", "Sec A"),
      course("a", "67-272", "Sec 2"),
    ],
  },
];

describe("groupCourses", () => {
  it("puts the current semester first and folds sections of one code together", () => {
    const groups = groupCourses(semesters);
    expect(groups.map((g) => g.code)).toEqual(["67-272", "15-213", "67-250"]);
    expect(groups[0].sections.map((s) => s.id)).toEqual(["a", "b"]);
    expect(sectionsLabel(groups[0])).toBe("Sec 2 · Sec 10");
    expect(groups[2].isCurrent).toBe(false);
  });

  it("filters by code, section or semester, ignoring case and spaces", () => {
    expect(groupCourses(semesters, " 15-2 ").map((g) => g.code)).toEqual(["15-213"]);
    expect(groupCourses(semesters, "sec a").map((g) => g.code)).toEqual(["15-213"]);
    expect(groupCourses(semesters, "spring").map((g) => g.code)).toEqual(["67-250"]);
    expect(groupCourses(semesters, "zzz")).toEqual([]);
  });

  it("handles no data", () => {
    expect(groupCourses(undefined)).toEqual([]);
  });
});
