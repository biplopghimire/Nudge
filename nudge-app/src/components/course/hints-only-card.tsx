import { Switch } from "heroui-native";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";

/** The "Hints only" switch as a card, for the course screen and New course. */
export function HintsOnlyCard({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-surface-secondary px-4 py-3.5">
      <Icon name="flag" size={16} color="accent" />
      <View className="flex-1">
        <Text className="text-[15px] font-semibold text-foreground">Hints only</Text>
        <Text className="mt-0.5 text-[13px] leading-4 text-muted">
          {value
            ? "Nudge guides students, never hands over answers"
            : "Full help on homework; quizzes and exams stay locked"}
        </Text>
      </View>
      <Switch
        isSelected={value}
        isDisabled={disabled}
        onSelectedChange={(next: boolean) => {
          haptics.tap();
          onChange(next);
        }}
        accessibilityLabel="Hints only"
      />
    </View>
  );
}
