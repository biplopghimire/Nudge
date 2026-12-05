import type { ThreadSummary } from "@api";
import { router } from "expo-router";
import { SearchField, Skeleton } from "heroui-native";
import { useMemo, useState } from "react";
import { RefreshControl, View } from "react-native";
import Animated from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { ChatRow } from "@/components/chats/chat-row";
import { ContinueCard } from "@/components/chats/continue-card";
import { CourseChips } from "@/components/chats/course-chips";
import { EmptyState } from "@/components/ui/list";
import { IconButton, LargeTitle, Screen, SectionLabel } from "@/components/ui/screen";
import { dayGroup } from "@/lib/format";
import { enterFade } from "@/lib/motion";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { useStudentCourses, useThreads } from "@/lib/queries";
import { newChatCourse, startChat } from "@/lib/start-chat";

const openChat = (thread: ThreadSummary) => router.push({ pathname: "/chat/[id]", params: { id: thread.id } });

/**
 * Chats, laid out like main's in the simple style: pills to show one course, the
 * latest chat as a large card to pick up where you left off, and the rest by day,
 * each with its course's tile. Search opens from the header.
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

  function newChat() {
    // Courses are normally cached from Home. If they haven't loaded, Home is where to pick one.
    if (!courseData) return router.navigate("/home");
    // With one course picked, the new chat goes there.
    const target =
      courseData.courses.find((c) => c.code === course) ?? newChatCourse(courseData.courses, threads);
    if (!target) return router.push("/join");
    startChat({ courseId: target.id, courseCode: target.code, title: "New chat" });
  }

  let index = 0;
  return (
    <Screen tabBar refreshControl={<RefreshControl {...pullToRefresh} />}>
      <LargeTitle
        title="Chats"
        trailing={
          <View className="flex-row gap-2">
            <IconButton
              icon={searching ? "close" : "search"}
              label={searching ? "Close search" : "Search chats"}
              onPress={() => {
                if (searching) setQuery("");
                setSearching(!searching);
              }}
            />
            <IconButton icon="compose" label="New chat" tone="accent" onPress={newChat} />
          </View>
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
          body={q ? "Try a different word." : "Tap the pencil above to start one."}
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
    </Screen>
  );
}
