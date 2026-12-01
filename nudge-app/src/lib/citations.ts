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
 * In dark mode the same hues are thinner, so the dark glass shows through instead of a
 * bright light-mode pill.
 */
export function citationTint(level: Citation["helpLevel"], dark = false): [string, string] {
  switch (level) {
    case "practice":
      return dark
        ? ["rgba(240,189,110,0.3)", "rgba(200,140,60,0.16)"]
        : ["rgba(249,221,176,0.75)", "rgba(240,189,110,0.45)"];
    case "assessment":
      return dark
        ? ["rgba(220,120,110,0.3)", "rgba(180,80,75,0.16)"]
        : ["rgba(246,205,198,0.75)", "rgba(220,120,110,0.4)"];
    case "info":
      return dark
        ? ["rgba(147,210,193,0.28)", "rgba(90,170,150,0.14)"]
        : ["rgba(212,240,232,0.8)", "rgba(147,210,193,0.5)"];
    default:
      return dark
        ? ["rgba(170,214,204,0.24)", "rgba(110,170,158,0.12)"]
        : ["rgba(220,240,236,0.8)", "rgba(170,214,204,0.45)"];
  }
}
