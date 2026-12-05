/**
 * The student's chat sidebar: slides in from the left over a chat and lists
 * their other chats in the same class, the one shown in the chat's header.
 * Picking one closes the sidebar and swaps it in; the pencil starts a new chat
 * in that class.
 */
import { router } from "expo-router";
import { SearchField, Skeleton } from "heroui-native";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/screen";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Tappable } from "@/components/ui/tappable";
import { courseChatGroups } from "@/lib/chat-history";
import { relativeTime } from "@/lib/format";
import { useThreads } from "@/lib/queries";
import type { ChatDraft } from "@/lib/start-chat";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The class the open chat belongs to. Only its chats are listed. */
  courseId?: string;
  courseCode: string;
  /** The open chat, highlighted in the list. Null for a new chat that isn't saved yet. */
  activeId: string | null;
  /** Show a saved chat in place of the open one. */
  onOpenChat: (id: string) => void;
  /** Show a new chat in this class in place of the open one. */
  onNewChat: (draft: ChatDraft) => void;
};

export function ChatDrawer({ open, onClose, ...rest }: Props) {
  return (
    <SideDrawer open={open} onClose={onClose}>
      <DrawerContent onClose={onClose} {...rest} />
    </SideDrawer>
  );
}

function DrawerContent({ onClose, courseId, courseCode, activeId, onOpenChat, onNewChat }: Omit<Props, "open">) {
  const { data, isLoading } = useThreads();
  const [query, setQuery] = useState("");
  const groups = useMemo(() => courseChatGroups(data?.threads ?? [], courseId, query), [data, courseId, query]);

  function open(id: string) {
    if (id === activeId) return onClose();
    onOpenChat(id);
  }

  function newChat() {
    // Already on an unsaved chat: it is the new chat.
    if (activeId === null || !courseId) return onClose();
    onNewChat({ courseId, courseCode, title: "New chat" });
  }

  return (
    <View className="flex-1">
      <View className="mb-5 flex-row items-center justify-between px-5">
        <View className="flex-1">
          <Text className="text-[26px] font-bold tracking-tight text-foreground" accessibilityRole="header">
            Chats
          </Text>
          {courseCode ? <Text className="text-[13px] font-medium text-muted">in {courseCode}</Text> : null}
        </View>
        <IconButton icon="compose" label={`New chat in ${courseCode}`} tone="accent" onPress={newChat} />
      </View>

      <View className="px-5">
        <SearchField value={query} onChange={setQuery}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search chats" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-3 pb-4"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <View className="gap-2 px-2 pt-4">
            <Skeleton className="h-14 rounded-2xl" />
            <Skeleton className="h-14 rounded-2xl" />
          </View>
        ) : groups.length === 0 ? (
          <Text className="px-2 py-4 text-[15px] text-muted">
            {query.trim() ? `No chats match “${query.trim()}”.` : `No chats in ${courseCode} yet.`}
          </Text>
        ) : (
          groups.map(([label, threads]) => (
            <View key={label}>
              <Text className="mb-1 mt-4 px-2 text-[13px] font-medium text-muted">{label}</Text>
              {threads.map((thread) => {
                const active = thread.id === activeId;
                return (
                  <Tappable
                    key={thread.id}
                    onPress={() => open(thread.id)}
                    scale={0.98}
                    className={`rounded-2xl px-4 py-3 ${active ? "bg-mint-soft" : ""}`}
                    style={{ borderCurve: "continuous" }}
                    accessibilityRole="button"
                    accessibilityLabel={`${thread.title}, ${relativeTime(thread.updatedAt)}`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text className="text-[17px] font-semibold text-foreground" numberOfLines={1}>
                      {thread.title}
                    </Text>
                    <Text className="mt-0.5 text-[13px] text-muted">{relativeTime(thread.updatedAt)}</Text>
                  </Tappable>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>

      <View className="mx-5 border-t border-separator pt-2">
        <Tappable
          onPress={() => {
            onClose();
            router.navigate("/home");
          }}
          className="flex-row items-center gap-3 py-3"
          accessibilityRole="button"
        >
          <Icon name="home" size={20} color="muted" />
          <Text className="text-[16px] font-medium text-muted">Home</Text>
        </Tappable>
      </View>
    </View>
  );
}
