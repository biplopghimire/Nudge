import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { FlagSheet } from "../flag-sheet";

jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/tappable", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable } = require("react-native");
  function Tappable({ children, ...props }: any) {
    return <Pressable {...props}>{children}</Pressable>;
  }
  return { Tappable };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));

// Plain stand-ins for the design-system sheet, button and text field.
jest.mock("heroui-native", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { Pressable, Text, TextInput } = require("react-native");
  function Pass({ children }: any) {
    return <>{children}</>;
  }
  function Nothing() {
    return null;
  }
  function BottomSheet({ isOpen, children }: any) {
    return isOpen ? <>{children}</> : null;
  }
  BottomSheet.Portal = Pass;
  BottomSheet.Overlay = Nothing;
  BottomSheet.Content = Pass;
  function Button({ children, onPress, isDisabled }: any) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress} disabled={isDisabled}>
        {children}
      </Pressable>
    );
  }
  function Label({ children }: any) {
    return <Text>{children}</Text>;
  }
  Button.Label = Label;
  function Input(props: any) {
    return <TextInput {...props} />;
  }
  const useBottomSheetAwareHandlers = () => ({ onFocus: () => {}, onBlur: () => {} });
  return { BottomSheet, Button, Input, Spinner: Nothing, TextField: Pass, useBottomSheetAwareHandlers };
});

describe("FlagSheet", () => {
  it("reports a wrong answer by default", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    await render(<FlagSheet isOpen onClose={onClose} onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByText("Send report"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith("wrong answer", "");
  });

  it("sends the chosen reason and a trimmed note", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    await render(<FlagSheet isOpen onClose={jest.fn()} onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByLabelText("Something else"));
    await fireEvent.changeText(screen.getByPlaceholderText("Add a note (optional)"), "  Lecture 6 used u = x²  ");
    await fireEvent.press(screen.getByText("Send report"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("other", "Lecture 6 used u = x²"));
  });

  it("stays open when the report fails", async () => {
    const onSubmit = jest.fn().mockRejectedValue(new Error("offline"));
    const onClose = jest.fn();
    await render(<FlagSheet isOpen onClose={onClose} onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByText("Send report"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
