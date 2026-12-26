import type { Material } from "@api";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { MaterialSheet } from "../material-sheet";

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
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn(), press: jest.fn() } }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/lib/config", () => ({ API_URL: "https://api.test" }));
jest.mock("expo-image", () => ({ Image: () => null }));
// The file row's animations need native modules; the sheet only borrows its time-left label.
jest.mock("@/components/course/material-row", () => ({ timeLeft: () => null }));
jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(),
  WebBrowserPresentationStyle: { PAGE_SHEET: "pageSheet" },
}));

// The sheet's scroll view needs native worklets; a plain ScrollView shows the same content.
jest.mock("@gorhom/bottom-sheet", () => ({
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  BottomSheetScrollView: require("react-native").ScrollView,
}));

// Plain stand-ins for the design system: the sheet shows its content while open, inputs are
// text inputs named by their label, and buttons are pressables.
jest.mock("heroui-native", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable, Text, TextInput, View } = require("react-native");
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const React = require("react");
  const LabelContext = React.createContext("");
  function Sheet({ isOpen, onOpenChange, children }: any) {
    return isOpen ? (
      <>
        <Pressable accessibilityLabel="Close sheet" onPress={() => onOpenChange(false)} />
        {children}
      </>
    ) : null;
  }
  const Pass = ({ children }: any) => <>{children}</>;
  function TextField({ children }: any) {
    const label = React.Children.toArray(children).find(
      (c: any) => c?.type?.displayName === "Label"
    );
    return (
      <LabelContext.Provider value={label?.props.children ?? ""}>
        <View>{children}</View>
      </LabelContext.Provider>
    );
  }
  const Label = ({ children }: any) => <Text>{children}</Text>;
  Label.displayName = "Label";
  function Input(props: any) {
    return <TextInput accessibilityLabel={React.useContext(LabelContext)} {...props} />;
  }
  const Button = Object.assign(
    ({ children, onPress, isDisabled }: any) => (
      <Pressable accessibilityRole="button" onPress={onPress} disabled={isDisabled}>
        {children}
      </Pressable>
    ),
    { Label: ({ children }: any) => <Text>{children}</Text> }
  );
  return {
    BottomSheet: Object.assign(Sheet, { Portal: Pass, Overlay: () => null, Content: Pass }),
    Spinner: () => null,
    TextField,
    Label,
    Input,
    FieldError: ({ children }: any) => <Text>{children}</Text>,
    Button,
  };
});

const lecture = (extra: Partial<Material> = {}): Material => ({
  id: "m1",
  courseId: "c1",
  title: "scan0042.pdf",
  kind: "slides",
  sizeBytes: 2048,
  restricted: false,
  helpLevel: "learning",
  status: "ready",
  progress: 100,
  stage: null,
  etaSeconds: null,
  error: null,
  label: "Lecture 10",
  summary: "Slides on augmented BSTs.",
  topics: ["Reduced values", "Range queries"],
  dateInFile: "2026-11-04",
  courseContent: true,
  thumbnailPath: null,
  filePath: null,
  ...extra,
});

async function renderSheet(
  material: Material,
  extra: Partial<Parameters<typeof MaterialSheet>[0]> = {}
) {
  const props = {
    onClose: jest.fn(),
    onChangeLevel: jest.fn(),
    onRetry: jest.fn(),
    onSaveDescription: jest.fn().mockResolvedValue({}),
    onRewriteDescription: jest.fn(),
    ...extra,
  };
  await render(<MaterialSheet material={material} {...props} />);
  return props;
}

