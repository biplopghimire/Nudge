/** Small helpers for connecting Canvas and showing Canvas courses. */
import type { CanvasCourse } from "@api";

const ROLE_LABEL: Record<string, string> = {
  teacher: "Teacher",
  ta: "TA",
  designer: "Designer",
  student: "Student",
};

/** "67272" -> "67-272", the way Nudge writes course codes. Anything else is left alone. */
export function nudgeCourseCode(canvasCode: string): string {
  const match = canvasCode.match(/^(\d{2})-?(\d{3})/);
  return match ? `${match[1]}-${match[2]}` : canvasCode.trim();
}

export function canvasSubtitle(course: CanvasCourse): string {
  return [course.term, course.role ? (ROLE_LABEL[course.role] ?? course.role) : null]
    .filter(Boolean)
    .join(" · ");
}

/** "canvas.cmu.edu" or "https://canvas.cmu.edu/courses/1" -> "https://canvas.cmu.edu" */
export function canvasOrigin(address: string): string {
  const trimmed = address.trim().replace(/^https?:\/\//i, "");
  const host = trimmed.split(/[/?#]/)[0] || "canvas.cmu.edu";
  return `https://${host.toLowerCase()}`;
}

/** Where Canvas lets you make an access token. */
export function canvasSettingsUrl(address: string): string {
  return `${canvasOrigin(address)}/profile/settings`;
}

export function canvasHost(address: string): string {
  return canvasOrigin(address).replace("https://", "").split("/")[0];
}

let resume: "idle" | "waiting" | "connected" = "idle";

/**
 * Picks up where the teacher left off after connecting Canvas from the course picker. The
 * picker calls `start()` before opening the setup guide and the guide calls `connected()` once
 * the token works; `take()` then says, once, whether to show the picker again. Setup opened
 * anywhere else (Profile) never reopens a picker.
 */
export const canvasConnectResume = {
  start() {
    resume = "waiting";
  },
  connected() {
    if (resume === "waiting") resume = "connected";
  },
  take(): boolean {
    const reopen = resume === "connected";
    resume = "idle";
    return reopen;
  },
};

/** Canvas tokens look like "1234~" followed by a long run of letters and digits. */
export function looksLikeCanvasToken(token: string): boolean {
  return /^\d+~[A-Za-z0-9]{20,}$/.test(token.trim());
}
