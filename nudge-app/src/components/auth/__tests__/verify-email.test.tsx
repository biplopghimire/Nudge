import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import { VerifyEmail } from "../verify-email";

// Reanimated needs the native UI thread, and its own Jest mock doesn't load in this version.
jest.mock("react-native-reanimated", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View, Text } = require("react-native");
  const now = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, Text, createAnimatedComponent: (component: unknown) => component },
    FadeInDown: {},
    useSharedValue: (value: unknown) => ({ value, set: jest.fn() }),
    useAnimatedStyle: () => ({}),
    withRepeat: now,
    withSequence: now,
    withSpring: now,
    withTiming: now,
  };
});
jest.mock("@/lib/motion", () => ({ springs: {} }));
jest.mock("@/lib/haptics", () => ({
  haptics: { press: jest.fn(), tap: jest.fn(), error: jest.fn() },
}));
jest.mock("@/components/ui/tappable", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Tappable: require("react-native").Pressable,
}));
jest.mock("heroui-native", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require("react-native");
  const Button = ({ isDisabled, ...props }: { isDisabled?: boolean }) => (
    <Pressable accessibilityRole="button" disabled={isDisabled} {...props} />
  );
  Button.Label = Text;
  return { Button, Spinner: () => null };
});

async function setup(resendIn = 60) {
  const props = {
    onVerify: jest.fn().mockResolvedValue(undefined),
    onResend: jest.fn().mockResolvedValue(60),
    onBack: jest.fn(),
  };
  await render(<VerifyEmail email="sam@andrew.cmu.edu" resendIn={resendIn} {...props} />);
  return props;
}

const type = (code: string) => fireEvent.changeText(screen.getByLabelText(/^Email code/), code);

describe("VerifyEmail", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("says where the code went and sends it after the last digit", async () => {
    const { onVerify } = await setup();
    expect(screen.getByText("sam@andrew.cmu.edu")).toBeTruthy();
    await type("12345");
    expect(onVerify).not.toHaveBeenCalled();
    await type("123456");
    expect(onVerify).toHaveBeenCalledTimes(1);
    expect(onVerify).toHaveBeenCalledWith("123456");
  });

  it("shows why a code was refused and clears it", async () => {
    const { onVerify } = await setup();
    onVerify.mockRejectedValue(new ApiError(400, "wrong_code", "That code isn't right."));
    await type("123456");
    expect(await screen.findByText("That code isn't right.")).toBeTruthy();
    expect(screen.getByLabelText("Email code, 0 of 6 characters entered")).toBeTruthy();
  });

  it("keeps the code when the request never got through", async () => {
    const { onVerify } = await setup();
    onVerify.mockRejectedValueOnce(new ApiError(0, "offline", "Can't reach Nudge."));
    await type("123456");
    expect(await screen.findByText("Can't reach Nudge.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Verify"));
    expect(onVerify).toHaveBeenCalledTimes(2);
  });

  it("unlocks Resend after the wait, then starts it over", async () => {
    const { onResend } = await setup(60);
    await fireEvent.press(screen.getByText("Resend in 60s"));
    expect(onResend).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(60_000));
    await fireEvent.press(screen.getByText("Resend"));
    expect(onResend).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/We sent a new code/)).toBeTruthy();
    expect(screen.getByText("Resend in 60s")).toBeTruthy();
  });

  it("shows why a new code couldn't be sent", async () => {
    const { onResend } = await setup(0);
    onResend.mockRejectedValue(new Error("boom"));
    await fireEvent.press(screen.getByText("Resend"));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();
  });

  it("goes back to the form", async () => {
    const { onBack } = await setup();
    await fireEvent.press(screen.getByText("Back"));
    expect(onBack).toHaveBeenCalled();
  });
});
