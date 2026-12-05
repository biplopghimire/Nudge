import { fireEvent, render, screen } from "@testing-library/react-native";

import { CanvasProfileCard } from "../canvas-profile-card";

jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  return {
    Tappable: ({ children, scale, haptic, className, ...props }: any) => (
      <Pressable {...props}>{children}</Pressable>
    ),
  };
});
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/course/canvas-link-visual", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Text } = require("react-native");
  return {
    CanvasLinkVisual: ({ connected }: any) => <Text>{connected ? "linked" : "unlinked"}</Text>,
  };
});

describe("the Canvas card on Profile", () => {
  it("shows who Canvas is connected as, and opens setup", async () => {
    const onPress = jest.fn();
    await render(
      <CanvasProfileCard connected name="Prof. H" host="canvas.cmu.edu" onPress={onPress} />
    );
    expect(screen.getByText("linked")).toBeTruthy();
    expect(screen.getByText("Connected as Prof. H")).toBeTruthy();
    expect(screen.getByText("canvas.cmu.edu")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Manage Canvas"));
    expect(onPress).toHaveBeenCalled();
  });

  it("offers to connect when Canvas isn't connected", async () => {
    await render(<CanvasProfileCard connected={false} onPress={jest.fn()} />);
    expect(screen.getByText("unlinked")).toBeTruthy();
    expect(screen.getByText("Connect Canvas")).toBeTruthy();
    expect(screen.getByLabelText("Connect Canvas")).toBeTruthy();
  });
});
