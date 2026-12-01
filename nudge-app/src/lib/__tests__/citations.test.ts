import { citationLabels, citationTint } from "../citations";

describe("a source under a reply", () => {
  it("says where in the file it is", () => {
    expect(citationLabels({ kind: "slides", page: 12 })).toEqual({ where: "Slide 12" });
    expect(citationLabels({ kind: "notes", page: 3 })).toEqual({ where: "Page 3" });
    expect(citationLabels({ kind: "photo", page: 1 })).toEqual({ where: "Photo" });
    expect(citationLabels({ kind: "slides", page: 0 })).toEqual({ where: "Slides" });
    expect(citationLabels({ kind: null, page: 0 })).toEqual({ where: "Course file" });
  });

  it("is tinted like its folder", () => {
    expect(citationTint("practice")[1]).toMatch(/240,189,110/); // amber, like Homework
    expect(citationTint("assessment")[1]).toMatch(/220,120,110/); // rose, like Quizzes
    expect(citationTint("learning")).toEqual(citationTint(null)); // mint by default
  });

  it("keeps its hue but turns to thin glass in dark mode", () => {
    expect(citationTint("practice", true)[0]).toMatch(/240,189,110/); // still amber
    expect(citationTint("assessment", true)[0]).toMatch(/220,120,110/); // still rose
    for (const level of ["practice", "assessment", "info", null] as const) {
      const alpha = (c: string) => Number(c.match(/([\d.]+)\)$/)?.[1]);
      expect(alpha(citationTint(level, true)[0])).toBeLessThan(alpha(citationTint(level)[0]));
    }
  });
});
