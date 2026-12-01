import { router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { RefreshControl, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { ReportsRow } from "@/components/teacher/reports-row";
import { TrendingCard } from "@/components/teacher/trending-card";
import { Badge, EmptyState, Row } from "@/components/ui/list";
import { LargeTitle, Screen, SectionLabel } from "@/components/ui/screen";
import { hasManyClasses, relativeTime } from "@/lib/format";
import { enterRow } from "@/lib/motion";
import { useReports, useTeacherCourses, useThreads, useTrending } from "@/lib/queries";
import { usePullToRefresh } from "@/lib/pull-to-refresh";

/** How many of the teacher's latest chats Home shows. */
const RECENT_CHATS = 5;

function Hint({ children }: { children: string }) {
  return <Text className="py-2 text-[15px] leading-5 text-muted">{children}</Text>;
}

export default function Courses() {
  const { data, isLoading, refetch } = useTeacherCourses();
  const reports = useReports();
  const trending = useTrending();
  const threads = useThreads();
  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([refetch(), reports.refetch(), trending.refetch(), threads.refetch()]),
  );
  const topics = trending.data?.topics ?? [];
  const recentChats = (threads.data?.threads ?? []).slice(0, RECENT_CHATS);
  const current = data?.semesters.find((s) => s.isCurrent);
  const past = data?.semesters.filter((s) => !s.isCurrent) ?? [];

  return (
    <Screen tabBar refreshControl={<RefreshControl {...pullToRefresh} />}>
      <View className="h-6" />
      <LargeTitle title="Courses" />
      <ReportsRow reportCount={reports.data?.reports.length ?? 0} unread={reports.data?.unreadCount ?? 0} />

      {isLoading ? (
        <Skeleton className="h-36 rounded-3xl" />
      ) : !data || data.semesters.length === 0 ? (
        <EmptyState
          art={<NudgeMark size={72} />}
          title="Set up your first course"
          body="Add your slides and notes, then share the join code with your class."
        />
      ) : (
        <>
          {current ? (
            <Animated.View entering={enterRow(0)} className="rounded-3xl bg-surface-secondary px-4 pb-1 pt-4" style={{ borderCurve: "continuous" }}>
              <View className="mb-1 flex-row items-center gap-2">
                <Text className="text-[15px] font-semibold text-foreground">{current.name}</Text>
                <Badge tone="mint">Current</Badge>
              </View>
              {current.courses.map((course, index) => (
                <Row
                  key={course.id}
                  index={index + 1}
                  title={`${course.code} · ${course.section}`}
                  subtitle={`${course.materialCount} materials · ${course.studentCount} students`}
                  divider={index < current.courses.length - 1}
                  onPress={() => router.push({ pathname: "/course/[id]", params: { id: course.id } })}
                />
              ))}
            </Animated.View>
          ) : null}

          {current ? (
            <TrendingCard
              topics={topics}
              isLoading={trending.isLoading}
              isError={trending.isError}
              showCourse={hasManyClasses(data)}
            />
          ) : null}

          <SectionLabel>Your chats</SectionLabel>
          {threads.isLoading ? (
            <Skeleton className="h-14 rounded-xl" />
          ) : threads.isError ? (
            <Hint>Couldn’t load your chats. Pull down to try again.</Hint>
          ) : recentChats.length === 0 ? (
            <Hint>Open a course and tap Ask Nudge to try it the way your students do.</Hint>
          ) : (
            recentChats.map((thread, index) => (
              <Row
                key={thread.id}
                index={index + 1}
                title={thread.title}
                trailing={
                  <View className="items-end gap-1">
                    <Badge tone="mint">{thread.courseCode}</Badge>
                    <Text className="text-[12px] text-muted">{relativeTime(thread.updatedAt)}</Text>
                  </View>
                }
                divider={index < recentChats.length - 1}
                chevron={false}
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: thread.id } })}
              />
            ))
          )}

          {past.length > 0 ? <SectionLabel>Past semesters</SectionLabel> : null}
          {past.map((semester, index) => (
            <Row
              key={semester.name}
              index={index + 3}
              title={semester.name}
              subtitle={`${semester.courses.length} ${semester.courses.length === 1 ? "course" : "courses"} · ${[...new Set(semester.courses.map((c) => c.code))].join(", ")}`}
              chevron={false}
            />
          ))}
        </>
      )}

      <Button size="lg" className="mt-8 rounded-full" onPress={() => router.push("/course/new")}>
        <Button.Label>New course</Button.Label>
      </Button>
    </Screen>
  );
}
