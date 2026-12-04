/** A chat in the list: a small glass tile in its course's colour, the title, the course and when. */
import type { ThreadSummary } from "@api";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { useCourseLook } from "@/components/ui/course-glass";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { relativeTime } from "@/lib/format";
import { enterRow } from "@/lib/motion";

export function ChatRow({
  thread,
  index,
  onPress,
}: {
  thread: ThreadSummary;
  index: number;
  onPress: () => void;
}) {
  const { icon, palette, dark } = useCourseLook(thread.courseCode);
  return (
    <Animated.View entering={enterRow(index)}>
      <Tappable
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${thread.title}, ${thread.courseCode}`}
        className="flex-row items-center gap-3 py-2.5"
      >
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 15,
            borderCurve: "continuous",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.haze,
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.9)",
          }}
        >
          <Icon name={icon} size={19} color={palette.inkSoft} />
        </View>
        <View className="flex-1">
          <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
            {thread.title}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
            {thread.courseCode}
          </Text>
        </View>
        <Text className="text-[12px] text-muted">{relativeTime(thread.updatedAt)}</Text>
      </Tappable>
    </Animated.View>
  );
}
