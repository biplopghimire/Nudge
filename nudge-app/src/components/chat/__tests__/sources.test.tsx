import type { Citation } from "@api";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { Sources } from "../sources";

// Plain stand-ins for Reanimated: the animations don't run, only what the stack asks for.
jest.mock("react-native-reanimated", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { View } = require("react-native");
  const fade = { delay: () => fade, duration: () => fade };
  return {
    __esModule: true,
    default: { View },
    Easing: { out: () => () => 0, cubic: () => 0 },
    Extrapolation: { CLAMP: "clamp" },
    FadeIn: fade,
    interpolate: () => 0,
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: number) => ({ value, set: jest.fn() }),
    withTiming: () => 0,
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnRN: jest.fn() }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  function Tappable({ children, ...props }: any) {
    return <Pressable {...props}>{children}</Pressable>;
  }
  return { Tappable };
});
jest.mock("heroui-native", () => ({ Spinner: () => null, useToast: () => ({ toast: { show: jest.fn() } }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("@/lib/api", () => ({ api: {}, ApiError: class extends Error {} }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn(), error: jest.fn() } }));

const cite = (page: number): Citation => ({
  materialId: "m1",
  title: "Lecture 6",
  page,
  kind: "slides",
  helpLevel: null,
  thumbnailPath: null,
});

describe("Sources", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("asks the feed to show the open stack once, with its full height", async () => {
    const onOpen = jest.fn();
    await render(<Sources citations={[cite(1), cite(2), cite(3)]} viewerRole="student" onOpen={onOpen} />);
    expect(onOpen).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText("3 sources. Show them"));
    await act(async () => {
      jest.runOnlyPendingTimers();
    });

    // Three 34pt pills, 8pt between them, then 8pt and the 30pt "Less".
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(3 * 34 + 2 * 8 + 8 + 30);
  });

  it("says how much shorter the reply gets as it folds back", async () => {
    const onFold = jest.fn();
    await render(<Sources citations={[cite(1), cite(2), cite(3)]} viewerRole="student" onFold={onFold} />);
    await fireEvent.press(screen.getByLabelText("3 sources. Show them"));
    expect(onFold).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText("Fold the sources back"));
    // From the open stack (156) back to the closed one: a pill and two peeking sheets (44).
    expect(onFold).toHaveBeenCalledWith(156 - 44);
  });

  it("doesn't ask to scroll for a single source", async () => {
    const onOpen = jest.fn();
    await render(<Sources citations={[cite(1)]} viewerRole="student" onOpen={onOpen} />);
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    expect(onOpen).not.toHaveBeenCalled();
  });
});
