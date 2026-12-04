import { useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { Text, View } from "react-native";

import { CanvasSection } from "@/components/course/canvas-section";
import { Badge } from "@/components/ui/list";
import { SwitchRow } from "@/components/ui/profile";
import { BackButton, Screen, SectionLabel } from "@/components/ui/screen";
import { useTeacherCourse, useUpdateSettings } from "@/lib/queries";

/** How Nudge helps in this course (wireframe: Teacher · Options). */
export default function Options() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useTeacherCourse(id);
  const update = useUpdateSettings(id);
  const settings = data?.settings;

  return (
    <Screen>
      <View className="flex-row items-center justify-between">
        <BackButton />
        {data ? <Badge tone="mint">{`${data.course.code} · ${data.course.section}`}</Badge> : null}
      </View>
      <Text className="mb-2 mt-6 text-[30px] font-bold tracking-tight text-foreground">
        Options
      </Text>

      {!settings ? (
        <Skeleton className="mt-6 h-48 rounded-2xl" />
      ) : (
        <>
          <SectionLabel>How Nudge helps</SectionLabel>
          <SwitchRow
            index={0}
            title="Hints only"
            description={
              settings.hintsOnly
                ? "Nudge guides students, never hands over answers"
                : "Full help on homework; quizzes and exams stay locked"
            }
            value={settings.hintsOnly}
            onChange={(hintsOnly) => update.mutate({ hintsOnly })}
          />
          <SwitchRow
            index={1}
            title="Use solution keys"
            description="Check students' work against your keys, never shown to them"
            value={settings.useSolutionKeys}
            onChange={(useSolutionKeys) => update.mutate({ useSolutionKeys })}
          />

          <SectionLabel>Students</SectionLabel>
          <SwitchRow
            index={2}
            title="Deadline reminders"
            description="Remind students before work is due"
            value={settings.deadlineReminders}
            onChange={(deadlineReminders) => update.mutate({ deadlineReminders })}
          />

          <CanvasSection courseId={id} index={3} />
        </>
      )}
    </Screen>
  );
}
