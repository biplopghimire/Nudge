/**
 * The questions a new chat offers. For a student they name the class's latest lecture, a
 * topic from another file and the current assignment; anyone else (and a class with nothing yet) gets
 * general questions. Tapping one sends it in full, even when the card cuts it off.
 */
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { Tappable } from "@/components/ui/tappable";
import { chatSuggestions, GENERIC_SUGGESTIONS, localDay } from "@/lib/chat-suggestions";
import type { Palette } from "@/lib/course-look";
import { useStudentCourse, useStudentCourses } from "@/lib/queries";

type Props = {
  palette: Palette;
  onPick: (suggestion: string) => void;
};

export function Suggestions({
  student,
  courseId,
  assignmentTitle,
  ...props
}: Props & {
  student: boolean;
  courseId?: string;
  /** The assignment a chat was started from; otherwise the class's current one is used. */
  assignmentTitle?: string;
}) {
  return student ? (
    <ClassSuggestions courseId={courseId} assignmentTitle={assignmentTitle} {...props} />
  ) : (
    <SuggestionList suggestions={GENERIC_SUGGESTIONS} {...props} />
  );
}

/** Only mounted for students: these are student endpoints. */
function ClassSuggestions({
  courseId,
  assignmentTitle,
  ...props
}: Props & { courseId?: string; assignmentTitle?: string }) {
  const course = useStudentCourse(courseId);
  const courses = useStudentCourses();
  const current = courses.data?.courses.find((c) => c.id === courseId)?.currentAssignmentTitle;
  const materials = course.data?.materials;
  const title = assignmentTitle ?? current;
  // Picked once, so the questions don't change when the class's files reload.
  const [pick] = useState(Math.random);
  const suggestions = useMemo(
    () => chatSuggestions({ materials, assignmentTitle: title, today: localDay(new Date()), pick }),
    [materials, title, pick]
  );
  // Wait for the class's files rather than showing general questions that then change.
  if (courseId && course.isPending) return <View className="mt-6 w-full" />;
  return <SuggestionList suggestions={suggestions} {...props} />;
}

function SuggestionList({
  suggestions,
  palette,
  onPick,
}: Props & { suggestions: readonly string[] }) {
  return (
    <View className="mt-6 w-full gap-2">
      {suggestions.map((suggestion, index) => (
        <Animated.View key={suggestion} entering={FadeInDown.delay(120 + index * 70).springify()}>
          <Tappable
            onPress={() => onPick(suggestion)}
            className="rounded-2xl px-4 py-3.5"
            style={{ backgroundColor: palette.haze }}
            accessibilityRole="button"
          >
            <Text className="text-[15px]" style={{ color: palette.ink }} numberOfLines={2}>
              {suggestion}
            </Text>
          </Tappable>
        </Animated.View>
      ))}
    </View>
  );
}
