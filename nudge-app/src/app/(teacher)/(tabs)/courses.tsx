import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import { useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { AskBar } from "@/components/home/ask-bar";
import { CourseDrawer } from "@/components/teacher/course-drawer";
import { CourseWorkspace } from "@/components/teacher/course-workspace";
import { HomeHero } from "@/components/home/home-hero";
import { ReportsRow } from "@/components/teacher/reports-row";
import { TrendingBubbles } from "@/components/teacher/trending-bubbles";
import { Icon } from "@/components/ui/icon";
import { ACCESSORY_RISE, PILL_HEIGHT } from "@/components/ui/tab-bar";
import { EmptyState, Row } from "@/components/ui/list";
import { IconButton, Screen, SectionLabel } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { accessoryFor, homeMood } from "@/lib/axolotl-mood";
import { groupCourses } from "@/lib/course-groups";
import { relativeTime } from "@/lib/format";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import {
  keys,
  useReports,
  useTeacherCourse,
  useTeacherCourses,
  useThreads,
  useTrending,
} from "@/lib/queries";
import { selectCourse, useSelectedCourse } from "@/lib/selected-course";
import { type TabBarAccessory, useTabBarAccessory } from "@/lib/tab-bar-accessory";
import { springs } from "@/lib/motion";
import { startChat } from "@/lib/start-chat";

/** How many of the teacher's latest chats Home shows. */
const RECENT_CHATS = 3;
/** How long the axolotl celebrates after a refresh lands. */
const CELEBRATE_MS = 900;

/**
 * Teacher Home is the course picked in the sidebar (first current one to start), one section
 * at a time. The axolotl leads: it says, in one line, whether anything needs the teacher, and
 * plays along (pull to refresh, switching sections, taps). Below it, what students are asking
 * this week as bubbles, then the materials; Ask Nudge floats above the tab bar.
 */
export default function Courses() {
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
  const course = useTeacherCourse(section?.id ?? "");
  const mine = <T extends { courseId: string }>(items: T[] | undefined) =>
    section ? (items ?? []).filter((item) => item.courseId === section.id) : [];
  const courseReports = mine(reports.data?.reports);
  const unread = courseReports.filter((r) => r.unread).length;
  const topics = mine(trending.data?.topics);
  const recentChats = mine(threads.data?.threads).slice(0, RECENT_CHATS);
  const materials = course.data?.materials;

  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([
      refetch(),
      reports.refetch(),
      trending.refetch(),
      threads.refetch(),
      section ? client.refetchQueries({ queryKey: keys.teacherCourse(section.id) }) : null,
    ])
  );

  // The axolotl stretches with the pull, thinks while it refreshes, and hops when it lands.
  const pull = useSharedValue(0);
  const dragging = useRef(false);
  const addFilesRef = useRef<(() => void) | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const wasRefreshing = useRef(false);
  useEffect(() => {
    if (wasRefreshing.current && !pullToRefresh.refreshing) {
      setCelebrating(true);
      const timer = setTimeout(() => setCelebrating(false), CELEBRATE_MS);
      wasRefreshing.current = false;
      return () => clearTimeout(timer);
    }
    wasRefreshing.current = pullToRefresh.refreshing;
  }, [pullToRefresh.refreshing]);

  const askCourseId = section?.id;
  const askCourseCode = group?.code;
  // Ask Nudge is a full bar at the top of the page and shrinks to a bubble once scrolled.
  const collapse = useSharedValue(0);
  const collapsed = useRef(false);
  const askBar = useMemo<TabBarAccessory | null>(
    () =>
      askCourseId && askCourseCode
        ? ({ pillWidth }) => (
            <AskBar
              collapse={collapse}
              pillWidth={pillWidth}
              onPress={() =>
                startChat({
                  courseId: askCourseId,
                  courseCode: askCourseCode,
                  title: "Teacher chat",
                })
              }
            />
          )
        : null,
    [askCourseId, askCourseCode, collapse]
  );
  useTabBarAccessory("courses", askBar);

  const now = new Date();
  const mood = homeMood({
    unread,
    processing: (materials ?? []).filter((m) => m.status === "processing").length,
    noMaterials: !!materials && materials.length === 0,
    isPast: !!group && !group.isCurrent,
    now,
  });
  const joinCode = course.data?.course.joinCode;
  const courseName = group && section ? `${group.code} · ${section.section}` : "";
  const openReports = () =>
    section &&
    router.push({ pathname: "/reports", params: { courseIds: section.id, course: courseName } });

  return (
    <View className="flex-1 bg-background">
      <Screen
        tabBar
        refreshControl={<RefreshControl {...pullToRefresh} tintColor="transparent" />}
        // Stretch only while the finger pulls: once it lets go, the axolotl lands at once, even
        // while the page is held open for the refresh or springs back after it.
        onScrollBeginDrag={() => {
          dragging.current = true;
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
          pull.set(withTiming(0, { duration: 160 }));
        }}
        onScroll={(event) => {
          const y = event.nativeEvent.contentOffset.y;
          if (dragging.current) pull.set(Math.max(0, -y));
          // A little hysteresis, so it doesn't flicker right at the line.
          const next = collapsed.current ? y > 24 : y > 56;
          if (next !== collapsed.current) {
            collapsed.current = next;
            collapse.set(withSpring(next ? 1 : 0, springs.smooth));
          }
        }}
        scrollEventThrottle={16}
      >
        <View className="mb-4 flex-row items-center gap-2">
          <IconButton icon="menu" label="Open course sidebar" onPress={() => setDrawerOpen(true)} />
          <View style={{ flexGrow: 1 }} />
          {joinCode && section ? (
            <Tappable
              onPress={() =>
                router.push({
                  pathname: "/course/[id]/share",
                  params: {
                    id: section.id,
                    code: joinCode,
                    name: courseName,
                    ...(materials && materials.length === 0 ? { noMaterials: "1" } : {}),
                  },
                })
              }
              hitSlop={6}
              className="h-10 flex-row items-center gap-2 rounded-full bg-surface-secondary px-4"
              accessibilityRole="button"
              accessibilityLabel={`Join code ${joinCode}. Share it`}
            >
              <Text className="text-[15px] font-bold tracking-[2px] text-foreground">
                {joinCode}
              </Text>
              <Icon name="share" size={13} color="accent" />
            </Tappable>
          ) : null}
          {section ? (
            <IconButton
              icon="sliders"
              label="Options"
              onPress={() =>
                router.push({ pathname: "/course/[id]/options", params: { id: section.id } })
              }
            />
          ) : null}
        </View>

        {isLoading ? (
          <Skeleton className="h-48 rounded-[32px]" />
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
            <HomeHero
              title={group.sections.length > 1 ? group.code : courseName}
              subtitle={group.name}
              caption={`${group.semester} · ${section.studentCount} ${section.studentCount === 1 ? "student" : "students"}${group.isCurrent ? "" : " · Past"}`}
              mood={mood}
              state={pullToRefresh.refreshing ? "thinking" : celebrating ? "happy" : undefined}
              accessory={accessoryFor(now)}
              stretch={pull}
              swimKey={section.id}
              onBubble={
                mood.action === "reports"
                  ? openReports
                  : mood.action === "add"
                    ? () => addFilesRef.current?.()
                    : undefined
              }
            />
            {group.sections.length > 1 ? (
              <View className="mt-4">
                <Segmented
                  options={group.sections.map((s) => ({ value: s.id, label: s.section }))}
                  value={section.id}
                  onChange={selectCourse}
                />
              </View>
            ) : null}

            <CourseWorkspace key={section.id} id={section.id} addFilesRef={addFilesRef}>
              <TrendingBubbles
                topics={topics}
                isLoading={trending.isLoading}
                isError={trending.isError}
              />
            </CourseWorkspace>

            {recentChats.length > 0 ? (
              <>
                <SectionLabel>Your chats</SectionLabel>
                {recentChats.map((thread, index) => (
                  <Row
                    key={thread.id}
                    index={index + 1}
                    title={thread.title}
                    trailing={
                      <Text className="text-[12px] text-muted">
                        {relativeTime(thread.updatedAt)}
                      </Text>
                    }
                    divider={index < recentChats.length - 1}
                    chevron={false}
                    onPress={() =>
                      router.push({ pathname: "/chat/[id]", params: { id: thread.id } })
                    }
                  />
                ))}
              </>
            ) : null}

            {/* Flagged answers that are all read stay a tap away; unread ones lead in the hero. */}
            {unread === 0 && courseReports.length > 0 ? (
              <View className="mt-6">
                <ReportsRow
                  reportCount={courseReports.length}
                  unread={0}
                  courseIds={[section.id]}
                  course={courseName}
                />
              </View>
            ) : null}
            {/* Room for Ask Nudge above the tabs, so the page's end is never under it. */}
            <View style={{ height: PILL_HEIGHT + ACCESSORY_RISE }} />
          </>
        )}

        <CourseDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          selectedKey={group?.key}
          onSelect={(next) => selectCourse(next.sections[0].id)}
        />
      </Screen>
    </View>
  );
}
