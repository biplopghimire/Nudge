/** A chat in the list: its course's tile, the title, the course and when. */
import type { ThreadSummary } from "@api";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { CourseTile } from "@/components/ui/course-tile";
import { Tappable } from "@/components/ui/tappable";
import { relativeTime } from "@/lib/format";
import { enterRow } from "@/lib/motion";

export function ChatRow({ thread, index, onPress }: { thread: ThreadSummary; index: number; onPress: () => void }) {
  return (
    <Animated.View entering={enterRow(index)}>
      <Tappable
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${thread.title}, ${thread.courseCode}`}
        className="flex-row items-center gap-3 py-2.5"
      >
        <CourseTile code={thread.courseCode} size={46} />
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
