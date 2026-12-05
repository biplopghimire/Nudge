import type { StudentCourseSummary } from "@api";
import { router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import { useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { AskBar } from "@/components/home/ask-bar";
import { CourseCarousel } from "@/components/home/course-carousel";
import { HomeHero } from "@/components/home/home-hero";
import { Icon } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { ACCESSORY_RISE, PILL_HEIGHT } from "@/components/ui/tab-bar";
import { Tappable } from "@/components/ui/tappable";
import { useAuth } from "@/lib/auth";
import { accessoryFor, studentMood } from "@/lib/axolotl-mood";
import { carouselOrder } from "@/lib/course-look";
import { greetingDate, initials } from "@/lib/format";
import { springs } from "@/lib/motion";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { useStudentCourses } from "@/lib/queries";
import { startChat } from "@/lib/start-chat";
import { type TabBarAccessory, useTabBarAccessory } from "@/lib/tab-bar-accessory";

/** How long the axolotl celebrates after a refresh lands. */
const CELEBRATE_MS = 900;

/**
 * Student Home: the axolotl leads with what's due next and an offer to start it, then the
 * courses as a curved carousel of glass cards, the one due soonest in the middle. Ask Nudge
 * floats above the tabs and asks about whichever course is in the middle.
 */
export default function Home() {
  const { user } = useAuth();
  const { data, isLoading, refetch } = useStudentCourses();
  const pullToRefresh = usePullToRefresh(refetch);
  const upNext = data?.upNext ?? null;
  const { courses, start } = useMemo(
    () => carouselOrder(data?.courses ?? [], upNext?.courseId),
    [data?.courses, upNext?.courseId]
  );

  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focused = courses.find((c) => c.id === focusedId) ?? courses[start];

  // Starting a chat in a course; about the work due, when that's the course's.
  const openCourse = (course: StudentCourseSummary) =>
    upNext && upNext.courseId === course.id
      ? startChat({
          courseId: course.id,
          courseCode: course.code,
          assignmentId: upNext.id,
          title: upNext.shortTitle,
        })
      : startChat({ courseId: course.id, courseCode: course.code, title: "New chat" });

  // The axolotl stretches with the pull, thinks while it refreshes, and hops when it lands.
  const pull = useSharedValue(0);
  const dragging = useRef(false);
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

  // Ask Nudge is a full bar at the top of the page and shrinks to a bubble once scrolled.
  const collapse = useSharedValue(0);
  const collapsed = useRef(false);
  const askId = focused?.id;
  const askCode = focused?.code;
  const several = courses.length > 1;
  const askBar = useMemo<TabBarAccessory | null>(
    () =>
      askId && askCode
        ? ({ pillWidth }) => (
            <AskBar
              collapse={collapse}
              pillWidth={pillWidth}
              label={several ? `Ask about ${askCode}…` : undefined}
              onPress={() => startChat({ courseId: askId, courseCode: askCode, title: "New chat" })}
            />
          )
        : null,
    [askId, askCode, several, collapse]
  );
  useTabBarAccessory("home", askBar);

  const now = new Date();
  const mood = studentMood({ upNext, hasCourses: courses.length > 0, now });

  return (
    <Screen
      tabBar
      refreshControl={<RefreshControl {...pullToRefresh} tintColor="transparent" />}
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
        const next = collapsed.current ? y > 24 : y > 56;
        if (next !== collapsed.current) {
          collapsed.current = next;
          collapse.set(withSpring(next ? 1 : 0, springs.smooth));
        }
      }}
      scrollEventThrottle={16}
    >
      <View className="mb-4 flex-row items-center justify-end">
        <Tappable
          onPress={() => router.navigate("/profile")}
          className="h-10 w-10 items-center justify-center rounded-full bg-surface-secondary"
          accessibilityLabel="Profile"
        >
          <Text className="text-[14px] font-semibold text-foreground">
            {initials(user?.name ?? "")}
          </Text>
        </Tappable>
      </View>

      <HomeHero
        title="Ready to work?"
        caption={greetingDate()}
        mood={mood}
        state={pullToRefresh.refreshing ? "thinking" : celebrating ? "happy" : undefined}
        accessory={accessoryFor(now)}
        stretch={pull}
        swimKey="home"
        onBubble={
          upNext
            ? () =>
                startChat({
                  courseId: upNext.courseId,
                  courseCode: upNext.courseCode,
                  assignmentId: upNext.id,
                  title: upNext.shortTitle,
                })
            : undefined
        }
      />

      {isLoading ? (
        <Skeleton className="mt-8 h-72 rounded-[30px]" />
      ) : courses.length > 0 ? (
        <>
          <View className="mb-1 mt-7 flex-row items-center justify-between">
            <Text className="text-[13px] font-semibold uppercase tracking-wider text-muted">
              Courses
            </Text>
            <Tappable
              onPress={() => router.push("/join")}
              hitSlop={10}
              className="flex-row items-center gap-1"
              accessibilityRole="button"
              accessibilityLabel="Add course"
            >
              <Icon name="plus" size={12} color="accent" />
              <Text className="text-[14px] font-semibold text-accent">Add</Text>
            </Tappable>
          </View>
          <CourseCarousel
            courses={courses}
            start={start}
            dueSoonId={upNext?.courseId}
            onFocus={(course) => setFocusedId(course.id)}
            onOpen={openCourse}
          />
          {/* Room for Ask Nudge above the tabs, so the page's end is never under it. */}
          <View style={{ height: PILL_HEIGHT + ACCESSORY_RISE }} />
        </>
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
