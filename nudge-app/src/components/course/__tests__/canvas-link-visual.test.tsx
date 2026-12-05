import { fireEvent, render, screen } from "@testing-library/react-native";

import { CanvasLinkVisual } from "../canvas-link-visual";

// Reanimated's views become plain Views that keep their `entering` prop, so the test can see what zooms.
jest.mock("react-native-reanimated", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { View } = require("react-native");
  const fade = { duration: () => ({ delay: () => "fade" }) };
  const noop = () => ({});
  return {
    __esModule: true,
    default: { View },
    Easing: { out: noop, inOut: noop, quad: noop },
    FadeIn: fade,
    cancelAnimation: noop,
    useAnimatedStyle: noop,
    useDerivedValue: noop,
    useSharedValue: (value: number) => ({ value }),
    withDelay: noop,
    withRepeat: noop,
    withSpring: noop,
    withTiming: noop,
  };
});
jest.mock("@shopify/react-native-skia", () => {
  const none = () => null;
  const builder = {
    addCircle: () => builder,
    moveTo: () => builder,
    lineTo: () => builder,
    build: () => ({}),
  };
  return {
    BlurMask: none,
    Canvas: none,
    Circle: none,
    DashPathEffect: none,
    LinearGradient: none,
    Path: none,
    Skia: { PathBuilder: { Make: () => builder } },
    vec: () => ({}),
  };
});
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("uniwind", () => ({ useCSSVariable: () => undefined }));
jest.mock("@/components/brand/canvas-logo", () => ({ CANVAS_MARK: 1 }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/brand/nudge-avatar", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Text } = require("react-native");
  return { NudgeAvatar: () => <Text>axolotl</Text> };
});
jest.mock("@/lib/motion", () => ({ enterPop: () => "zoom", timings: { base: { duration: 260 } } }));

describe("the Nudge and Canvas picture", () => {
  it("zooms the tiles in but never the axolotl, so it isn't blurry on first load (#107)", async () => {
    await render(<CanvasLinkVisual connected={false} />);
    await fireEvent(screen.getByLabelText("Nudge isn't connected to Canvas yet"), "layout", {
      nativeEvent: { layout: { width: 320, height: 176 } },
    });

    // Every node, and the chain of views each piece of text sits inside.
    type Node = { props?: { entering?: unknown }; children?: (Node | string)[] | null };
    const nodes: Node[] = [];
    const textPaths = new Map<string, Node[]>();
    const walk = (node: Node | string, path: Node[]) => {
      if (typeof node === "string") return textPaths.set(node, path);
      nodes.push(node);
      for (const child of node.children ?? []) walk(child, [...path, node]);
    };
    walk(screen.toJSON() as Node, []);

    const zooms = (node: Node) => node.props?.entering === "zoom";
    expect(nodes.filter(zooms)).toHaveLength(2);
    const axolotl = textPaths.get("axolotl");
    expect(axolotl).toBeDefined();
    expect(axolotl!.some(zooms)).toBe(false);
  });
});
