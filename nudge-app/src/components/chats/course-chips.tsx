/** Filter Chats by course: "All", then a chip per course tinted its own colour. */
import { ScrollView, Text, View } from "react-native";

import { useCourseLook } from "@/components/ui/course-glass";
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
      <Tappable
        onPress={() => pick(null)}
        accessibilityRole="button"
        accessibilityState={{ selected: value === null }}
        className={`h-9 justify-center rounded-full px-4 ${value === null ? "bg-foreground" : "bg-surface-secondary"}`}
      >
        <Text
          className={`text-[14px] font-semibold ${value === null ? "text-background" : "text-foreground"}`}
        >
          All
        </Text>
      </Tappable>
      {codes.map((code) => (
        <Chip key={code} code={code} selected={value === code} onPress={() => pick(code)} />
      ))}
    </ScrollView>
  );
}

function Chip({
  code,
  selected,
  onPress,
}: {
  code: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette } = useCourseLook(code);
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Only ${code}`}
      accessibilityState={{ selected }}
      style={{
        height: 36,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        paddingHorizontal: 13,
        borderRadius: 999,
        backgroundColor: selected ? palette.strong : palette.haze,
      }}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: selected ? "#fff" : palette.strong,
        }}
      />
      <Text style={{ fontSize: 14, fontWeight: "600", color: selected ? "#fff" : palette.ink }}>
        {code}
      </Text>
    </Tappable>
  );
}