describe("what Nudge knows, in a file's sheet", () => {
  it("shows the label, date, summary and topics", async () => {
    await renderSheet(lecture());
    expect(screen.getByText("What Nudge knows")).toBeTruthy();
    expect(screen.getByText("Lecture 10 · Nov 4, 2026")).toBeTruthy();
    expect(screen.getByText("Slides on augmented BSTs.")).toBeTruthy();
    expect(screen.getByText("Range queries")).toBeTruthy();
  });

  it("saves only what the teacher changed, then closes the form", async () => {
    const { onSaveDescription } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.changeText(
      screen.getByLabelText("What it calls itself"),
      "Lecture 10: Augmented BSTs"
    );
    await fireEvent.changeText(screen.getByLabelText("Date it was taught or is due"), "Nov 6");
    await fireEvent.press(screen.getByText("Save"));

    await waitFor(() =>
      expect(onSaveDescription).toHaveBeenCalledWith({
        label: "Lecture 10: Augmented BSTs",
        dateInFile: "2026-11-06",
      })
    );
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("explains a date it can't read instead of saving", async () => {
    const { onSaveDescription } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.changeText(screen.getByLabelText("Date it was taught or is due"), "next week");
    await fireEvent.press(screen.getByText("Save"));
    expect(screen.getByText('Try a date like "Nov 4" or "11/4/2026".')).toBeTruthy();
    expect(onSaveDescription).not.toHaveBeenCalled();
  });

  it("keeps the form open when saving fails", async () => {
    await renderSheet(lecture(), {
      onSaveDescription: jest.fn().mockRejectedValue(new Error("offline")),
    });
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.changeText(screen.getByLabelText("What it covers"), "Treaps.");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(screen.getByText("Save")).toBeTruthy());
  });

  it("offers to have Nudge describe a file it hasn't yet", async () => {
    const { onRewriteDescription } = await renderSheet(
      lecture({ label: null, summary: null, topics: [], dateInFile: null })
    );
    expect(screen.getByText(/hasn't described this file yet/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Have Nudge describe it"));
    expect(onRewriteDescription).toHaveBeenCalled();
  });

  it("isn't shown for solution keys", async () => {
    await renderSheet(lecture({ helpLevel: "solution", restricted: true }));
    expect(screen.queryByText("What Nudge knows")).toBeNull();
  });

  it("isn't shown while the file is still being read", async () => {
    await renderSheet(lecture({ status: "processing" }));
    expect(screen.queryByText("What Nudge knows")).toBeNull();
  });
});

describe("the rest of a file's sheet", () => {
  it("opens the whole file from its first page", async () => {
    const WebBrowser = jest.requireMock("expo-web-browser");
    await renderSheet(
      lecture({ filePath: "/materials/files/abc", thumbnailPath: "/materials/thumbnails/abc" })
    );
    await fireEvent.press(screen.getByLabelText("Open scan0042.pdf"));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://api.test/materials/files/abc",
      expect.anything()
    );
  });

  it("changes how Nudge helps, but not to the level it already has", async () => {
    const { onChangeLevel } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Learning material"));
    expect(onChangeLevel).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Homework or activity"));
    expect(onChangeLevel).toHaveBeenCalledWith("practice");
  });

  it("shows progress while a file is being read", async () => {
    await renderSheet(lecture({ status: "processing", stage: "Reading page 3 of 9" }));
    expect(screen.getByText("Reading page 3 of 9")).toBeTruthy();
  });

  it("explains a failed file and retries it", async () => {
    const { onRetry } = await renderSheet(
      lecture({ status: "failed", error: "This PDF couldn't be opened." })
    );
    expect(screen.getByText("This PDF couldn't be opened.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Try again"));
    expect(onRetry).toHaveBeenCalled();
  });

  it("says when Nudge is rewriting the description", async () => {
    await renderSheet(lecture(), { rewritingDescription: true });
    expect(screen.getByText("Nudge is reading it…")).toBeTruthy();
  });

  it("drops unsaved edits on Cancel", async () => {
    const { onSaveDescription } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.changeText(screen.getByLabelText("What it calls itself"), "Something else");
    await fireEvent.press(screen.getByText("Cancel"));
    expect(screen.getByText("Lecture 10 · Nov 4, 2026")).toBeTruthy();
    expect(onSaveDescription).not.toHaveBeenCalled();
  });

  it("closes the form without saving when nothing changed", async () => {
    const { onSaveDescription } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.press(screen.getByText("Save"));
    expect(onSaveDescription).not.toHaveBeenCalled();
    expect(screen.queryByText("Save")).toBeNull();
  });

  it("closes, and forgets an edit in progress", async () => {
    const { onClose } = await renderSheet(lecture());
    await fireEvent.press(screen.getByLabelText("Edit what Nudge knows"));
    await fireEvent.press(screen.getByLabelText("Close sheet"));
    expect(onClose).toHaveBeenCalled();
  });
});
