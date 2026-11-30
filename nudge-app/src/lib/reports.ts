/** Words for the teacher's Reports inbox. */
import type { FlagReason, Report } from "@api";

export const REASON_LABELS: Record<FlagReason, string> = {
  "wrong answer": "Wrong answer",
  "gave away answer": "Gave away the answer",
  other: "Something else",
};

/** Each reason once, most reported first: "Wrong answer · Gave away the answer". */
export function reasonSummary(report: Pick<Report, "reasons">) {
  const counts = new Map<FlagReason, number>();
  for (const { reason } of report.reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason]) => REASON_LABELS[reason])
    .join(" · ");
}

/** "67-272 · PS 4 · Q2", or just the course when the chat has no topic. */
export function reportTitle(report: Pick<Report, "courseCode" | "topic">) {
  return report.topic ? `${report.courseCode} · ${report.topic}` : report.courseCode;
}

/** "2 students reported this" style count. */
export function reportCount(count: number) {
  return count === 1 ? "1 report" : `${count} reports`;
}
