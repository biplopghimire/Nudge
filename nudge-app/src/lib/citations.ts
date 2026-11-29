import type { Citation } from "@api";

/** Where in the file a source is: "Slide 4", "Page 3", "Photo". */
export function citationLabels(citation: Pick<Citation, "kind" | "page">) {
  if (citation.kind === "slides")
    return { where: citation.page ? `Slide ${citation.page}` : "Slides" };
  if (citation.kind === "photo") return { where: "Photo" };
  return { where: citation.page ? `Page ${citation.page}` : "Course file" };
}

/**
 * The glass tint of a source, the same family as its folder: mint for course info and
 * learning material, amber for homework, rose for quizzes. Soft, so the glass stays glass.
 */
export function citationTint(level: Citation["helpLevel"]): [string, string] {
  switch (level) {
    case "practice":
      return ["rgba(249,221,176,0.75)", "rgba(240,189,110,0.45)"];
    case "assessment":
      return ["rgba(246,205,198,0.75)", "rgba(220,120,110,0.4)"];
    case "info":
      return ["rgba(212,240,232,0.8)", "rgba(147,210,193,0.5)"];
    default:
      return ["rgba(220,240,236,0.8)", "rgba(170,214,204,0.45)"];
  }
}
