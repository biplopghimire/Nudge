import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import type { GestureResponderEvent } from "react-native";

import { haptics } from "@/lib/haptics";

import { PetAxolotl, useAxolotlLook, useAxolotlPull } from "../pet-axolotl";

// A stand-in for Reanimated: shared values are plain boxes, animations land on their final
// value at once, animated styles are computed on render, and the tilt sensor and its reaction
// are driven by the test (`mockTilt`).
let mockReduceMotion = false;
const mockReactions: { prepare: () => unknown; react: (value: unknown) => void }[] = [];
const mockTilt = { roll: 0, pitch: 0 };
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useRef } = require("react");
  const { View } = require("react-native");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const ease = () => undefined;
  return {
    __esModule: true,
    default: { View },
    Easing: { in: ease, out: ease, quad: undefined, cubic: undefined },
    SensorType: { ROTATION: 0 },
    useSharedValue: (initial: unknown) => {
      const box: { current: { value: unknown; set: (v: unknown) => void } | null } = useRef(null);
      if (!box.current) {
        const value = { value: initial, set: (v: unknown) => (value.value = v) };
        box.current = value;
      }
      return box.current;
    },
    useAnimatedSensor: () => ({
      sensor: {
        get value() {
          return { ...mockTilt };
        },
      },
    }),
    useAnimatedReaction: (prepare: () => unknown, react: (value: unknown) => void) => {
      mockReactions.push({ prepare, react });
    },
    useAnimatedStyle: (style: () => unknown) => style(),
    useReducedMotion: () => mockReduceMotion,
    withTiming: (to: number) => to,
    withSpring: (to: number) => to,
    withSequence: (...steps: number[]) => steps.at(-1),
  };
});
jest.mock("@/components/brand/nudge-avatar", () => ({ NudgeAvatar: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn(), success: jest.fn() } }));
jest.mock("@/lib/motion", () => ({ springs: {} }));
let mockPressAnywhere: ((x: number, y: number) => void) | null = null;
jest.mock("@/lib/look-at", () => ({
  onPress: (listener: (x: number, y: number) => void) => {
    mockPressAnywhere = listener;
    return () => (mockPressAnywhere = null);
  },
}));

const scrollTo = (y: number) => ({ nativeEvent: { contentOffset: { y } } });
const touch = (pageX: number, pageY: number) =>
  ({ nativeEvent: { pageX, pageY } }) as GestureResponderEvent;
/** Puts the axolotl's centre at (50, 50) on screen. */
const placeAt = (anchor: { current: unknown }) => {
  anchor.current = { measureInWindow: (done: (...box: number[]) => void) => done(0, 0, 100, 100) };
};
/** Runs every tilt reaction, as Reanimated would on a new sensor reading. */
const tilt = (roll: number, pitch: number) => {
  Object.assign(mockTilt, { roll, pitch });
  for (const { prepare, react } of mockReactions) react(prepare());
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockReduceMotion = false;
  mockReactions.length = 0;
  Object.assign(mockTilt, { roll: 0, pitch: 0 });
});
afterEach(() => jest.useRealTimers());

describe("PetAxolotl", () => {
  it("wiggles on a tap and spins on three quick taps", async () => {
    await render(<PetAxolotl size={76} state="idle" />);
    const nudge = screen.getByRole("button", { name: "Nudge" });

    await fireEvent.press(nudge);
    expect(haptics.tap).toHaveBeenCalledTimes(1);
    expect(haptics.success).not.toHaveBeenCalled();

    await fireEvent.press(nudge);
    await fireEvent.press(nudge);
    expect(haptics.success).toHaveBeenCalledTimes(1);
  });

  it("doesn't count taps that are far apart as a triple tap", async () => {
    await render(<PetAxolotl size={76} state="idle" />);
    const nudge = screen.getByRole("button", { name: "Nudge" });
    for (let i = 0; i < 3; i++) {
      await fireEvent.press(nudge);
      jest.advanceTimersByTime(800);
    }
    expect(haptics.tap).toHaveBeenCalledTimes(3);
    expect(haptics.success).not.toHaveBeenCalled();
  });

  it("stays put under Reduce Motion", async () => {
    mockReduceMotion = true;
    const { rerender } = await render(<PetAxolotl size={76} state="idle" swimKey="a" />);
    await fireEvent.press(screen.getByRole("button", { name: "Nudge" }));
    await rerender(<PetAxolotl size={76} state="idle" swimKey="b" />);
    expect(haptics.tap).not.toHaveBeenCalled();
  });

  it("swims across when its key changes, and stretches with the pull", async () => {
    const stretch = { value: 55 } as never;
    const { rerender } = await render(
      <PetAxolotl size={76} state="idle" swimKey="a" stretch={stretch} />
    );
    await rerender(<PetAxolotl size={76} state="idle" swimKey="b" stretch={stretch} />);
    expect(screen.getByRole("button", { name: "Nudge" })).toBeTruthy();
  });
});

