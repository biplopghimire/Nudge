import type { ThreadSummary } from "@api";

import { dayGroup } from "@/lib/format";

/**
 * A student's chats in one class, newest first, in "Today" / "This week" /
 * "Earlier" sections, keeping only the ones whose title matches `query`.
 * The chat sidebar lists one class at a time so it matches the class shown in
 * the chat's header.
 */
export function courseChatGroups(
  threads: ThreadSummary[],
  courseId: string | undefined,
  query = "",
): [string, ThreadSummary[]][] {
  if (!courseId) return [];
  const q = query.trim().toLowerCase();
  const matches = threads
    .filter((t) => t.courseId === courseId)
    .filter((t) => !q || t.title.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const groups = new Map<string, ThreadSummary[]>();
  for (const thread of matches) {
    const group = dayGroup(thread.updatedAt);
    groups.set(group, [...(groups.get(group) ?? []), thread]);
  }
  return [...groups.entries()];
}
