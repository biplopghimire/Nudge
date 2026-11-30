import { render } from "@testing-library/react-native";

import { NudgeAvatar } from "../nudge-avatar";

// A stand-in for Reanimated that counts the looping and one-off animations the avatar starts. jest.mock
// factories may only use outside variables whose names start with "mock".
const mockWithRepeat = jest.fn();
const mockWithSequence = jest.fn();

jest.mock("react-native-reanimated", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  const builder = () => {
    const chain: Record<string, unknown> = {};
    for (const step of ["delay", "springify", "damping", "stiffness", "mass", "duration"]) chain[step] = () => chain;
    return chain;
  };
  const noop = () => ({});
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (component: unknown) => component },
    Easing: { inOut: noop, sin: noop },
    FadeIn: builder(),
    ZoomIn: builder(),
    cancelAnimation: noop,
    useAnimatedProps: noop,
    useAnimatedStyle: noop,
    useReducedMotion: () => false,
    useSharedValue: (value: number) => ({ value }),
    withDelay: noop,
    withRepeat: (...args: unknown[]) => mockWithRepeat(...args),
    withSequence: (...args: unknown[]) => mockWithSequence(...args),
    withSpring: noop,
    withTiming: noop,
  };
});

jest.mock("@/lib/motion", () => ({
  springs: { bouncy: { damping: 13, stiffness: 190, mass: 0.8 } },
}));

beforeEach(() => {
  mockWithRepeat.mockClear();
  mockWithSequence.mockClear();
});

describe("NudgeAvatar", () => {
  it("only blinks when still: no gill sway, breathing or hop", async () => {
    await render(<NudgeAvatar state="still" />);
    // One loop (the blink), whose sequence is the only one started.
    expect(mockWithRepeat).toHaveBeenCalledTimes(1);
    expect(mockWithSequence).toHaveBeenCalledTimes(1);
  });

  it("keeps swaying and breathing when idle", async () => {
    await render(<NudgeAvatar state="idle" />);
    expect(mockWithRepeat).toHaveBeenCalledTimes(3);
  });
});
