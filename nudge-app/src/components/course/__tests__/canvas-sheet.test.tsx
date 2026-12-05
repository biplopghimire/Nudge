import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { canvasConnectResume } from "@/lib/canvas-connect";

import { CanvasSheet, REOPEN_AFTER_SETUP_MS, SHEET_CLOSE_MS } from "../canvas-sheet";

jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  return {
    Tappable: ({ children, scale, haptic, className, ...props }: any) => (
      <Pressable {...props}>{children}</Pressable>
    ),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/brand/canvas-logo", () => ({ CanvasTile: () => null }));
// Runs the focus effect once on mount, the way returning to the screen does.
jest.mock("expo-router", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { useEffect } = require("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("heroui-native", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable, Text } = require("react-native");
  const Pass = ({ children }: any) => <>{children}</>;
  return {
    BottomSheet: Object.assign(({ isOpen, children }: any) => (isOpen ? <>{children}</> : null), {
      Portal: Pass,
      Overlay: () => null,
      Content: Pass,
    }),
    Spinner: () => null,
    Button: Object.assign(
      ({ children, onPress }: any) => (
        <Pressable accessibilityRole="button" onPress={onPress}>
          {children}
        </Pressable>
      ),
      { Label: ({ children }: any) => <Text>{children}</Text> }
    ),
  };
});

const mockConnection = { data: { connection: { connected: true } }, isPending: false };
const mockCourses = {
  data: {
    courses: [
      {
        id: "1001",
        name: "Application Design",
        courseCode: "67272",
        term: "Fall 2026",
        role: "teacher",
      },
    ],
  },
  isPending: false,
  error: null,
  refetch: jest.fn(),
};
jest.mock("@/lib/queries", () => ({
  useCanvasConnection: () => mockConnection,
  useCanvasCourses: () => mockCourses,
}));

describe("picking a Canvas course", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockConnection.data.connection.connected = true;
  });
  afterEach(() => jest.useRealTimers());

  it("closes the sheet first, then hands back the course once it's gone", async () => {
    const onOpenChange = jest.fn();
    const onPick = jest.fn();
    await render(<CanvasSheet isOpen onOpenChange={onOpenChange} onPick={onPick} />);

    await fireEvent.press(screen.getByText("Application Design"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onPick).not.toHaveBeenCalled(); // a screen opened mid-close can be dropped on iOS

    await act(() => jest.advanceTimersByTime(SHEET_CLOSE_MS));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "1001" }));
  });

  it("opens Canvas setup only after the sheet closes", async () => {
    mockConnection.data.connection.connected = false;
    const onOpenChange = jest.fn();
    await render(<CanvasSheet isOpen onOpenChange={onOpenChange} onPick={jest.fn()} />);

    await fireEvent.press(screen.getByText("Set up Canvas"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(router.push).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(SHEET_CLOSE_MS));
    expect(router.push).toHaveBeenCalledWith("/canvas/connect");
  });

  it("opens again after Canvas is connected from it, so the teacher can pick a course", async () => {
    canvasConnectResume.start();
    canvasConnectResume.connected();
    const onOpenChange = jest.fn();
    await render(<CanvasSheet isOpen={false} onOpenChange={onOpenChange} onPick={jest.fn()} />);

    expect(onOpenChange).not.toHaveBeenCalled(); // waits for the setup guide to slide away
    await act(() => jest.advanceTimersByTime(REOPEN_AFTER_SETUP_MS));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("stays closed when setup was closed without connecting", async () => {
    mockConnection.data.connection.connected = false;
    const onOpenChange = jest.fn();
    await render(<CanvasSheet isOpen onOpenChange={onOpenChange} onPick={jest.fn()} />);
    await fireEvent.press(screen.getByText("Set up Canvas")); // starts waiting for setup

    await render(<CanvasSheet isOpen={false} onOpenChange={onOpenChange} onPick={jest.fn()} />);
    await act(() => jest.advanceTimersByTime(REOPEN_AFTER_SETUP_MS));
    expect(onOpenChange).not.toHaveBeenCalledWith(true);
  });
});
