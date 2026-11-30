import type { CanvasItem } from "@api";
import { fireEvent, render, screen } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";

import { CanvasItemSheet } from "../canvas-item-sheet";
import { displayName, ItemRow, ItemTile } from "../canvas-items";

// The spring-animated pressable needs native modules; a plain pressable behaves the same here.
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
jest.mock("expo-image", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { View } = require("react-native");
  return { Image: (props: any) => <View testID="thumbnail" {...props} /> };
});
jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(),
  WebBrowserPresentationStyle: { PAGE_SHEET: "pageSheet" },
}));

// A plain stand-in for the design-system sheet and switch: the sheet shows its content
// while open, and the switch is a pressable that reports the flipped value.
jest.mock("heroui-native", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  function Sheet({ isOpen, children }: any) {
    return isOpen ? <>{children}</> : null;
  }
  const Pass = ({ children }: any) => <>{children}</>;
  return {
    BottomSheet: Object.assign(Sheet, { Portal: Pass, Overlay: () => null, Content: Pass }),
    Switch: ({ isSelected, onSelectedChange, accessibilityLabel }: any) => (
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: isSelected }}
        onPress={() => onSelectedChange(!isSelected)}
      />
    ),
  };
});

const item = (extra: Partial<CanvasItem> = {}): CanvasItem => ({
  key: "file:1",
  kind: "file",
  name: "Lecture_03_Callbacks.pdf",
  tag: "slides",
  availability: "published",
  availableFrom: null,
  status: "new",
  reason: null,
  folder: "Lecture Slides",
  contentType: "application/pdf",
  sizeBytes: 69_000,
  dueAt: null,
  snippet: null,
  updatedAt: null,
  thumbnailPath: "/canvas/thumbnails/t",
  previewPath: "/canvas/previews/p",
  ...extra,
});

beforeEach(() => jest.clearAllMocks());

describe("a tile in the grid", () => {
  async function tile(extra: Partial<CanvasItem> = {}, pickable = true) {
    const onToggle = jest.fn();
    const onOpen = jest.fn();
    await render(
      <ItemTile
        item={item(extra)}
        tag="slides"
        width={160}
        pickable={pickable}
        picked
        onToggle={onToggle}
        onOpen={onOpen}
      />
    );
    return { onToggle, onOpen };
  }

  it("opens the card when the picture is tapped, without picking it", async () => {
    const { onToggle, onOpen } = await tile();
    await fireEvent.press(screen.getByLabelText("Preview Lecture_03_Callbacks.pdf"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("picks or unpicks with the tick, without opening anything", async () => {
    const { onToggle, onOpen } = await tile();
    await fireEvent.press(screen.getByRole("checkbox"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows a readable name and has no tick when it can't be picked", async () => {
    await tile({ availability: "unpublished" }, false);
    expect(screen.getByText("Lecture 03 Callbacks")).toBeTruthy();
    expect(screen.getByText("Not published")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("a row in All items", () => {
  it("opens the card on tap and picks with the circle", async () => {
    const onToggle = jest.fn();
    const onOpen = jest.fn();
    await render(
      <ItemRow
        item={item()}
        tag="slides"
        pickable
        picked={false}
        onToggle={onToggle}
        onOpen={onOpen}
      />
    );
    await fireEvent.press(screen.getByText("Lecture_03_Callbacks.pdf"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("checkbox"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("the item card", () => {
  async function card(
    extra: Partial<CanvasItem> = {},
    { pickable = true, picked = true, tag = "slides" as const } = {}
  ) {
    const handlers = { onClose: jest.fn(), onToggle: jest.fn(), onPickTag: jest.fn() };
    await render(
      <CanvasItemSheet
        item={item(extra)}
        tag={tag}
        pickable={pickable}
        picked={picked}
        {...handlers}
      />
    );
    return handlers;
  }

  it("is closed when there's no item", async () => {
    await render(
      <CanvasItemSheet
        item={null}
        tag={null}
        pickable={false}
        picked={false}
        onClose={jest.fn()}
        onToggle={jest.fn()}
        onPickTag={jest.fn()}
      />
    );
    expect(screen.queryByText("Type")).toBeNull();
  });

  it("shows the name, where it lives and only the chosen type's help", async () => {
    await card();
    expect(screen.getByText("Lecture 03 Callbacks")).toBeTruthy();
    expect(screen.getByText(/Lecture Slides/)).toBeTruthy();
    expect(screen.getByText("Full help")).toBeTruthy();
    expect(screen.getByText("Nudge explains fully")).toBeTruthy();
    expect(screen.queryByText(/never gives answers/)).toBeNull();
  });

  it("opens the whole file from the big picture", async () => {
    await card();
    await fireEvent.press(screen.getByLabelText("Preview Lecture_03_Callbacks.pdf"));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://api.test/canvas/previews/p",
      expect.anything()
    );
  });

  it("turns importing on and off", async () => {
    const { onToggle } = await card();
    const toggle = screen.getByRole("switch", { name: "Import Lecture_03_Callbacks.pdf" });
    expect(toggle.props.accessibilityState.checked).toBe(true);
    await fireEvent.press(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("changes the type with one tap on a chip, with the current one selected", async () => {
    const { onPickTag } = await card();
    expect(screen.getByRole("radio", { name: "Slides" }).props.accessibilityState.selected).toBe(
      true
    );
    expect(screen.getAllByRole("radio")).toHaveLength(9);
    await fireEvent.press(screen.getByRole("radio", { name: "Homework" }));
    expect(onPickTag).toHaveBeenCalledWith("homework");
  });

  it("explains answer keys when that's the type", async () => {
    await card({}, { tag: "solution" as never });
    expect(screen.getByText("Private")).toBeTruthy();
    expect(screen.getByText(/never shown or mentioned/)).toBeTruthy();
  });

  it("has no Import switch for something not published yet, and says why", async () => {
    await card({ availability: "unpublished" }, { pickable: false, picked: false });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(/Not published/)).toBeTruthy();
  });

  it("can't change the type of something already in Nudge", async () => {
    await card({ status: "imported" }, { pickable: false, picked: false });
    expect(screen.queryByText("Type")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(/In Nudge/)).toBeTruthy();
  });
});

describe("display names", () => {
  it("reads like a person wrote it", async () => {
    expect(displayName("Data_Visualization_S26.pdf")).toBe("Data Visualization S26");
    expect(displayName("whiteboard.HEIC")).toBe("whiteboard");
    expect(displayName("Lab 2 - Quotes")).toBe("Lab 2 - Quotes");
  });
});
