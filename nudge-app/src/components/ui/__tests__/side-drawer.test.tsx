import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { type EdgeDrag, SideDrawer, useEdgeSwipe } from "../side-drawer";

type PanConfig = {
  hitSlop?: unknown;
  onActivate?: () => void;
  onUpdate?: (e: { translationX: number }) => void;
  onDeactivate?: (e: { translationX: number; velocityX: number; canceled: boolean }) => void;
};

// The last pan gesture each hook made, so the test can play a swipe through its callbacks.
let mockPans: PanConfig[] = [];
jest.mock("react-native-gesture-handler", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return {
    GestureDetector: ({ children }: { children: unknown }) => children,
    GestureHandlerRootView: View,
    usePanGesture: (config: PanConfig) => {
      mockPans.push(config);
      return config;
    },
  };
});
// Shared values as plain boxes; animations land on their final value at once.
jest.mock("react-native-reanimated", () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useRef } = require("react");
  const { View } = require("react-native");
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: number) => {
      const box: { current: { value: number; set: (v: number) => void } | null } = useRef(null);
      if (!box.current) {
        const value = { value: initial, set: (v: number) => (value.value = v) };
        box.current = value;
      }
      return box.current;
    },
    useAnimatedStyle: (style: () => unknown) => style(),
    withTiming: (to: number, _config?: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return to;
    },
  };
});
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
jest.mock("@/lib/motion", () => ({ timings: { base: {}, fast: {} } }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The default test window is 750 wide, so the drawer is 320 wide.
const PANEL = 320;
const lastPan = () => mockPans[mockPans.length - 1];
const swipe = (pan: PanConfig, translationX: number, velocityX = 0, canceled = false) => {
  pan.onUpdate?.({ translationX });
  pan.onDeactivate?.({ translationX, velocityX, canceled });
};

// The first render of a Modal can take over Jest's default 5s on a busy machine running the
// whole suite, which timed this file out now and then. Give it more room.
jest.setTimeout(20_000);

beforeEach(() => {
  mockPans = [];
});

describe("useEdgeSwipe", () => {
  it("only starts from the left edge", async () => {
    await renderHook(() => useEdgeSwipe(jest.fn()));
    expect(lastPan().hitSlop).toEqual({ left: 0, width: 24 });
  });

  it("follows the finger, and opens once pulled past a third of the way", async () => {
    const onOpen = jest.fn();
    const { result } = await renderHook(() => useEdgeSwipe(onOpen));

    await act(async () => lastPan().onActivate?.());
    expect(result.current.edgeDrag.dragging).toBe(true);
    await act(async () => lastPan().onUpdate?.({ translationX: PANEL / 2 }));
    expect(result.current.edgeDrag.progress.value).toBe(0.5);

    await act(async () => swipe(lastPan(), PANEL / 2));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(result.current.edgeDrag.dragging).toBe(false);
  });

  it("opens on a quick flick, even a short one", async () => {
    const onOpen = jest.fn();
    await renderHook(() => useEdgeSwipe(onOpen));
    await act(async () => swipe(lastPan(), 40, 900));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("slides back when let go early or cancelled", async () => {
    const onOpen = jest.fn();
    const { result } = await renderHook(() => useEdgeSwipe(onOpen));
    await act(async () => lastPan().onActivate?.());
    await act(async () => swipe(lastPan(), 60));
    await act(async () => swipe(lastPan(), PANEL, 900, true));
    expect(onOpen).not.toHaveBeenCalled();
    expect(result.current.edgeDrag.dragging).toBe(false);
  });

  it("never goes past fully open", async () => {
    const { result } = await renderHook(() => useEdgeSwipe(jest.fn()));
    await act(async () => lastPan().onUpdate?.({ translationX: PANEL * 2 }));
    expect(result.current.edgeDrag.progress.value).toBe(1);
  });
});

describe("SideDrawer", () => {
  const drawer = (props: { open: boolean; onClose?: () => void; edgeDrag?: EdgeDrag }) => (
    <SideDrawer onClose={jest.fn()} {...props}>
      <Text>Courses</Text>
    </SideDrawer>
  );

  it("shows its content only while open", async () => {
    const { rerender } = await render(drawer({ open: false }));
    expect(screen.queryByText("Courses")).toBeNull();
    await rerender(drawer({ open: true }));
    expect(screen.getByText("Courses")).toBeTruthy();
    await rerender(drawer({ open: false }));
    expect(screen.queryByText("Courses")).toBeNull();
  });

  it("appears as soon as an edge swipe starts pulling it out", async () => {
    const progress = { value: 0.3, set: jest.fn() } as never;
    await render(drawer({ open: false, edgeDrag: { progress, dragging: true } }));
    expect(screen.getByText("Courses")).toBeTruthy();
  });

  it("closes from the backdrop", async () => {
    const onClose = jest.fn();
    await render(drawer({ open: true, onClose }));
    await fireEvent.press(screen.getByLabelText("Close sidebar", { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalled();
  });

  it("closes when swiped left past a third, and springs back otherwise", async () => {
    const onClose = jest.fn();
    await render(drawer({ open: true, onClose }));
    const pan = lastPan();
    await act(async () => swipe(pan, -40));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => swipe(pan, -PANEL / 2));
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => swipe(pan, -20, -900));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
