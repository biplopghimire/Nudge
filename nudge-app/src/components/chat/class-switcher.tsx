/**
 * The course pill in a chat's header. It opens a "Switch class" menu of the
 * student's courses. It is greyed out only while a message is on its way.
 */
import type { StudentCourseSummary } from "@api";
import { router } from "expo-router";
import { Menu, Separator } from "heroui-native";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";

import { useCoursePalette } from "./chat-course";
import { useStudentCourses } from "@/lib/queries";

type Props = {
  courseId?: string;
  courseCode: string;
  /** True while a message is sending: the pill is greyed out and does nothing. */
  locked: boolean;
  onSwitch: (course: StudentCourseSummary) => void;
};

export function ClassSwitcher({ locked, ...rest }: Props) {
  if (locked) {
    return (
      <View
        className="flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-3 py-1.5 opacity-60"
        accessibilityLabel={`Class ${rest.courseCode}. Can't switch class while a message is sending.`}
        accessibilityState={{ disabled: true }}
      >
        <Text className="text-[13px] font-semibold text-muted">{rest.courseCode}</Text>
        <Icon name="chevronDown" size={10} color="muted" />
      </View>
    );
  }
  return <SwitchMenu {...rest} />;
}

// Its own component so the course list is only fetched when the menu can open.
function SwitchMenu({ courseId, courseCode, onSwitch }: Omit<Props, "locked">) {
  const { data } = useStudentCourses();
  const courses = data?.courses ?? [];
  const palette = useCoursePalette(courseCode);

  return (
    <Menu>
      <Menu.Trigger
        className="flex-row items-center gap-1.5 rounded-full border px-3 py-1.5"
        // In the course's colours, like its tile and pill elsewhere.
        style={{ backgroundColor: palette.haze, borderColor: palette.strong }}
        accessibilityRole="button"
        accessibilityLabel={`Class ${courseCode}. Switch class`}
        onPress={() => haptics.tap()}
      >
        <Text className="text-[13px] font-semibold" style={{ color: palette.ink }}>
          {courseCode}
        </Text>
        <Icon name="chevronDown" size={10} color={palette.ink} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Overlay />
        <Menu.Content presentation="popover" placement="bottom" align="end" width={260}>
          <Menu.Label>Switch class</Menu.Label>
          <Menu.Group
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={courseId ? [courseId] : []}
            onSelectionChange={(keys) => {
              const course = courses.find((c) => keys.has(c.id));
              if (course && course.id !== courseId) {
                haptics.tap();
                onSwitch(course);
              }
            }}
          >
            {courses.map((course) => (
              <Menu.Item key={course.id} id={course.id}>
                <View className="flex-1">
                  <Menu.ItemTitle>{course.code}</Menu.ItemTitle>
                  {course.currentAssignmentTitle ? (
                    <Menu.ItemDescription>{course.currentAssignmentTitle}</Menu.ItemDescription>
                  ) : null}
                </View>
                <Menu.ItemIndicator />
              </Menu.Item>
            ))}
          </Menu.Group>
          <Separator className="my-1" />
          <Menu.Item onPress={() => router.push("/join")}>
            <Icon name="plus" size={14} color="accent" />
            <Menu.ItemTitle className="text-accent">Join a course</Menu.ItemTitle>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  );
}
