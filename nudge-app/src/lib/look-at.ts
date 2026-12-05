/**
 * Where on screen the teacher just touched, so the axolotl can glance at it. The root layout
 * reports every touch, buttons or not; anything that wants to follow touches subscribes. Points are in window
 * coordinates (pageX, pageY).
 */
type Listener = (x: number, y: number) => void;

const listeners = new Set<Listener>();

export function reportPress(x: number, y: number) {
  listeners.forEach((listener) => listener(x, y));
}

export function onPress(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
