/**
 * A course on student Home: a square tile in the course's colour with its
 * department icon, then its code, teacher, and the next assignment due.
 * Tapping it starts a new chat.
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
        accessibilityLabel={`${course.code}, ${course.teacherName}${course.nextDue ? `, up next ${course.nextDue}` : ""}. Start a chat`}
        className="flex-row items-start rounded-3xl bg-surface-secondary p-2.5"
        style={{ borderCurve: "continuous" }}
      >
        {/* A rounded square in the course's colour, its icon tucked into the top left and cut off by the edge. */}
        <View
          className="h-16 w-16 overflow-hidden rounded-2xl"
          style={{ backgroundColor: color, borderCurve: "continuous" }}
        >
          <View style={{ position: "absolute", left: -6, top: -6, opacity: 0.55 }}>
            <Icon name={icon} size={42} color="#FFFFFF" weight="bold" />
          </View>
        </View>
        <View className="flex-1 px-3.5 pt-0.5">
          <Text className="text-[17px] font-semibold leading-[21px] text-foreground" numberOfLines={1}>
            {course.code}
          </Text>
          <Text className="text-[13px] leading-[18px] text-muted" numberOfLines={1}>
            {course.teacherName}
          </Text>
          <Text className="text-[13px] font-medium leading-[18px] text-foreground" numberOfLines={1}>
            {course.nextDue ? `Up next: ${course.nextDue}` : "Nothing due"}
          </Text>
        </View>
      </Tappable>
    </Animated.View>
  );
}
