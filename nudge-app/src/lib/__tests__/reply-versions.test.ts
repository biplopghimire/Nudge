import type { Message } from "@api";

import { groupReplies } from "../reply-versions";

const message = (id: string, role: Message["role"], retryOf: string | null = null): Message => ({
  id,
  threadId: "t1",
  role,
  content: id,
  attachment: null,
  citations: [],
  createdAt: "2026-10-04T15:20:00Z",
  flagged: false,
  retryOf,
});

describe("groupReplies", () => {
  it("folds every retry of a reply into one entry, oldest first", () => {
    const entries = groupReplies([
      message("q1", "student"),
      message("r1", "nudge"),
      message("r1b", "nudge", "r1"),
      message("r1c", "nudge", "r1"),
    ]);
    expect(entries.map((e) => e.id)).toEqual(["q1", "r1"]);
    const reply = entries[1];
    expect(reply.kind === "reply" && reply.versions.map((v) => v.id)).toEqual(["r1", "r1b", "r1c"]);
  });

  it("keeps replies to different questions apart", () => {
    const entries = groupReplies([
      message("q1", "student"),
      message("r1", "nudge"),
      message("q2", "student"),
      message("r2", "nudge"),
    ]);
    expect(entries.map((e) => e.kind)).toEqual(["message", "reply", "message", "reply"]);
  });
});
