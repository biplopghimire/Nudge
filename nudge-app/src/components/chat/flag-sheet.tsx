import type { FlagReason } from "@api";
import { BottomSheet, Button, Input, Spinner, TextField, useBottomSheetAwareHandlers } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";

export const FLAG_REASONS: { reason: FlagReason; label: string }[] = [
  { reason: "wrong answer", label: "It's wrong" },
  { reason: "gave away answer", label: "It gave away the answer" },
  { reason: "other", label: "Something else" },
];

/** Report a Nudge reply to the teacher: a reason and an optional note. */
export function FlagSheet({
  isOpen,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (reason: FlagReason, note: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<FlagReason>("wrong answer");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  // Start fresh next time it opens.
  function close() {
    setReason("wrong answer");
    setNote("");
    onClose();
  }

  async function submit() {
    if (sending) return;
    setSending(true);
    try {
      await onSubmit(reason, note.trim());
      close();
    } catch {
      // The caller says what went wrong; keep the sheet open to try again.
    } finally {
      setSending(false);
    }
  }

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={(open) => !open && close()}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          detached
          bottomInset={insets.bottom + 10}
          className="mx-3"
          backgroundClassName="rounded-[30px]"
          // Rise above the keyboard while the note is typed, and settle back once it closes.
          keyboardBehavior="interactive"
          keyboardBlurBehavior="restore"
        >
          <View className="gap-1 px-1 pb-2">
            <Text className="text-[19px] font-bold text-foreground">Report this answer</Text>
            <Text className="mb-2 text-[14px] text-muted">Your teacher will see it and can post a correction.</Text>
            {FLAG_REASONS.map((option) => {
              const selected = option.reason === reason;
              return (
                <Tappable
                  key={option.reason}
                  onPress={() => setReason(option.reason)}
                  className="flex-row items-center justify-between rounded-2xl px-2 py-3"
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={option.label}
                  scale={0.98}
                >
                  <Text className={`text-[16px] text-foreground ${selected ? "font-semibold" : ""}`}>{option.label}</Text>
                  {selected ? <Icon name="checkCircle" size={18} color="accent" /> : null}
                </Tappable>
              );
            })}
            <NoteField value={note} onChangeText={setNote} />
            <Button size="lg" className="mt-4 rounded-full" onPress={submit} isDisabled={sending}>
              {sending ? <Spinner size="sm" color="accent-foreground" /> : <Button.Label>Send report</Button.Label>}
            </Button>
          </View>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

/**
 * The optional note. Inside the sheet so it can tell the sheet when it's focused: the sheet only
 * moves with the keyboard for inputs it knows about, and would otherwise sit behind it.
 */
function NoteField({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) {
  const { onFocus, onBlur } = useBottomSheetAwareHandlers();
  return (
    <TextField className="mt-2">
      <Input
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder="Add a note (optional)"
        multiline
        maxLength={500}
      />
    </TextField>
  );
}
