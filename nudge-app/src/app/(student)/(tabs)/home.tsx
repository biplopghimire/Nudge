import { router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { RefreshControl, Text, View } from "react-native";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { PetAxolotl, useAxolotlLook, useAxolotlPull } from "@/components/brand/pet-axolotl";
import { CourseCard } from "@/components/home/course-card";
import { UpNextCard } from "@/components/home/up-next-card";
import { Icon } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/list";
import { LargeTitle, Screen, SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { accessoryFor, studentMood } from "@/lib/axolotl-mood";
import { greetingDate } from "@/lib/format";
import { useStudentCourses } from "@/lib/queries";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { startChat } from "@/lib/start-chat";

export default function Home() {
  const { data, isLoading, refetch } = useStudentCourses();
  const pullToRefresh = usePullToRefresh(refetch);
  const upNext = data?.upNext;
  // The axolotl plays along like Teacher Home's: it wiggles when tapped, spins on three quick
  // taps, watches touches, stretches with the pull, thinks while refreshing and hops when done.
  const { look, handlers, anchor } = useAxolotlLook();
  const { pull, celebrating, scrollHandlers } = useAxolotlPull(pullToRefresh.refreshing);
  const now = new Date();
  const mood = studentMood({
    upNext: upNext ?? null,
    hasCourses: !!data && data.courses.length > 0,
    now,
  });

  return (
    <Screen
      tabBar
      // The axolotl thinks while it refreshes, so the spinner stays hidden.
      refreshControl={<RefreshControl {...pullToRefresh} tintColor="transparent" />}
      {...scrollHandlers}
    >
      {/* A little extra room above the title now that the top row is gone. */}
      <View className="h-6" />
      <LargeTitle
        caption={greetingDate()}
        title="Ready to work?"
        trailing={
          <View {...handlers}>
            <PetAxolotl
              size={76}
              state={pullToRefresh.refreshing ? "thinking" : celebrating ? "happy" : mood.state}
              accessory={accessoryFor(now)}
              look={look}
              stretch={pull}
              anchor={anchor}
            />
          </View>
        }
      />

      {isLoading ? (
        <Skeleton className="h-[132px] rounded-3xl" />
      ) : data && data.courses.length > 0 ? (
        // With no courses yet, the "No courses yet" state below says what to do instead.
        <UpNextCard
          assignment={upNext ?? null}
          onStart={(assignment) =>
            startChat({
              courseId: assignment.courseId,
              courseCode: assignment.courseCode,
              assignmentId: assignment.id,
              title: assignment.shortTitle,
            })
          }
        />
      ) : null}

      <SectionLabel>Courses</SectionLabel>
      {isLoading ? (
        <View className="gap-3">
          <Skeleton className="h-[84px] rounded-3xl" />
          <Skeleton className="h-[84px] rounded-3xl" />
        </View>
      ) : data && data.courses.length > 0 ? (
        <View className="gap-3">
          {data.courses.map((course, index) => (
            <CourseCard
              key={course.id}
              course={course}
              index={index + 1}
              onPress={() => startChat({ courseId: course.id, courseCode: course.code, title: "New chat" })}
            />
          ))}
          <Tappable onPress={() => router.push("/join")} className="flex-row items-center gap-2 py-2" accessibilityRole="button">
            <Icon name="plus" size={14} color="muted" />
            <Text className="text-[15px] font-medium text-muted">Add course</Text>
          </Tappable>
        </View>
      ) : (
        <EmptyState
          art={<NudgeMark size={72} />}
          title="No courses yet"
          body="Ask your teacher for the 6-character code, then join to start asking Nudge."
          action={
            <Button size="lg" className="rounded-full" onPress={() => router.push("/join")}>
              <Button.Label>Join a course</Button.Label>
            </Button>
          }
        />
      )}
    </Screen>
  );
}
