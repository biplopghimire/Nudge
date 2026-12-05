/**
 * A course on student Home: a square tile in the course's colour with its
 * department icon, then its code and teacher. Tapping it starts a new chat.
 */
import type { StudentCourseSummary } from "@api";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { courseLook } from "@/lib/course-look";
import { enterRow } from "@/lib/motion";

export function CourseCard({
  course,
  index,
  onPress,
}: {
  course: StudentCourseSummary;
  index: number;
  onPress: () => void;
}) {
  const { icon, color } = courseLook(course.code);
  return (
    <Animated.View entering={enterRow(index)}>
      <Tappable
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${course.code}, ${course.teacherName}. Start a chat`}
        className="flex-row items-center rounded-3xl bg-surface-secondary p-2.5"
        style={{ borderCurve: "continuous" }}
      >
        {/* A rounded square in the course's colour, its icon tucked toward the bottom right and cut off by the edge. */}
        <View
          className="h-[92px] w-[92px] overflow-hidden rounded-[20px]"
          style={{ backgroundColor: color, borderCurve: "continuous" }}
        >
          <View style={{ position: "absolute", right: -8, bottom: -8, opacity: 0.55 }}>
            <Icon name={icon} size={58} color="#FFFFFF" weight="bold" />
          </View>
        </View>
        <View className="flex-1 px-4">
          <Text className="text-[20px] font-semibold text-foreground" numberOfLines={1}>
            {course.code}
          </Text>
          <Text className="mt-0.5 text-[14px] text-muted" numberOfLines={1}>
            {course.teacherName}
          </Text>
        </View>
      </Tappable>
    </Animated.View>
  );
}
