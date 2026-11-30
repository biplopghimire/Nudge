import { render, screen } from "@testing-library/react-native";

import { NudgeMarkPop } from "../nudge-avatar";

// A stand-in for Reanimated: views render as plain views and each entering builder remembers its name, so
// the test can see which animation every view gets. jest.mock factories have to require what they use.
jest.mock("react-native-reanimated", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  const builder = (name: string) => {
    const chain: Record<string, unknown> = { name };
    for (const step of ["delay", "springify", "damping", "stiffness", "duration"]) chain[step] = () => chain;
    return chain;
  };
  const noop = () => ({});
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (component: unknown) => component },
    Easing: { inOut: noop },
    FadeIn: builder("FadeIn"),
    ZoomIn: builder("ZoomIn"),
    cancelAnimation: noop,
    useAnimatedProps: noop,
    useAnimatedStyle: noop,
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    withDelay: noop,
    withRepeat: noop,
    withSequence: noop,
    withSpring: noop,
    withTiming: noop,
  };
});

jest.mock("@/lib/motion", () => ({
  springs: { bouncy: { damping: 13, stiffness: 190 } },
  timings: { base: { duration: 260 } },
}));

/** Every builder name applied to a view's entering animation and to those of its ancestors. */
function enteringChain(testID: string) {
  const names: string[] = [];
  let node: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId(testID);
  while (node) {
    const entering = node.props.entering;
    if (entering) names.push(entering.name);
    node = node.parent;
  }
  return names.join(" ");
}

describe("NudgeMarkPop", () => {
  it("zooms the tile but never scales the axolotl artwork (#76)", async () => {
    await render(<NudgeMarkPop size={84} />);

    expect(enteringChain("nudge-mark-tile")).toMatch(/ZoomIn/);
    expect(enteringChain("nudge-mark-art")).toMatch(/FadeIn/);
    expect(enteringChain("nudge-mark-art")).not.toMatch(/Zoom/);
    expect(screen.getByLabelText("Nudge")).toBeTruthy();
  });
});
