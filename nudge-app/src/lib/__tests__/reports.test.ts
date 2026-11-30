import type { Report, ReportReason } from "@api";

import { reasonSummary, reportCount, reportTitle } from "../reports";

const reason = (r: ReportReason["reason"]): ReportReason => ({ reason: r, note: null, createdAt: "2026-10-04T15:20:00Z" });

describe("reasonSummary", () => {
  it("lists each reason once, most reported first", () => {
    const reasons = [reason("gave away answer"), reason("wrong answer"), reason("wrong answer")];
    expect(reasonSummary({ reasons })).toBe("Wrong answer · Gave away the answer");
  });

  it("names a single reason", () => {
    expect(reasonSummary({ reasons: [reason("other")] })).toBe("Something else");
  });
});

describe("reportTitle", () => {
  it("adds the topic after the course when there is one", () => {
    expect(reportTitle({ courseCode: "67-272", topic: "PS 4 · Q2" } as Report)).toBe("67-272 · PS 4 · Q2");
    expect(reportTitle({ courseCode: "67-272", topic: null } as Report)).toBe("67-272");
  });
});

describe("reportCount", () => {
  it("counts reports", () => {
    expect(reportCount(1)).toBe("1 report");
    expect(reportCount(3)).toBe("3 reports");
  });
});
