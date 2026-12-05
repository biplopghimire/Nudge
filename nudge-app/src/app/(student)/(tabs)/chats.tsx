import type { ThreadSummary } from "@api";
import { router } from "expo-router";
import { SearchField, Skeleton } from "heroui-native";
import { useMemo, useRef, useState } from "react";
import { RefreshControl, View } from "react-native";
import Animated, { useSharedValue, withSpring } from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { ChatRow } from "@/components/chats/chat-row";
import { ContinueCard } from "@/components/chats/continue-card";
import { CourseChips } from "@/components/chats/course-chips";
import { AskBar } from "@/components/home/ask-bar";
import { EmptyState } from "@/components/ui/list";
import { IconButton, LargeTitle, Screen, SectionLabel } from "@/components/ui/screen";
import { ACCESSORY_RISE, PILL_HEIGHT } from "@/components/ui/tab-bar";
import { dayGroup } from "@/lib/format";
import { enterFade, springs } from "@/lib/motion";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { useStudentCourses, useThreads } from "@/lib/queries";
import { newChatCourse, startChat } from "@/lib/start-chat";
import { type TabBarAccessory, useTabBarAccessory } from "@/lib/tab-bar-accessory";

const openChat = (thread: ThreadSummary) => router.push({ pathname: "/chat/[id]", params: { id: thread.id } });

/**
 * Chats, laid out like main's in the simple style: pills to show one course, the
 * latest chat as a large card to pick up where you left off, and the rest by day,
 * each with its course's tile. Search opens from the header, and Ask Nudge floats
 * above the tabs to start a new chat.
 */
export default function Chats() {
  const { data, isLoading, refetch } = useThreads();
  const pullToRefresh = usePullToRefresh(refetch);
  const { data: courseData } = useStudentCourses();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [course, setCourse] = useState<string | null>(null);

  const threads = useMemo(
    () => [...(data?.threads ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [data],
  );
  // Courses you're in, plus any you've chatted in, in the order you're enrolled.
  const codes = useMemo(() => {
    const enrolled = (courseData?.courses ?? []).map((c) => c.code);
    const chatted = threads.map((t) => t.courseCode).filter((code) => !enrolled.includes(code));
    return [...new Set([...enrolled, ...chatted])];
  }, [courseData, threads]);

  const q = query.trim().toLowerCase();
  const shown = threads.filter(
    (t) =>
      (!course || t.courseCode === course) &&
      (!q || t.title.toLowerCase().includes(q) || t.courseCode.toLowerCase().includes(q)),
  );
  // The latest leads as a card, unless you're searching.
  const latest = q ? null : (shown[0] ?? null);
  const rest = latest ? shown.slice(1) : shown;
  const byGroup = new Map<string, ThreadSummary[]>();
  for (const thread of rest) {
    const group = dayGroup(thread.updatedAt);
    byGroup.set(group, [...(byGroup.get(group) ?? []), thread]);
  }
  const groups = [...byGroup.entries()];

  // Ask Nudge starts a chat in the course you're looking at, else the one you chatted in last.
  const askCourse =
    (course && courseData?.courses.find((c) => c.code === course)) ||
    (courseData ? newChatCourse(courseData.courses, threads) : null);
  const askId = askCourse?.id;
  const askCode = askCourse?.code;
  const several = (courseData?.courses.length ?? 0) > 1;
  // Scrolling down shrinks the bar into a bubble beside the tabs (1); back at the top it's full width (0).
  const collapse = useSharedValue(0);
  const collapsed = useRef(false);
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
    [askId, askCode, several, collapse],
  );
  useTabBarAccessory("chats", askBar);

  let index = 0;
  return (
    <Screen
      tabBar
      refreshControl={<RefreshControl {...pullToRefresh} />}
      onScroll={(event) => {
        const y = event.nativeEvent.contentOffset.y;
        const next = collapsed.current ? y > 24 : y > 56;
        if (next !== collapsed.current) {
          collapsed.current = next;
          collapse.set(withSpring(next ? 1 : 0, springs.smooth));
        }
      }}
      scrollEventThrottle={16}
    >
      <LargeTitle
        title="Chats"
        trailing={
          <IconButton
            icon={searching ? "close" : "search"}
            label={searching ? "Close search" : "Search chats"}
            onPress={() => {
              if (searching) setQuery("");
              setSearching(!searching);
            }}
          />
        }
      />

      {searching ? (
        <Animated.View entering={enterFade} className="mb-1">
          <SearchField value={query} onChange={setQuery}>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search chats" autoFocus />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
        </Animated.View>
      ) : null}

      {codes.length > 1 ? <CourseChips codes={codes} value={course} onChange={setCourse} /> : null}

      {isLoading ? (
        <View className="mt-4 gap-3">
          <Skeleton className="h-[156px] rounded-[28px]" />
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </View>
      ) : shown.length === 0 ? (
        <EmptyState
          art={<NudgeMark size={72} />}
          title={q ? "No chats match" : course ? `No ${course} chats yet` : "No chats yet"}
          body={q ? "Try a different word." : "Ask Nudge below to start one."}
        />
      ) : (
        <>
          {latest ? <ContinueCard thread={latest} onPress={() => openChat(latest)} /> : null}
          {groups.map(([group, items]) => (
            <View key={group}>
              <SectionLabel>{group}</SectionLabel>
              {items.map((thread) => (
                <ChatRow key={thread.id} thread={thread} index={index++} onPress={() => openChat(thread)} />
              ))}
            </View>
          ))}
        </>
      )}
      {/* Room for Ask Nudge above the tabs, so the list's end is never under it. */}
      <View style={{ height: PILL_HEIGHT + ACCESSORY_RISE }} />
    </Screen>
  );
}
