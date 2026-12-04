/**
 * Light or dark, chosen in the app: System follows the phone, Light and Dark override it.
 * The choice is applied app-wide at once (styles, native controls and `useColorScheme`) and
 * kept on the device, so it holds after the app is closed.
 */
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Uniwind } from "uniwind";

export type Appearance = "system" | "light" | "dark";

const KEY = "nudge.appearance";
const CHOICES: readonly Appearance[] = ["system", "light", "dark"];

let current: Appearance = "system";
let ready = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function apply(choice: Appearance) {
  current = choice;
  Uniwind.setTheme(choice);
  emit();
}

/** A stored value, or System when there is none or it is not one we know. */
export function parseAppearance(value: string | null | undefined): Appearance {
  return CHOICES.includes(value as Appearance) ? (value as Appearance) : "system";
}

/** Reads the saved choice and applies it. Call once at launch; it never throws. */
export async function loadAppearance(): Promise<void> {
  try {
    const saved = parseAppearance(await SecureStore.getItemAsync(KEY));
    if (saved !== "system") apply(saved);
  } catch {
    // Unreadable storage: keep following the phone.
  } finally {
    ready = true;
    emit();
  }
}

/** Switches the whole app now and remembers the choice. */
export function setAppearance(choice: Appearance): void {
  if (choice === current) return;
  apply(choice);
  SecureStore.setItemAsync(KEY, choice).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current choice, updating when it changes. */
export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current);
}

/** False until the saved choice has been read, so the app can wait rather than flash. */
export function useAppearanceReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready);
}
