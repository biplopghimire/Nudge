import type { ThreadSummary } from "@api";

import { courseChatGroups } from "../chat-history";

// Wednesday, November 5, 2025, 10:00 local time.
const NOW = new Date(2025, 10, 5, 10, 0);
const daysAgo = (days: number, hours = 9) => new Date(2025, 10, 5 - days, hours).toISOString();

const thread = (id: string, courseId: string, title: string, updatedAt: string): ThreadSummary => ({
  id,
  courseId,
  courseCode: courseId === "c1" ? "67-272" : "15-213",
  assignmentId: null,
  ownerRole: "student",
  title,
  updatedAt,
});

const threads = [
  thread("a", "c1", "Lecture 6 review", daysAgo(1)),
  thread("b", "c2", "Lab 3 setup", daysAgo(0, 8)),
  thread("c", "c1", "Problem 3", daysAgo(0)),
  thread("d", "c1", "Midterm prep", daysAgo(20)),
];

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("courseChatGroups", () => {
  it("keeps only the class's chats, newest first, by day", () => {
    const groups = courseChatGroups(threads, "c1");
    expect(groups.map(([label, list]) => [label, list.map((t) => t.id)])).toEqual([
      ["Today", ["c"]],
      ["This week", ["a"]],
      ["Earlier", ["d"]],
    ]);
  });

  it("filters by title, ignoring case and spaces", () => {
    const groups = courseChatGroups(threads, "c1", "  PROBLEM ");
    expect(groups).toEqual([["Today", [threads[2]]]]);
  });

  it("is empty without a class", () => {
    expect(courseChatGroups(threads, undefined)).toEqual([]);
  });
});
