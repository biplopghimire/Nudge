import type { FlagReason, GetThreadResponse, Message } from "@api";
import type { LegendListRef } from "@legendapp/list/react-native";
import {
  KeyboardAwareLegendList,
  useKeyboardChatComposerInset,
  useKeyboardScrollToEnd,
} from "@legendapp/list/keyboard";
import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Skeleton, useToast } from "heroui-native";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  KeyboardStickyView,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import Animated, { FadeIn, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AttachSheet, type AttachChoice } from "@/components/chat/attach-sheet";
import { ChatCourse } from "@/components/chat/chat-course";
import { ChatDrawer } from "@/components/chat/chat-drawer";
import { ClassSwitcher } from "@/components/chat/class-switcher";
import { Composer, ComposerBackdrop, type PendingAttachment } from "@/components/chat/composer";
import { CourseGlow } from "@/components/chat/course-glow";
import { EmptyChat } from "@/components/chat/empty-chat";
import { FlagSheet } from "@/components/chat/flag-sheet";
import { MessageMenu } from "@/components/chat/message-menu";
import { type Anchor, ReplyVersions, SentMessage } from "@/components/chat/messages";
import { NewReplyPill } from "@/components/chat/new-reply-pill";
import { Thinking } from "@/components/chat/thinking";
import { Badge } from "@/components/ui/list";
import { BackButton, IconButton } from "@/components/ui/screen";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";
import { pendingPhoto } from "@/lib/pending-photo";
import { keys, useThread } from "@/lib/queries";
import { firstVersionId, groupReplies } from "@/lib/reply-versions";
import { NEW_CHAT_ID, type ChatDraft } from "@/lib/start-chat";
import { isThanks } from "@/lib/thanks";

type Item =
  | { kind: "message"; id: string; message: Message; localUri?: string; pending?: boolean }
  | { kind: "reply"; id: string; versions: Message[] } // every version a retry made, oldest first
  | { kind: "thinking"; id: "thinking"; withPhoto: boolean };

/** The message shown right away while the real one is sent. */
function draftMessage(threadId: string, role: Message["role"], content: string): Message {
  const now = new Date();
  return {
    id: `local-${now.getTime()}`,
    threadId,
    role,
    content,
    attachment: null,
    citations: [],
    createdAt: now.toISOString(),
    flagged: false,
    retryOf: null,
  };
}

const SUGGESTIONS = [
  "Explain the last lecture",
  "Where's this in the slides?",
  "I'm stuck, give me a hint",
];

