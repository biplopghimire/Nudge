import { fireEvent, render, screen } from "@testing-library/react-native";

import { haptics } from "@/lib/haptics";

import { AttachMenu, AttachMenuBackdrop } from "../attach-menu";

// Stub the animations so the test runs without native modules.
jest.mock("react-native-reanimated", () => {
  // jest.mock factories run before imports, so they have to require what they use.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  const builder = { duration: () => undefined };
  return {
    __esModule: true,
    default: { View },
    FadeIn: builder,
    FadeOut: builder,
    ZoomIn: class {},
    ZoomOut: builder,
  };
});
jest.mock("@/lib/motion", () => ({ spring: () => undefined, springs: {} }));
jest.mock("@/lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("uniwind", () => ({ useCSSVariable: () => undefined }));

beforeEach(() => jest.clearAllMocks());

describe("AttachMenu", () => {
  it("offers the camera, the photo library and files", async () => {
    await render(<AttachMenu open above={60} onClose={jest.fn()} onChoose={jest.fn()} />);
    expect(screen.getByText("Snap your work")).toBeTruthy();
    expect(screen.getByText("Pick an existing photo")).toBeTruthy();
    expect(screen.getByText("PDF or document")).toBeTruthy();
  });

  it("closes and passes on the choice when one is tapped", async () => {
    const onClose = jest.fn();
    const onChoose = jest.fn();
    await render(<AttachMenu open above={60} onClose={onClose} onChoose={onChoose} />);
    await fireEvent.press(screen.getByRole("button", { name: "Photo library" }));
    expect(haptics.tap).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(onChoose).toHaveBeenCalledWith("library");
  });

  it("shows nothing while closed", async () => {
    await render(<AttachMenu open={false} above={60} onClose={jest.fn()} onChoose={jest.fn()} />);
    expect(screen.queryByText("Camera")).toBeNull();
  });
});

describe("AttachMenuBackdrop", () => {
  it("closes the menu when the chat behind it is tapped", async () => {
    const onClose = jest.fn();
    await render(<AttachMenuBackdrop open onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText("Close attach menu"));
    expect(onClose).toHaveBeenCalled();
  });

  it("isn't there while the menu is closed", async () => {
    await render(<AttachMenuBackdrop open={false} onClose={jest.fn()} />);
    expect(screen.queryByLabelText("Close attach menu")).toBeNull();
  });
});

describe("AttachMenu placement", () => {
  it("sits just above the composer", async () => {
    await render(<AttachMenu open above={80} onClose={jest.fn()} onChoose={jest.fn()} />);
    expect(screen.getByTestId("attach-menu").props.style).toEqual(
      expect.objectContaining({ bottom: 90, borderRadius: 26 })
    );
  });
});
