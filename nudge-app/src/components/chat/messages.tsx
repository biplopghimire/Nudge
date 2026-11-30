import type { Message, Role } from "@api";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { Spinner, useToast } from "heroui-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { haptics } from "@/lib/haptics";
import { spring, springs } from "@/lib/motion";

import { ReplyText } from "./reply-text";
import { Sources } from "./sources";
import { Thinking } from "./thinking";

const SOURCE_LABEL = { camera: "Photo · sent from camera", library: "Photo · from your library", files: "File" };

/** A question from the student (or teacher), with its photo or PDF. */
export function SentMessage({ message, localUri, pending }: { message: Message; localUri?: string; pending?: boolean }) {
  const attachment = message.attachment;
  const imageUri = localUri ?? (attachment?.type === "image" ? attachment.url : undefined);

  return (
    <Animated.View
      entering={spring(new FadeInUp(), springs.bouncy)}
      className="items-end gap-1.5 py-1.5"
    >
      {attachment || localUri ? (
        attachment?.type === "pdf" ? (
          <View className="flex-row items-center gap-3 rounded-2xl bg-surface-secondary px-4 py-3">
            <Icon name="doc" size={18} color="accent" />
            <Text className="text-[15px] font-medium text-foreground">PDF attached</Text>
          </View>
        ) : (
          <View className="overflow-hidden rounded-[22px] border border-border" style={{ borderCurve: "continuous" }}>
            <Image
              source={{ uri: imageUri }}
              style={{ width: 176, height: 220, opacity: pending ? 0.6 : 1 }}
              contentFit="cover"
              transition={250}
              accessibilityLabel="Photo of your work"
            />
            {pending ? (
              <View className="absolute inset-0 items-center justify-center">
                <Spinner color="white" />
              </View>
            ) : null}
          </View>
        )
      ) : null}
      {attachment ? (
        <Text className="px-1 text-[12px] text-muted">{SOURCE_LABEL[attachment.source]}</Text>
      ) : null}
      {message.content ? (
        <View className="max-w-[82%] rounded-[20px] bg-bubble px-4 py-2.5" style={{ borderCurve: "continuous", opacity: pending ? 0.75 : 1 }}>
          <Text className="text-[16px] leading-[22px] text-bubble-foreground">{message.content}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Nudge's reply: avatar, text that reveals word by word, then the course files it used and the reply actions. */
export function NudgeReply({
  message,
  reveal,
  viewerRole,
  version,
  onRetry,
  retrying,
  onFlag,
}: {
  message: Message;
  reveal: boolean;
  viewerRole: Role;
  version?: { index: number; count: number; onChange: (index: number) => void }; // the answers a retry made
  onRetry?: () => void; // only the latest reply can be retried
  retrying?: boolean;
  onFlag?: () => void; // students only
}) {
  const shown = useReveal(message.content, reveal);
  const done = shown.length >= message.content.length;
  const { toast } = useToast();

  return (
    <Animated.View entering={FadeIn.duration(200)} className="flex-row gap-3 py-3">
      <View className="pt-0.5">
        <NudgeAvatar size={28} />
      </View>
      <View className="flex-1">
        <ReplyText text={shown} />
        {done ? (
          <>
            <Sources citations={message.citations} viewerRole={viewerRole} />
            <Animated.View entering={FadeIn.delay(180)} className="mt-2.5 flex-row items-center gap-1">
              {version && version.count > 1 ? <VersionSwitcher {...version} /> : null}
              <Tappable
                onPress={async () => {
                  await Clipboard.setStringAsync(message.content);
                  toast.show({ label: "Copied", variant: "default", duration: 1400 });
                }}
                className="h-8 w-8 items-center justify-center rounded-full"
                accessibilityLabel="Copy reply"
              >
                <Icon name="copy" size={14} color="muted" weight="medium" />
              </Tappable>
              {onRetry ? (
                <Tappable
                  onPress={onRetry}
                  disabled={retrying}
                  className="h-8 w-8 items-center justify-center rounded-full"
                  accessibilityLabel="Retry reply"
                >
                  {retrying ? <Spinner size="sm" /> : <Icon name="retry" size={14} color="muted" weight="medium" />}
                </Tappable>
              ) : null}
              {onFlag ? (
                message.flagged ? (
                  <View className="h-8 flex-row items-center gap-1 px-2" accessibilityLabel="Reported to your teacher">
                    <Icon name="flagFilled" size={13} color="blush-foreground" />
                    <Text className="text-[12px] font-medium text-blush-foreground">Reported</Text>
                  </View>
                ) : (
                  <Tappable
                    onPress={onFlag}
                    className="h-8 w-8 items-center justify-center rounded-full"
                    accessibilityLabel="Report a wrong answer"
                  >
                    <Icon name="flag" size={14} color="muted" weight="medium" />
                  </Tappable>
                )
              ) : null}
            </Animated.View>
          </>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** One Nudge reply with every answer a retry made. It shows the picked one, or else the newest. */
export function ReplyVersions({
  versions,
  picked,
  onPick,
  revealId,
  viewerRole,
  onRetry,
  retrying,
  onFlag,
}: {
  versions: Message[]; // oldest first
  picked?: number;
  onPick: (index: number) => void;
  revealId: string | null;
  viewerRole: Role;
  onRetry?: (message: Message) => void; // retries the reply from the version on screen
  retrying?: boolean;
  onFlag?: (message: Message) => void; // a report is for the version on screen
}) {
  const index = Math.min(picked ?? versions.length - 1, versions.length - 1);
  const message = versions[index];
  // While Nudge answers again, show it thinking in the answer's place, as it does for a new question.
  if (retrying) return <Thinking />;
  return (
    <NudgeReply
      message={message}
      reveal={message.id === revealId}
      viewerRole={viewerRole}
      version={{ index, count: versions.length, onChange: onPick }}
      onRetry={onRetry ? () => onRetry(message) : undefined}
      retrying={retrying}
      onFlag={onFlag ? () => onFlag(message) : undefined}
    />
  );
}

/** "‹ 2/3 ›": steps through the answers a retry made. */
function VersionSwitcher({ index, count, onChange }: { index: number; count: number; onChange: (index: number) => void }) {
  const step = (by: number) => {
    haptics.tap();
    onChange(index + by);
  };
  return (
    <View className="h-8 flex-row items-center">
      <Tappable
        onPress={() => step(-1)}
        disabled={index === 0}
        className={`h-8 w-7 items-center justify-center rounded-full ${index === 0 ? "opacity-30" : ""}`}
        accessibilityLabel="Previous answer"
      >
        <Icon name="chevronLeft" size={13} color="muted" weight="medium" />
      </Tappable>
      <Text
        className="text-[12px] font-medium text-muted"
        style={{ fontVariant: ["tabular-nums"] }}
        accessibilityLabel={`Answer ${index + 1} of ${count}`}
      >
        {index + 1}/{count}
      </Text>
      <Tappable
        onPress={() => step(1)}
        disabled={index === count - 1}
        className={`h-8 w-7 items-center justify-center rounded-full ${index === count - 1 ? "opacity-30" : ""}`}
        accessibilityLabel="Next answer"
      >
        <Icon name="chevronRight" size={13} color="muted" weight="medium" />
      </Tappable>
    </View>
  );
}

/** Reveals text a few words at a time, like it's being written. */
function useReveal(text: string, active: boolean) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!active) return;
    const words = text.split(/(\s+)/);
    const total = words.length;
    const duration = Math.min(1600, Math.max(450, total * 16));
    const started = Date.now();
    let frame = 0;
    const tick = () => {
      const progress = Math.min(1, (Date.now() - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 2);
      setCount(words.slice(0, Math.ceil(eased * total)).join("").length);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else haptics.soft();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, active]);

  return active ? text.slice(0, count) : text;
}
