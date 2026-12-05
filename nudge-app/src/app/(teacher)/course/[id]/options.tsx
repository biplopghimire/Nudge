import { useLocalSearchParams } from "expo-router";
import { Input, Skeleton, TextField, useToast } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { CanvasSection } from "@/components/course/canvas-section";
import { Badge } from "@/components/ui/list";
import { SwitchRow } from "@/components/ui/profile";
import { BackButton, Screen, SectionLabel } from "@/components/ui/screen";
import { ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { useRenameCourse, useTeacherCourse, useUpdateSettings } from "@/lib/queries";
import { MAX_COURSE_NAME } from "@/lib/validation";

/** The course's name and how Nudge helps in it (wireframe: Teacher · Options). */
export default function Options() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useTeacherCourse(id);
  const update = useUpdateSettings(id);
  const rename = useRenameCourse(id);
  const { toast } = useToast();
  const settings = data?.settings;
  // What the teacher is typing; null shows the saved name.
  const [draft, setDraft] = useState<string | null>(null);

  /** Saves the name when the teacher leaves the field. An empty name puts the saved one back. */
  function saveName() {
    if (draft === null || !data) return;
    const name = draft.replace(/\s+/g, " ").trim();
    setDraft(null);
    if (!name || name === data.course.name) return;
    rename.mutate(name, {
      onSuccess: () => haptics.success(),
      onError: (error) => {
        haptics.error();
        toast.show({
          variant: "danger",
          label: "Couldn't rename the course",
          description: error instanceof ApiError ? error.message : undefined,
        });
      },
    });
  }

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
          <SectionLabel>Course name</SectionLabel>
          <TextField>
            <Input
              value={draft ?? data.course.name}
              onChangeText={setDraft}
              onEndEditing={saveName}
              placeholder="Application Design and Development"
              autoCapitalize="words"
              returnKeyType="done"
              maxLength={MAX_COURSE_NAME}
              accessibilityLabel="Course name"
              accessibilityHint="Students see this name next to the course code"
            />
          </TextField>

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
