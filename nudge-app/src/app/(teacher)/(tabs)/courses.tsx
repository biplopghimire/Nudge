import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { useMemo, useState } from "react";
import { RefreshControl, Text, View } from "react-native";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { CourseDrawer } from "@/components/teacher/course-drawer";
import { CourseWorkspace } from "@/components/teacher/course-workspace";
import { ReportsRow } from "@/components/teacher/reports-row";
import { TrendingCard } from "@/components/teacher/trending-card";
import { Badge, EmptyState, Row } from "@/components/ui/list";
import { IconButton, LargeTitle, Screen, SectionLabel } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { useAuth } from "@/lib/auth";
import { groupCourses } from "@/lib/course-groups";
import { initials, relativeTime } from "@/lib/format";
import { keys, useReports, useTeacherCourses, useThreads, useTrending } from "@/lib/queries";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { selectCourse, useSelectedCourse } from "@/lib/selected-course";

/** How many of the teacher's latest chats Home shows. */
const RECENT_CHATS = 5;

function Hint({ children }: { children: string }) {
  return <Text className="py-2 text-[15px] leading-5 text-muted">{children}</Text>;
}

/**
 * Teacher Home is the course picked in the sidebar (first current one to start).
 * A course with several sections gets a switcher, and the page shows one section:
 * join code, Options and Ask Nudge up top; its reports, what's trending with its
 * students this week and the teacher's own chats in it; then its materials.
 */
export default function Courses() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const selectedId = useSelectedCourse();
  const { data, isLoading, refetch } = useTeacherCourses();
  const reports = useReports();
  const trending = useTrending();
  const threads = useThreads();

  const groups = useMemo(() => groupCourses(data?.semesters), [data]);
  // falls back to the first course or section if the picked one is gone (or none was picked yet)
  const group = groups.find((g) => g.sections.some((s) => s.id === selectedId)) ?? groups[0];
  const section = group?.sections.find((s) => s.id === selectedId) ?? group?.sections[0];
  const mine = <T extends { courseId: string }>(items: T[] | undefined) =>
    section ? (items ?? []).filter((item) => item.courseId === section.id) : [];
  const courseReports = mine(reports.data?.reports);
  const topics = mine(trending.data?.topics);
  const recentChats = mine(threads.data?.threads).slice(0, RECENT_CHATS);

  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([
      refetch(),
      reports.refetch(),
      trending.refetch(),
      threads.refetch(),
      section ? client.refetchQueries({ queryKey: keys.teacherCourse(section.id) }) : null,
    ])
  );

  return (
    <Screen tabBar refreshControl={<RefreshControl {...pullToRefresh} />}>
      <View className="mb-4 flex-row items-center justify-between">
        <IconButton icon="menu" label="Open course sidebar" onPress={() => setDrawerOpen(true)} />
        <Tappable
          onPress={() => router.navigate("/account")}
          hitSlop={8}
          className="h-10 w-10 items-center justify-center rounded-full bg-surface-secondary"
          accessibilityRole="button"
          accessibilityLabel="Profile"
        >
          <Text className="text-[15px] font-semibold text-foreground">
            {initials(user?.name ?? "")}
          </Text>
        </Tappable>
      </View>

      {isLoading ? (
        <Skeleton className="h-36 rounded-3xl" />
      ) : !group || !section ? (
        <>
          <EmptyState
            art={<NudgeMark size={72} />}
            title="Set up your first course"
            body="Add your slides and notes, then share the join code with your class."
          />
          <Button
            size="lg"
            className="mt-8 rounded-full"
            onPress={() => router.push("/course/new")}
          >
            <Button.Label>New course</Button.Label>
          </Button>
        </>
      ) : (
        <>
          <LargeTitle
            title={group.sections.length > 1 ? group.code : `${group.code} · ${section.section}`}
            caption={`${group.semester} · ${section.studentCount} students · ${section.materialCount} materials`}
            trailing={group.isCurrent ? null : <Badge tone="muted">Past</Badge>}
          />
          {group.sections.length > 1 ? (
            <View className="-mt-2 mb-1">
              <Segmented
                options={group.sections.map((s) => ({ value: s.id, label: s.section }))}
                value={section.id}
                onChange={selectCourse}
              />
            </View>
          ) : null}

          <CourseWorkspace key={section.id} id={section.id}>
            <View className="mt-6">
              <ReportsRow
                reportCount={courseReports.length}
                unread={courseReports.filter((r) => r.unread).length}
                courseIds={[section.id]}
                course={`${group.code} · ${section.section}`}
              />
            </View>

            <TrendingCard
              topics={topics}
              isLoading={trending.isLoading}
              isError={trending.isError}
              showCourse={false}
            />

            <SectionLabel>Your chats</SectionLabel>
            {threads.isLoading ? (
              <Skeleton className="h-14 rounded-xl" />
            ) : threads.isError ? (
              <Hint>Couldn’t load your chats. Pull down to try again.</Hint>
            ) : recentChats.length === 0 ? (
              <Hint>Tap Ask Nudge to try it the way your students do.</Hint>
            ) : (
              recentChats.map((thread, index) => (
                <Row
                  key={thread.id}
                  index={index + 1}
                  title={thread.title}
                  trailing={
                    <Text className="text-[12px] text-muted">{relativeTime(thread.updatedAt)}</Text>
                  }
                  divider={index < recentChats.length - 1}
                  chevron={false}
                  onPress={() => router.push({ pathname: "/chat/[id]", params: { id: thread.id } })}
                />
              ))
            )}
          </CourseWorkspace>
        </>
      )}

      <CourseDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        selectedKey={group?.key}
        onSelect={(next) => selectCourse(next.sections[0].id)}
      />
    </Screen>
  );
}
