/**
 * A course on student Home: a square tile in the course's colour with its
 * department icon, then its code, its name and the next assignment due.
 * Tapping it starts a new chat.
 */
import type { StudentCourseSummary } from "@api";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { CourseTile } from "@/components/ui/course-tile";
import { Tappable } from "@/components/ui/tappable";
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
  return (
    <Animated.View entering={enterRow(index)}>
      <Tappable
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${course.code} ${course.name}${course.nextDue ? `, up next ${course.nextDue}` : ""}. Start a chat`}
        className="flex-row items-start rounded-3xl bg-surface-secondary p-2.5"
        style={{ borderCurve: "continuous" }}
      >
        <CourseTile code={course.code} />
        <View className="flex-1 px-3.5 pt-0.5">
          <Text className="text-[17px] font-semibold leading-[21px] text-foreground" numberOfLines={1}>
            {course.code}
          </Text>
          <Text className="text-[13px] leading-[18px] text-muted" numberOfLines={1}>
            {course.name}
          </Text>
          <Text className="text-[13px] font-medium leading-[18px] text-foreground" numberOfLines={1}>
            {course.nextDue ? `Up next: ${course.nextDue}` : "Nothing due"}
          </Text>
        </View>
      </Tappable>
    </Animated.View>
  );
}
