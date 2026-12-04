import { fireEvent, render, screen } from "@testing-library/react-native";

import type { PendingCanvasImport } from "@/lib/canvas-import";

import { CanvasStartCard } from "../canvas-start-card";

jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  return {
    Tappable: ({ children, scale, haptic, className, ...props }: any) => (
      <Pressable {...props}>{children}</Pressable>
    ),
  };
});
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { __esModule: true, default: { View }, FadeOut: { duration: () => undefined } };
});
jest.mock("@/lib/motion", () => ({ enterUp: () => undefined }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/brand/canvas-logo", () => ({ CanvasTile: () => null }));
jest.mock("@/components/course/canvas-link-visual", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Text } = require("react-native");
  return {
    CanvasLinkVisual: ({ connected }: any) => <Text>{connected ? "linked" : "unlinked"}</Text>,
  };
});
jest.mock("heroui-native", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable, Text } = require("react-native");
  return {
    Spinner: () => <Text>Loading</Text>,
    Button: Object.assign(
      ({ children, onPress, isDisabled }: any) => (
        <Pressable accessibilityRole="button" disabled={isDisabled} onPress={onPress}>
          {children}
        </Pressable>
      ),
      { Label: ({ children }: any) => <Text>{children}</Text> }
    ),
  };
});

const picked = {
  course: {
    id: "1001",
    name: "Application Design",
    courseCode: "67272",
    term: "Fall 2026",
    role: "teacher",
  },
  summary: "Syllabus, 12 files and 6 deadlines",
  request: { autoSync: true },
} as unknown as PendingCanvasImport;

async function setup(props: Partial<Parameters<typeof CanvasStartCard>[0]> = {}) {
  const handlers = { onStart: jest.fn(), onEdit: jest.fn(), onRemove: jest.fn() };
  await render(
    <CanvasStartCard
      connected={false}
      picked={null}
      busy={false}
      importing={false}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

describe("the Start from Canvas card", () => {
  it("offers to connect Canvas when it isn't connected yet", async () => {
    const { onStart } = await setup({ connected: false });
    expect(screen.getByText("Start from Canvas")).toBeTruthy();
    expect(screen.getByText("Bring in your syllabus, files and deadlines.")).toBeTruthy();
    expect(screen.getByText("unlinked")).toBeTruthy();
    await fireEvent.press(screen.getByText("Connect Canvas"));
    expect(onStart).toHaveBeenCalled();
  });

  it("goes straight to choosing a course once Canvas is connected", async () => {
    const { onStart } = await setup({ connected: true, canvasUser: "Prof. H" });
    expect(screen.getByText("Connected as Prof. H")).toBeTruthy();
    expect(screen.getByText("linked")).toBeTruthy();
    await fireEvent.press(screen.getByText("Choose a course"));
    expect(onStart).toHaveBeenCalled();
  });

  it("shows the picked course with Edit and remove", async () => {
    const { onEdit, onRemove } = await setup({ connected: true, picked });
    expect(screen.queryByText("Start from Canvas")).toBeNull();
    expect(screen.getByText("Application Design")).toBeTruthy();
    expect(screen.getByText("Syllabus, 12 files and 6 deadlines · Auto sync on")).toBeTruthy();
    await fireEvent.press(screen.getByText("Edit"));
    expect(onEdit).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Don't import from Canvas"));
    expect(onRemove).toHaveBeenCalled();
  });

  it("locks the picked course while the course is created and shows the import running", async () => {
    await setup({ connected: true, picked, busy: true, importing: true });
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.getByText("Loading")).toBeTruthy();
  });

  it("waits on the button while it checks whether Canvas is connected", async () => {
    const { onStart } = await setup({ connected: undefined });
    await fireEvent.press(screen.getByText("Connect Canvas"));
    expect(onStart).not.toHaveBeenCalled();
  });

  it("shrinks to one row once the teacher sets it up by hand", async () => {
    const { onStart } = await setup({ connected: true, canvasUser: "Prof. H", compact: true });
    expect(screen.queryByText("unlinked")).toBeNull();
    expect(screen.queryByText("linked")).toBeNull();
    expect(screen.getByText("Start from Canvas instead")).toBeTruthy();
    expect(screen.getByText("Connected as Prof. H")).toBeTruthy();
    await fireEvent.press(screen.getByText("Start from Canvas instead"));
    expect(onStart).toHaveBeenCalled();
  });
});
