import type { Message, Role } from "@api";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { Spinner, useToast } from "heroui-native";
import { useSyncLayout } from "@legendapp/list/react-native";
import { type ComponentRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, type PressableProps, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  LinearTransition,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { haptics } from "@/lib/haptics";
import { spring, springs } from "@/lib/motion";

import { useChatLook } from "./chat-course";
import { ReplyText } from "./reply-text";
import { Sources, SPREAD_EASING, SPREAD_MS } from "./sources";
import { Thinking } from "./thinking";

const SOURCE_LABEL = {
  camera: "Photo · sent from camera",
  library: "Photo · from your library",
  files: "File",
};
const PHOTO = { width: 176, height: 220 };
/** How long the axolotl celebrates a thank-you. */
const CHEER_MS = 2200;
/** The column the avatar sits in, so replies line up whichever avatar they have. */
const AVATAR_SLOT = 34;
/** How much bigger the avatar is at the top of its thank-you hop. */
const CHEER_GROWTH = 1.4;

/** Where a long-pressed message is on screen, for the menu to open beside it. */
export type Anchor = { x: number; y: number; width: number; height: number };
type OnMenu = (anchor: Anchor) => void;

/** Something you can long-press for its menu; it says where it is, so the menu opens beside it. */
function LongPressable({ onMenu, ...rest }: PressableProps & { onMenu?: OnMenu }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      {...rest}
      ref={ref}
      delayLongPress={320}
      onLongPress={
        onMenu
          ? () => {
              haptics.press();
              ref.current?.measureInWindow((x, y, width, height) =>
                onMenu({ x, y, width, height })
              );
            }
          : undefined
      }
    />
  );
}

/** A question from the student (or teacher), with its photo or PDF. */
export function SentMessage({
  message,
  localUri,
  pending,
  onMenu,
}: {
  message: Message;
  localUri?: string;
  pending?: boolean;
  onMenu?: OnMenu;
}) {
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
          <View
            className="overflow-hidden rounded-[22px] border border-border"
            style={{ borderCurve: "continuous" }}
          >
            <Image
              source={{ uri: imageUri }}
              style={PHOTO}
              contentFit="cover"
              transition={250}
              accessibilityLabel="Photo of your work"
            />
            {pending ? <PhotoScan /> : null}
          </View>
        )
      ) : null}
      {attachment ? (
        <Text className="px-1 text-[12px] text-muted">{SOURCE_LABEL[attachment.source]}</Text>
      ) : null}
      {message.content ? (
        <LongPressable
          onMenu={onMenu}
          className="max-w-[82%] rounded-[20px] bg-bubble px-4 py-2.5"
          style={{ borderCurve: "continuous", opacity: pending ? 0.75 : 1 }}
        >
          <Text className="text-[16px] leading-[22px] text-bubble-foreground">
            {message.content}
          </Text>
        </LongPressable>
      ) : null}
    </Animated.View>
  );
}

/**
 * While Nudge reads a photo, a line in the course's colour sweeps down it, trailing a soft band,
 * like a scanner.
 */
function PhotoScan() {
  const { palette } = useChatLook();
  const reduceMotion = useReducedMotion();
  const sweep = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    sweep.set(
      withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }), -1, true)
    );
  }, [reduceMotion, sweep]);
  const line = useAnimatedStyle(() => ({
    transform: [{ translateY: sweep.value * (PHOTO.height - 40) }],
  }));
  return (
    <View
      pointerEvents="none"
      className="absolute inset-0"
      style={{ backgroundColor: "rgba(0,0,0,0.12)" }}
    >
      <Animated.View
        style={[{ position: "absolute", left: 0, right: 0, top: 0, height: 40 }, line]}
      >
        <View style={{ flex: 1, backgroundColor: palette.glow, opacity: 0.35 }} />
        <View
          style={{
            height: 2,
            backgroundColor: palette.strong,
            shadowColor: palette.strong,
            shadowOpacity: 1,
            shadowRadius: 6,
          }}
        />
      </Animated.View>
      {reduceMotion ? (
        <View className="absolute inset-0 items-center justify-center">
          <Spinner color="white" />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The newest reply's axolotl is alive: it reads along while the reply writes itself out, and hops
 * with sparkles when the reply answers a thank-you. Older replies keep a small still one.
 */
function ReplyAvatar({
  live,
  writing,
  cheer,
}: {
  live: boolean;
  writing: boolean;
  cheer: boolean;
}) {
  // It cheers once the reply has written itself out, then settles.
  const [settled, setSettled] = useState(false);
  const cheering = cheer && !writing && !settled;
  const hop = useSharedValue(0);
  useEffect(() => {
    if (!cheer || writing) return;
    haptics.success();
    hop.set(
      withSequence(
        withTiming(-12, { duration: 180, easing: Easing.out(Easing.quad) }),
        withTiming(-12, { duration: 500 }),
        withSpring(0, springs.bouncy)
      )
    );
    const timer = setTimeout(() => setSettled(true), CHEER_MS);
    return () => clearTimeout(timer);
  }, [cheer, writing, hop]);
  // It grows as it hops, so the sparkles read at this size. The avatar is drawn at its peak size and
  // zoomed inside the drawing, because scaling its view would stretch a bitmap and blur it (#104).
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value }] }));
  const zoom = useDerivedValue(() => (1 - hop.value / 30) / CHEER_GROWTH);

  return (
    <View style={{ width: AVATAR_SLOT, alignItems: "center" }}>
      {live ? (
        <Animated.View
          pointerEvents="none"
          style={[{ width: AVATAR_SLOT, height: AVATAR_SLOT * (100 / 120) }, lift]}
          className="items-center justify-center"
        >
          <View style={{ position: "absolute" }}>
            <NudgeAvatar
              size={AVATAR_SLOT * CHEER_GROWTH}
              state={cheering ? "happy" : writing ? "reading" : "idle"}
              effects={cheering}
              zoom={zoom}
            />
          </View>
        </Animated.View>
      ) : (
        <View className="pt-0.5">
          <NudgeAvatar size={28} state="still" />
        </View>
      )}
    </View>
  );
}

