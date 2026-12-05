import { render, screen } from "@testing-library/react-native";

import Profile from "@/app/(student)/(tabs)/profile";
import { useStudentMe } from "@/lib/queries";

// Render the student Profile tab with the data hooks and native pieces stubbed.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { __esModule: true, default: { View } };
});
jest.mock("@/lib/motion", () => ({ enterRow: () => undefined }));
jest.mock("@/lib/appearance", () => ({ setAppearance: jest.fn(), useAppearance: () => "system" }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/lib/api", () => ({ api: { updateStudentNotifications: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { name: "Ada Lovelace", email: "ada@example.edu" }, signOut: jest.fn() }) }));
jest.mock("@/lib/queries", () => ({ keys: { studentMe: ["studentMe"] }, useStudentMe: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: jest.fn() }),
  useQueryClient: () => ({ getQueryData: jest.fn(), setQueryData: jest.fn() }),
}));
jest.mock("heroui-native", () => ({ Switch: () => null, Skeleton: () => null }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/segmented", () => ({ Segmented: () => null }));
jest.mock("@/components/ui/tappable", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require("react-native");
  return { Tappable: Pressable };
});
jest.mock("@/components/ui/screen", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text, View } = require("react-native");
  return { Screen: View, SectionLabel: Text };
});

const me = {
  stats: { questionsAsked: 12, problemsSolved: 5, photosChecked: 3 },
  notifications: { deadlineReminders: true, studyNudges: false },
};

beforeEach(() => jest.mocked(useStudentMe).mockReturnValue({ data: me } as never));

describe("Student Profile", () => {
  it("has no My courses section or Join a course link", async () => {
    await render(<Profile />);
    expect(screen.queryByText("My courses")).toBeNull();
    expect(screen.queryByText("Join a course")).toBeNull();
    expect(screen.getByText("Notifications")).toBeTruthy();
    expect(screen.getByText("Appearance")).toBeTruthy();
  });

  it("gives each stat tile its own colour", async () => {
    await render(<Profile />);
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByTestId("stat-mint")).toBeTruthy();
    expect(screen.getByTestId("stat-sky")).toBeTruthy();
    expect(screen.getByTestId("stat-blush")).toBeTruthy();
    expect(screen.queryByTestId("stat-neutral")).toBeNull();
  });
});
