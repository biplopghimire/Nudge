/**
 * Filter Chats by course: "All", then a pill per course in its own colour (the
 * same as its tile). Unpicked pills are a light tint with a dot; the picked one is
 * filled solid.
 */
import { ScrollView, Text, View } from "react-native";

import { Tappable } from "@/components/ui/tappable";
import { courseLook } from "@/lib/course-look";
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
          color={courseLook(code).color}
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
  color,
  accessibilityLabel,
  selected,
  onPress,
}: {
  label: string;
  /** The course's colour. Without one ("All") the pill uses the accent. */
  color?: string;
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
}) {
  if (!color) {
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
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      className="h-9 flex-row items-center gap-[7px] rounded-full px-[13px]"
      // "26" is about 15% opacity: a light wash of the course's colour.
      style={{ backgroundColor: selected ? color : `${color}26` }}
    >
      <View className="h-2 w-2 rounded-full" style={{ backgroundColor: selected ? "#FFFFFF" : color }} />
      <Text className={`text-[14px] font-semibold ${selected ? "text-white" : "text-foreground"}`}>{label}</Text>
    </Tappable>
  );
}
