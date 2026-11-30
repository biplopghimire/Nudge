import type { Message } from "@api";

/** A chat entry: a question, or one Nudge reply with every version a retry made, oldest first. */
export type ChatEntry =
  | { kind: "message"; id: string; message: Message }
  | { kind: "reply"; id: string; versions: Message[] }; // id: the first version's id

/** The first version a reply was retried from, which every version of it shares. */
export function firstVersionId(message: Message): string {
  return message.retryOf ?? message.id;
}

/** Folds retried replies into one entry, so the chat shows one reply with a 1/2 switcher. */
export function groupReplies(messages: Message[]): ChatEntry[] {
  const entries: ChatEntry[] = [];
  const replies = new Map<string, Message[]>();
  for (const message of messages) {
    if (message.role !== "nudge") {
      entries.push({ kind: "message", id: message.id, message });
      continue;
    }
    const first = firstVersionId(message);
    const versions = replies.get(first);
    if (versions) {
      versions.push(message);
    } else {
      const fresh = [message];
      replies.set(first, fresh);
      entries.push({ kind: "reply", id: first, versions: fresh });
    }
  }
  return entries;
}
