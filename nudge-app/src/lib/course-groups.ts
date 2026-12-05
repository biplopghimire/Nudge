import type { Course, Semester } from "@api";

/** One course code in one semester, with every section the teacher runs of it ("67-272 · Sec 1, Sec 2"). */
export type CourseGroup = {
  key: string;
  code: string;
  /** The course's name, taken from its first section. */
  name: string;
  semester: string;
  isCurrent: boolean;
  sections: Course[];
};

const bySection = (a: Course, b: Course) =>
  a.section.localeCompare(b.section, undefined, { numeric: true });

/**
 * The sidebar's course list: current semester first, then past ones in the
 * order the API sends them, with sections of the same code folded together.
 * `query` keeps groups whose code, name, section or semester contains it.
 */
export function groupCourses(semesters: Semester[] | undefined, query = ""): CourseGroup[] {
  const needle = query.trim().toLowerCase();
  const ordered = [...(semesters ?? [])].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  const groups: CourseGroup[] = [];
  for (const semester of ordered) {
    const byCode = new Map<string, Course[]>();
    for (const course of semester.courses)
      byCode.set(course.code, [...(byCode.get(course.code) ?? []), course]);
    for (const [code, sections] of byCode) {
      const sorted = [...sections].sort(bySection);
      const haystack = [code, sorted[0].name, semester.name, ...sections.map((s) => s.section)]
        .join(" ")
        .toLowerCase();
      if (needle && !haystack.includes(needle)) continue;
      groups.push({
        key: `${semester.name}:${code}`,
        code,
        name: sorted[0].name,
        semester: semester.name,
        isCurrent: semester.isCurrent,
        sections: sorted,
      });
    }
  }
  return groups;
}

/** "Sec 1 · Sec 2" */
export const sectionsLabel = (group: CourseGroup) =>
  group.sections.map((s) => s.section).join(" · ");
