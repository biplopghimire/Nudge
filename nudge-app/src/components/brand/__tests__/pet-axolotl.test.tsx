import { act, renderHook } from "@testing-library/react-native";

import { useAxolotlPull } from "../pet-axolotl";

// Shared values as plain boxes, and timing that lands at once, so the hook runs without native modules.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useRef } = require("react");
  return {
    __esModule: true,
    default: {},
    Easing: { in: () => undefined, out: () => undefined, quad: undefined, cubic: undefined },
    SensorType: { ROTATION: 0 },
    useSharedValue: (initial: number) => {
      const box: { current: { value: number; set: (v: number) => void } | null } = useRef(null);
      if (!box.current) {
        const value = { value: initial, set: (v: number) => (value.value = v) };
        box.current = value;
      }
      return box.current;
    },
    withTiming: (to: number) => to,
  };
});
jest.mock("@/components/brand/nudge-avatar", () => ({ NudgeAvatar: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: {} }));
jest.mock("@/lib/motion", () => ({ springs: {} }));
jest.mock("@/lib/look-at", () => ({ onPress: () => () => undefined }));

const scrollTo = (y: number) => ({ nativeEvent: { contentOffset: { y } } });

describe("useAxolotlPull", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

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
