/**
 * Something a tab floats with the tab bar (Teacher Home's Ask Nudge). The bar gives it a layer
 * as wide as the screen and two pill-heights tall (the pill sits in the bottom one), and tells it
 * how wide the pill is, so it can sit above the pill or tuck in beside it. Keyed by the tab's
 * route name, so it shows only on that tab.
 */
import { type ReactNode, useEffect, useSyncExternalStore } from "react";

export type TabBarAccessory = (layout: { pillWidth: number }) => ReactNode;

// Replaced, never changed in place, so readers (and the React Compiler) see every change.
let accessories: Readonly<Record<string, TabBarAccessory>> = {};
const listeners = new Set<() => void>();

function set(route: string, node: TabBarAccessory | null) {
  const { [route]: _removed, ...rest } = accessories;
  accessories = node === null ? rest : { ...rest, [route]: node };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => accessories;

/** Floats `node` with the tab bar while the calling screen is mounted. */
export function useTabBarAccessory(route: string, node: TabBarAccessory | null) {
  useEffect(() => {
    set(route, node);
    return () => set(route, null);
  }, [route, node]);
}

/** What the tab bar shows above itself on `route`, if anything. */
export function useAccessoryFor(route: string | undefined) {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  return route ? (all[route] ?? null) : null;
}
