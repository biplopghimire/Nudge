import { render, screen } from "@testing-library/react-native";

import { StatTiles } from "../profile";

// StatTiles only needs somewhere to draw: stub the animation wrapper and the
// native pieces the rest of profile.tsx pulls in.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { __esModule: true, default: { View } };
});
jest.mock("@/lib/motion", () => ({ enterRow: () => undefined }));
jest.mock("@/lib/appearance", () => ({ setAppearance: jest.fn(), useAppearance: () => "system" }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("heroui-native", () => ({ Switch: () => null }));
jest.mock("../icon", () => ({ Icon: () => null }));
jest.mock("../segmented", () => ({ Segmented: () => null }));
jest.mock("../tappable", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require("react-native");
  return { Tappable: Pressable };
});

describe("StatTiles", () => {
  it("keeps the neutral grey tile when no tone is given (the teacher Account tab)", async () => {
    await render(<StatTiles stats={[{ value: 4, label: "Courses" }]} />);
    const tile = screen.getByTestId("stat-neutral");
    expect(tile.props.className).toContain("bg-surface-secondary");
    expect(screen.getByText("4").props.className).toContain("text-foreground");
    expect(screen.getByText("Courses").props.className).toContain("text-muted");
  });

  it("tints each tile and its text with the tone's theme colours", async () => {
    await render(
      <StatTiles
        stats={[
          { value: 1, label: "Questions asked", tone: "mint" },
          { value: 2, label: "Problems worked on", tone: "sky" },
          { value: 3, label: "Photos checked", tone: "blush" },
        ]}
      />,
    );
    expect(screen.getByTestId("stat-mint").props.className).toContain("bg-mint-soft");
    expect(screen.getByTestId("stat-sky").props.className).toContain("bg-sky");
    expect(screen.getByTestId("stat-blush").props.className).toContain("bg-blush");
    expect(screen.getByText("1").props.className).toContain("text-mint-foreground");
    expect(screen.getByText("Problems worked on").props.className).toContain("text-sky-foreground");
    expect(screen.getByText("3").props.className).toContain("text-blush-foreground");
  });
});