describe("useAxolotlLook", () => {
  it("follows the phone's tilt from wherever it's held", async () => {
    const { result } = await renderHook(() => useAxolotlLook());
    const { look } = result.current;
    tilt(0.5, 0.5); // the first reading sets "straight ahead"
    expect(look.x.value).toBe(0);
    tilt(0.8, 0.2);
    expect(look.x.value).toBeGreaterThan(0);
    expect(look.y.value).toBeLessThan(0);
  });

  it("follows a finger held on it, then looks ahead again", async () => {
    const { result } = await renderHook(() => useAxolotlLook());
    const { look, handlers, anchor } = result.current;
    placeAt(anchor);

    handlers.onTouchStart(touch(200, 50));
    expect(look.x.value).toBe(1);
    handlers.onTouchMove(touch(50, -100));
    expect(look.x.value).toBe(0);
    expect(look.y.value).toBe(-1);
    tilt(1, 1); // tilting while touched is ignored
    expect(look.y.value).toBe(-1);

    handlers.onTouchEnd();
    expect(look.x.value).toBe(0);
    expect(look.y.value).toBe(0);

    handlers.onTouchStart(touch(-100, 50));
    expect(look.x.value).toBe(-1);
    handlers.onTouchCancel();
    expect(look.x.value).toBe(0);
  });

  it("glances at a press anywhere on the screen, then looks back", async () => {
    const { result } = await renderHook(() => useAxolotlLook());
    const { look, anchor } = result.current;
    placeAt(anchor);

    mockPressAnywhere?.(50, 400);
    expect(look.x.value).toBe(0);
    expect(look.y.value).toBe(1);
    jest.advanceTimersByTime(1300);
    expect(look.y.value).toBe(0);
  });

  it("keeps looking where it's held until released", async () => {
    const { result } = await renderHook(() => useAxolotlLook());
    const { look, anchor, hold, release } = result.current;
    placeAt(anchor);

    hold(-1, 0.5);
    mockPressAnywhere?.(400, 50);
    expect(look.x.value).toBe(-1);
    release();
    expect(look.x.value).toBe(0);
    release(); // releasing twice is harmless
    expect(look.x.value).toBe(0);
  });

  it("does nothing when turned off", async () => {
    const { result } = await renderHook(() => useAxolotlLook(false));
    const { look, handlers, anchor } = result.current;
    placeAt(anchor);
    tilt(0.5, 0.5);
    tilt(1, 1);
    handlers.onTouchStart(touch(200, 50));
    handlers.onTouchMove(touch(200, 50));
    expect(mockPressAnywhere).toBeNull();
    expect(look.x.value).toBe(0);
  });
});

describe("useAxolotlPull", () => {
  it("stretches only while the finger pulls, and lets go when it lifts", async () => {
    const { result } = await renderHook(() => useAxolotlPull(false));
    const { scrollHandlers, pull } = result.current;

    scrollHandlers.onScroll(scrollTo(-40));
    expect(pull.value).toBe(0); // not dragging yet: a bounce, not a pull

    scrollHandlers.onScrollBeginDrag();
    scrollHandlers.onScroll(scrollTo(-60));
    expect(pull.value).toBe(60);
    scrollHandlers.onScroll(scrollTo(30));
    expect(pull.value).toBe(0); // scrolled down, not pulled

    scrollHandlers.onScroll(scrollTo(-80));
    scrollHandlers.onScrollEndDrag();
    expect(pull.value).toBe(0);
    scrollHandlers.onScroll(scrollTo(-80)); // held open for the refresh
    expect(pull.value).toBe(0);
  });

  it("celebrates for a moment once a refresh finishes", async () => {
    const { result, rerender } = await renderHook(
      ({ refreshing }: { refreshing: boolean }) => useAxolotlPull(refreshing),
      { initialProps: { refreshing: false } }
    );
    expect(result.current.celebrating).toBe(false);

    await rerender({ refreshing: true });
    expect(result.current.celebrating).toBe(false);

    await rerender({ refreshing: false });
    expect(result.current.celebrating).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.celebrating).toBe(false);
  });
});