export default function Chat() {
  const { id: routeId, ...draft } = useLocalSearchParams<{ id: string } & Partial<ChatDraft>>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const client = useQueryClient();
  const { toast } = useToast();
  // A new chat has no id until its first message is sent, so backing out saves nothing.
  const [threadId, setThreadId] = useState<string | null>(routeId === NEW_CHAT_ID ? null : routeId);
  const [draftKey] = useState(() => `draft-${Date.now()}`);
  const photoKey = threadId ?? draftKey;
  const { data, isLoading } = useThread(threadId);
  // A class picked from the header's "Switch class" menu, which only a new chat can use.
  const [switched, setSwitched] = useState<{ courseId: string; courseCode: string } | null>(null);
  // Switching class drops the assignment the chat was started from, since it belongs to the old class.
  const chat = switched
    ? { ...switched, assignmentId: undefined, title: "New chat" }
    : {
        courseId: draft.courseId,
        courseCode: draft.courseCode ?? "",
        assignmentId: draft.assignmentId,
        title: draft.title ?? "New chat",
      };

  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sending, setSending] = useState<{ message: Message; localUri?: string } | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [anchorIndex, setAnchorIndex] = useState<number | undefined>(undefined);
  const [retryingId, setRetryingId] = useState<string | null>(null); // the reply being retried (its first version's id)
  // The version picked with a reply's 1/2 switcher, by its first version's id. Unpicked replies show their newest.
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [flagId, setFlagId] = useState<string | null>(null); // the reply being reported
  // The long-pressed message and where it is, for its menu.
  const [menu, setMenu] = useState<{ message: Message; anchor: Anchor } | null>(null);
  // A reply that landed while you were scrolled up, until you scroll down to it.
  const [unseenReply, setUnseenReply] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const listRef = useRef<LegendListRef>(null);
  const isNearEnd = () => listRef.current?.getState().isNearEnd ?? true;
  // The new-reply pill goes once you scroll down to the reply yourself.
  useEffect(() => {
    if (!unseenReply) return;
    return listRef.current?.getState().listen("isNearEnd", (near) => {
      if (near) setUnseenReply(false);
    });
  }, [unseenReply]);
  const composerRef = useRef<ComponentRef<typeof View>>(null);
  const { contentInsetEndAdjustment, onComposerLayout } = useKeyboardChatComposerInset(
    listRef,
    composerRef as unknown as Parameters<typeof useKeyboardChatComposerInset>[1],
    64
  );
  const { freeze, scrollMessageToEnd } = useKeyboardScrollToEnd({ listRef });

  // The composer rises with the keyboard (by its height minus the bottom inset), so the empty
  // state gives up the same space and scrolls above the composer instead of hiding behind it.
  const { height: keyboardHeight } = useReanimatedKeyboardAnimation();
  const emptyKeyboardSpace = useAnimatedStyle(() => ({
    marginBottom: Math.max(0, -keyboardHeight.value - insets.bottom),
  }));

  // Pick up a photo taken on the camera screen.
  useFocusEffect(
    useCallback(() => {
      const photo = pendingPhoto.take(photoKey);
      if (photo)
        setAttachment({ uri: photo.uri, name: "work.jpg", type: "image/jpeg", source: "camera" });
    }, [photoKey, setAttachment])
  );

  const items = useMemo<Item[]>(() => {
    const list: Item[] = groupReplies(data?.messages ?? []);
    if (sending) {
      list.push({
        kind: "message",
        id: sending.message.id,
        message: sending.message,
        localUri: sending.localUri,
        pending: true,
      });
      list.push({ kind: "thinking", id: "thinking", withPhoto: !!sending.localUri });
    }
    return list;
  }, [data, sending]);

  /** Save a new chat on its first message. */
  async function createThread(): Promise<string> {
    const { thread } = await api.createThread({
      courseId: chat.courseId!,
      assignmentId: chat.assignmentId,
      title: chat.title,
    });
    client.setQueryData<GetThreadResponse>(keys.thread(thread.id), { thread, messages: [] });
    setThreadId(thread.id);
    router.setParams({ id: thread.id });
    return thread.id;
  }

  async function send(content = text) {
    const question = content.trim();
    if ((!question && !attachment) || sending || retryingId || !user) return;
    const outgoing = attachment;
    const optimistic = draftMessage(threadId ?? draftKey, user.role, question);
    setText("");
    setAttachment(null);
    setAnchorIndex(items.length);
    setSending({ message: optimistic, localUri: outgoing?.uri });
    requestAnimationFrame(() => scrollMessageToEnd({ animated: true, closeKeyboard: false }));

    try {
      const id = threadId ?? (await createThread());
      const response = await api.sendMessage(
        id,
        question,
        outgoing
          ? {
              file: { uri: outgoing.uri, name: outgoing.name, type: outgoing.type },
              source: outgoing.source,
            }
          : undefined
      );
      client.setQueryData<GetThreadResponse>(keys.thread(id), (old) =>
        old ? { ...old, messages: [...old.messages, response.sentMessage, response.reply] } : old
      );
      setRevealId(response.reply.id);
      if (!isNearEnd()) setUnseenReply(true);
      // The server names a new chat after its first message, so fetch the new title.
      if (!data?.messages.length) client.invalidateQueries({ queryKey: keys.thread(id) });
      client.invalidateQueries({ queryKey: keys.threads });
    } catch (error) {
      haptics.error();
      setText(question);
      setAttachment(outgoing);
      toast.show({
        variant: "danger",
        label:
          error instanceof ApiError && error.code === "nudge_busy"
            ? "Nudge is busy"
            : "Message not sent",
        description: error instanceof ApiError ? error.message : "Try again in a moment.",
      });
    } finally {
      setSending(null);
    }
  }

  /** Ask again for the latest reply. The new answer is another version: the earlier ones stay a tap away. */
  async function retry(message: Message) {
    if (!threadId || retryingId || sending) return;
    const first = firstVersionId(message);
    haptics.press();
    setRetryingId(first);
    try {
      const { reply } = await api.retryReply(threadId, message.id);
      client.setQueryData<GetThreadResponse>(keys.thread(threadId), (old) =>
        old ? { ...old, messages: [...old.messages, reply] } : old
      );
      setPicked(({ [first]: _, ...rest }) => rest); // show the new version
      setRevealId(reply.id);
      if (!isNearEnd()) setUnseenReply(true);
      client.invalidateQueries({ queryKey: keys.threads });
    } catch (error) {
      haptics.error();
      toast.show({
        variant: "danger",
        label:
          error instanceof ApiError && error.code === "nudge_busy"
            ? "Nudge is busy"
            : "Couldn't retry",
        description: error instanceof ApiError ? error.message : "Try again in a moment.",
      });
    } finally {
      setRetryingId(null);
    }
  }

  async function report(reason: FlagReason, note: string) {
    if (!flagId || !threadId) return;
    try {
      const { officeHours } = await api.flagMessage(flagId, reason, note || undefined);
      haptics.success();
      client.setQueryData<GetThreadResponse>(keys.thread(threadId), (old) =>
        old
          ? {
              ...old,
              messages: old.messages.map((m) => (m.id === flagId ? { ...m, flagged: true } : m)),
            }
          : old
      );
      toast.show({
        label: "Thanks, your teacher will take a look",
        description: officeHours
          ? `You can also bring it to office hours: ${officeHours}`
          : undefined,
      });
    } catch (error) {
      haptics.error();
      toast.show({
        variant: "danger",
        label: "Couldn't send the report",
        description: error instanceof ApiError ? error.message : undefined,
      });
      throw error;
    }
  }

  async function choose(choice: AttachChoice) {
    if (choice === "canvas") return; // course materials only, never offered in chat
    if (choice === "camera") {
      router.push({
        pathname: "/camera",
        params: { threadId: photoKey, title: thread?.title ?? "" },
      });
      return;
    }
    if (choice === "library") {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      const asset = result.canceled ? null : result.assets[0];
      if (asset)
        setAttachment({
          uri: asset.uri,
          name: asset.fileName ?? "photo.jpg",
          type: asset.mimeType ?? "image/jpeg",
          source: "library",
        });
      return;
    }
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (asset)
      setAttachment({
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType ?? "application/pdf",
        source: "files",
      });
  }

  const thread =
    data?.thread ?? (threadId ? undefined : { title: chat.title, courseCode: chat.courseCode });
  const empty = !isLoading && items.length === 0;
  const lastMessage = data?.messages.at(-1);
  // The list redraws a row only when its item or this changes, so it holds what the rows show besides their messages.
  const rowState = useMemo(
    () => ({ picked, retryingId, revealId }),
    [picked, retryingId, revealId]
  );
  const latestReplyId =
    !sending && lastMessage?.role === "nudge" ? firstVersionId(lastMessage) : null;
  // The newest reply celebrates when it answers a thank-you, but only as it arrives, not on reopening.
  const messages = data?.messages ?? [];
  const asked = messages.findLast((m) => m.role !== "nudge");
  const cheerId =
    latestReplyId && revealId === lastMessage?.id && asked && isThanks(asked.content)
      ? latestReplyId
      : null;
  const courseCode = thread?.courseCode ?? chat.courseCode;

  const menuMessage = menu?.message;
  const menuItems = menuMessage
    ? [
        {
          label: "Copy",
          icon: "copy" as const,
          onPress: async () => {
            await Clipboard.setStringAsync(menuMessage.content);
            toast.show({ label: "Copied", variant: "default", duration: 1400 });
          },
        },
        ...(menuMessage.role === "nudge" &&
        user?.role === "student" &&
        !menuMessage.flagged &&
        !menuMessage.id.startsWith("local-")
          ? [
              {
                label: "Report",
                icon: "flag" as const,
                danger: true,
                onPress: () => setFlagId(menuMessage.id),
              },
            ]
          : []),
      ]
    : [];

  return (
    <ChatCourse.Provider value={courseCode}>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        <CourseGlow />
        <View className="flex-row items-center gap-3 px-4 pb-3 pt-1">
          <BackButton />
          {user?.role === "student" ? (
            <IconButton icon="menu" label="Open chat sidebar" onPress={() => setDrawerOpen(true)} />
          ) : null}
          <View className="flex-1">
            {thread ? (
              <Animated.View entering={FadeIn} className="flex-row items-center gap-2">
                {/* For students the title takes the spare width, which pushes the class pill to the right edge. */}
                <Text
                  className={`${user?.role === "student" ? "flex-1" : "shrink"} text-[17px] font-semibold text-foreground`}
                  numberOfLines={1}
                >
                  {thread.title}
                </Text>
                {user?.role === "student" ? (
                  <ClassSwitcher
                    courseId={chat.courseId}
                    courseCode={thread.courseCode}
                    locked={!!threadId || !!sending}
                    onSwitch={(course) =>
                      setSwitched(
                        course.id === draft.courseId
                          ? null
                          : { courseId: course.id, courseCode: course.code }
                      )
                    }
                  />
                ) : (
                  <Badge tone="mint">{thread.courseCode}</Badge>
                )}
              </Animated.View>
            ) : (
              <Skeleton className="h-5 w-40 rounded-md" />
            )}
          </View>
        </View>

        {empty ? (
          <Animated.View style={[{ flex: 1 }, emptyKeyboardSpace]}>
            <Animated.ScrollView
              entering={FadeIn.duration(300)}
              contentContainerStyle={{
                flexGrow: 1,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 24,
                paddingVertical: 24,
              }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
            >
              <EmptyChat
                courseCode={thread?.courseCode}
                typed={text.length}
                suggestions={SUGGESTIONS}
                onPick={(s) => send(s)}
              />
            </Animated.ScrollView>
          </Animated.View>
        ) : (
          <KeyboardAwareLegendList
            ref={listRef}
            data={items}
            keyExtractor={(item) => item.id}
            extraData={rowState}
            estimatedItemSize={120}
            renderItem={({ item }) =>
              item.kind === "thinking" ? (
                <Thinking withPhoto={item.withPhoto} />
              ) : item.kind === "reply" ? (
                <ReplyVersions
                  versions={item.versions}
                  picked={picked[item.id]}
                  onPick={(index) => {
                    setRevealId(null);
                    setPicked((p) => ({ ...p, [item.id]: index }));
                  }}
                  revealId={revealId}
                  viewerRole={user?.role ?? "student"}
                  onRetry={item.id === latestReplyId ? retry : undefined}
                  retrying={retryingId === item.id}
                  onFlag={user?.role === "student" ? (message) => setFlagId(message.id) : undefined}
                  live={item.id === latestReplyId}
                  cheer={item.id === cheerId}
                  onMenu={(message, anchor) => setMenu({ message, anchor })}
                />
              ) : (
                <SentMessage
                  message={item.message}
                  localUri={item.localUri}
                  pending={item.pending}
                  onMenu={
                    item.pending
                      ? undefined
                      : (anchor) => setMenu({ message: item.message, anchor })
                  }
                />
              )
            }
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12 }}
            initialScrollAtEnd
            maintainScrollAtEnd
            maintainVisibleContentPosition
            anchoredEndSpace={anchorIndex !== undefined ? { anchorIndex } : undefined}
            contentInsetEndAdjustment={contentInsetEndAdjustment}
            freeze={freeze}
            keyboardDismissMode="interactive"
            keyboardOffset={insets.bottom}
            style={{ flex: 1 }}
          />
        )}

        <KeyboardStickyView
          offset={{ closed: 0, opened: insets.bottom }}
          style={empty ? undefined : { position: "absolute", left: 0, right: 0, bottom: 0 }}
        >
          <View style={{ paddingBottom: insets.bottom }} onLayout={onComposerLayout}>
            {/* Messages only scroll under the composer once there are some. */}
            {empty ? null : <ComposerBackdrop />}
            {unseenReply ? (
              <View
                pointerEvents="box-none"
                style={{ position: "absolute", left: 0, right: 0, top: -52 }}
              >
                <NewReplyPill
                  onPress={() => {
                    setUnseenReply(false);
                    listRef.current?.scrollToEnd({ animated: true });
                  }}
                />
              </View>
            ) : null}
            <Composer
              ref={composerRef}
              value={text}
              onChangeText={setText}
              onSend={() => send()}
              onPlus={() => setSheetOpen(true)}
              attachment={attachment}
              onRemoveAttachment={() => setAttachment(null)}
              busy={!!sending || !!retryingId}
              placeholder={courseCode ? `Ask about ${courseCode}…` : undefined}
            />
          </View>
        </KeyboardStickyView>

        <AttachSheet isOpen={sheetOpen} onOpenChange={setSheetOpen} onChoose={choose} />
        <FlagSheet isOpen={flagId !== null} onClose={() => setFlagId(null)} onSubmit={report} />
        <MessageMenu
          anchor={menu?.anchor ?? null}
          side={menu?.message.role === "nudge" ? "left" : "right"}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
        {user?.role === "student" ? (
          <ChatDrawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            courseId={data?.thread.courseId ?? chat.courseId}
            courseCode={courseCode}
            activeId={threadId}
          />
        ) : null}
      </View>
    </ChatCourse.Provider>
  );
}
