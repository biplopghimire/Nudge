/**
 * Which course section teacher Home shows. The sidebar, the section switcher and
 * the "Course created" screen all set it, so it lives outside any one screen.
 * In memory only: Home opens on the first current course after a restart.
 */
import { useSyncExternalStore } from "react";

let selected: string | undefined;
const listeners = new Set<() => void>();

export function selectCourse(courseId: string | undefined) {
  if (courseId === selected) return;
  selected = courseId;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => selected;

export const useSelectedCourse = () => useSyncExternalStore(subscribe, snapshot, snapshot);
