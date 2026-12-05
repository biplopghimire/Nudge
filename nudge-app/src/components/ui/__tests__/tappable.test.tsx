import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { Tappable } from "../tappable";

jest.mock("react-native-reanimated", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  return {
    __esModule: true,
    default: { createAnimatedComponent: () => Pressable },
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: number) => ({ value, set: jest.fn() }),
    // The target is enough to check which way the press went.
    withSpring: (to: number) => to,
  };
});
jest.mock("@/lib/motion", () => ({ pressScale: 0.965, springs: { snappy: {} } }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn(), press: jest.fn() } }));

describe("Tappable", () => {
  it("drives a press value it's given, so a child can follow the press (#105)", async () => {
    const pressed = { value: 0, set: jest.fn() };
    await render(
      <Tappable pressed={pressed as never} accessibilityLabel="card">
        <Text>Continue</Text>
      </Tappable>
    );
    await fireEvent(screen.getByLabelText("card"), "pressIn");
    expect(pressed.set).toHaveBeenLastCalledWith(1);
    await fireEvent(screen.getByLabelText("card"), "pressOut");
    expect(pressed.set).toHaveBeenLastCalledWith(0);
  });
});