/**
 * A reply's sources started folding back, so it's about to get `shrink` shorter. Near the end of
 * the feed that would leave the feed scrolled past its end, and it would jump down. Instead the
 * feed scrolls down by `hold` as they fold, and the reply keeps that much space under it until
 * `settled`, so nothing jumps. Returns nothing when the feed doesn't need to move.
 */
export type OnSourcesFold = (shrink: number) => { hold: number; settled: Promise<void> } | undefined;

/** What sits under a reply's sources: the actions row (10 margin + 32 tall) and the reply's 12 bottom padding. */
const ACTIONS_BELOW = 54;

/** Nudge's reply: avatar, text that reveals word by word, then the course files it used and the reply actions. */
export function NudgeReply({
  message,
  reveal,
  viewerRole,
  version,
  onRetry,
  retrying,
  onFlag,
  live = false,
  cheer = false,
  onMenu,
  onSourcesOpen,
  onSourcesFold,
}: {
  message: Message;
  reveal: boolean;
  live?: boolean; // the newest reply, whose axolotl is alive
  cheer?: boolean; // it answers a thank-you
  onMenu?: OnMenu;
  viewerRole: Role;
  version?: { index: number; count: number; onChange: (index: number) => void }; // the answers a retry made
  onRetry?: () => void; // only the latest reply can be retried
  retrying?: boolean;
  onFlag?: () => void; // students only
  /** The sources under it fanned open: `tail` is how far up from the reply's bottom they start. */
  onSourcesOpen?: (tail: number) => void;
  onSourcesFold?: OnSourcesFold;
}) {
  const shown = useReveal(message.content, reveal);
  // Space kept under the reply while the feed scrolls down to meet its folding sources (see OnSourcesFold).
  const [hold, setHold] = useState(0);
  const syncLayout = useSyncLayout();
  useLayoutEffect(() => {
    if (!hold) syncLayout();
  }, [hold, syncLayout]);
  const done = shown.length >= message.content.length;
  const { toast } = useToast();

  return (
    <Animated.View entering={FadeIn.duration(200)} className="flex-row gap-2.5 py-3">
      <ReplyAvatar live={live} writing={!done} cheer={cheer} />
      <View className="flex-1">
        <LongPressable onMenu={onMenu}>
          <ReplyText text={shown} />
        </LongPressable>
        {done ? (
          <>
            <Sources
              citations={message.citations}
              viewerRole={viewerRole}
              onOpen={(height) => onSourcesOpen?.(height + ACTIONS_BELOW)}
              onFold={(shrink) => {
                const fold = onSourcesFold?.(shrink);
                if (!fold) return;
                setHold(fold.hold);
                void fold.settled.then(() => setHold(0));
              }}
            />
            {/* Glides to its new place when the sources above it open or fold. */}
            <Animated.View
              entering={FadeIn.delay(180)}
              layout={LinearTransition.duration(SPREAD_MS).easing(SPREAD_EASING)}
              className="mt-2.5 flex-row items-center gap-1"
            >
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
                  {retrying ? (
                    <Spinner size="sm" />
                  ) : (
                    <Icon name="retry" size={14} color="muted" weight="medium" />
                  )}
                </Tappable>
              ) : null}
              {onFlag ? (
                message.flagged ? (
                  <View
                    className="h-8 flex-row items-center gap-1 px-2"
                    accessibilityLabel="Reported to your teacher"
                  >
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
            {hold ? <View style={{ height: hold }} /> : null}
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
  live,
  cheer,
  onMenu,
  onSourcesOpen,
  onSourcesFold,
}: {
  versions: Message[]; // oldest first
  picked?: number;
  onPick: (index: number) => void;
  revealId: string | null;
  viewerRole: Role;
  onRetry?: (message: Message) => void; // retries the reply from the version on screen
  retrying?: boolean;
  onFlag?: (message: Message) => void; // a report is for the version on screen
  live?: boolean;
  cheer?: boolean;
  onMenu?: (message: Message, anchor: Anchor) => void;
  onSourcesOpen?: (tail: number) => void;
  onSourcesFold?: OnSourcesFold;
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
      live={live}
      cheer={cheer}
      onMenu={onMenu ? (anchor) => onMenu(message, anchor) : undefined}
      onSourcesOpen={onSourcesOpen}
      onSourcesFold={onSourcesFold}
    />
  );
}

/** "‹ 2/3 ›": steps through the answers a retry made. */
function VersionSwitcher({
  index,
  count,
  onChange,
}: {
  index: number;
  count: number;
  onChange: (index: number) => void;
}) {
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
