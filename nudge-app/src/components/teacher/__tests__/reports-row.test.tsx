import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { ReportsRow } from "../reports-row";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/tappable", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require("react-native");
  return { Tappable: Pressable };
});
jest.mock("@/lib/motion", () => ({ enterRow: () => undefined }));
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { __esModule: true, default: { View } };
});

beforeEach(() => jest.clearAllMocks());

describe("ReportsRow", () => {
  it("is hidden when nothing has been reported", async () => {
    await render(<ReportsRow reportCount={0} unread={0} />);
    expect(screen.queryByText("Reports")).toBeNull();
  });

  it("shows how many are unread and opens the inbox", async () => {
    await render(<ReportsRow reportCount={3} unread={2} />);
    expect(screen.getByText("2 new")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Reports, 2 unread"));
    expect(router.push).toHaveBeenCalledWith("/reports");
  });

  it("shows the total once every report has been opened", async () => {
    await render(<ReportsRow reportCount={3} unread={0} />);
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByLabelText("Reports")).toBeTruthy();
  });
});
