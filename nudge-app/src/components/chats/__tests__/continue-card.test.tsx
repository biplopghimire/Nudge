import { render, screen, within } from "@testing-library/react-native";

import { ContinueCard } from "../continue-card";

jest.mock("react-native-reanimated", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: { View },
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: number) => ({ value, set: jest.fn() }),
  };
});
// The card that shrinks while held.
jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { View } = require("react-native");
  return {
    Tappable: ({ children }: { children: React.ReactNode }) => (
      <View testID="card">{children}</View>
    ),
  };
});
jest.mock("@/components/brand/nudge-avatar", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Text } = require("react-native");
  return { NudgeAvatar: () => <Text>axolotl</Text> };
});
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/lib/motion", () => ({ enterUp: () => undefined }));
jest.mock("@/lib/course-look", () => ({ courseLook: () => ({ color: "#123456" }) }));
jest.mock("@/lib/format", () => ({ relativeTime: () => "2h ago" }));

const thread = {
  id: "t1",
  title: "Recursion help",
  courseCode: "67-272",
  updatedAt: "2026-12-05T10:00:00Z",
};

describe("the Continue card on Chats", () => {
  it("keeps the axolotl out of the card that shrinks, so it stays sharp while held (#105)", async () => {
    await render(<ContinueCard thread={thread as never} onPress={jest.fn()} />);
    const card = screen.getByTestId("card");
    expect(within(card).getByText("Recursion help")).toBeTruthy();
    expect(within(card).queryByText("axolotl")).toBeNull();
    expect(screen.getByText("axolotl")).toBeTruthy();
  });
});
