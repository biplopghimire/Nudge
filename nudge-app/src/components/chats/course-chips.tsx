/** Filter Chats by course: "All", then a plain pill per course. The picked one is filled in the accent colour. */
import { ScrollView, Text } from "react-native";

import { Tappable } from "@/components/ui/tappable";
import { haptics } from "@/lib/haptics";

export function CourseChips({
  codes,
  value,
  onChange,
}: {
  codes: string[];
  /** The course code shown, or null for all. */
  value: string | null;
  onChange: (code: string | null) => void;
}) {
  const pick = (code: string | null) => {
    if (code === value) return;
    haptics.tap();
    onChange(code);
  };
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="-mx-5 mt-3"
      contentContainerClassName="gap-2 px-5"
    >
      <Chip label="All" selected={value === null} onPress={() => pick(null)} />
      {codes.map((code) => (
        <Chip
          key={code}
          label={code}
          accessibilityLabel={`Only ${code}`}
          selected={value === code}
          onPress={() => pick(code)}
        />
      ))}
    </ScrollView>
  );
}

function Chip({
  label,
  accessibilityLabel,
  selected,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      className={`h-9 justify-center rounded-full px-4 ${selected ? "bg-accent" : "bg-surface-secondary"}`}
    >
      <Text className={`text-[14px] font-semibold ${selected ? "text-accent-foreground" : "text-foreground"}`}>
        {label}
      </Text>
    </Tappable>
  );
}
