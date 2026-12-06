/**
 * The course files under one of Nudge's replies, as small glass pills.
 *
 * Each pill is the source itself: a tiny picture of the cited slide or page, and where it
 * is ("Lecture 6 · Slide 4"). Tap it to open the file there. A blush dot on its edge marks
 * it as something Nudge found, and the glass is tinted like the source's folder (mint for
 * learning material, amber for homework). Several sources stack into one pill, the others
 * tucked under it as sheets of glass; tap it and they fan down into their own rows.
 *
 * The space the rows need is taken in one step, not grown frame by frame: the chat feed
 * measures each reply, and a reply that changed height on every frame made the feed
 * re-measure and shuffle the messages around it while the stack opened (#124).
 */
import type { Citation, Role } from "@api";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as WebBrowser from "expo-web-browser";
import { Spinner, useToast } from "heroui-native";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useSyncLayout } from "@legendapp/list/react-native";
import { Text, useColorScheme, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { citationLabels, citationTint } from "@/lib/citations";
import { API_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";

const HEIGHT = 34;

/** Whether the pills should be dark glass, following the phone's appearance. */
function useDark() {
  return useColorScheme() === "dark";
}

/** The bright rim around a pill: crisp white on light glass, a faint edge on dark glass. */
const rim = (dark: boolean, alpha = 0.9) => `rgba(255,255,255,${dark ? alpha * 0.2 : alpha})`;

/** The glass every pill is made of: a blur, the source's tint, a bright top edge and rim. */
function Glass({ level }: { level: Citation["helpLevel"] }) {
  const dark = useDark();
  return (
    <>
      <BlurView
        intensity={dark ? 40 : 24}
        tint={dark ? "dark" : "light"}
        style={{ position: "absolute", inset: 0 }}
      />
      <LinearGradient
        colors={citationTint(level, dark)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", inset: 0 }}
      />
      <LinearGradient
        colors={[dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.75)", "rgba(255,255,255,0)"]}
        locations={[0, 0.55]}
        style={{ position: "absolute", inset: 0 }}
      />
    </>
  );
}

/** A tiny picture of the cited page, or a page glyph when there isn't one. */
function MiniPage({ citation, style }: { citation: Citation; style?: object }) {
  const landscape = citation.kind === "slides";
  return (
    <View
      className="items-center justify-center overflow-hidden bg-white"
      style={[
        {
          width: landscape ? 28 : 20,
          height: landscape ? 19 : 25,
          borderRadius: 4,
          borderWidth: 0.5,
          borderColor: "rgba(20,40,40,0.18)",
        },
        style,
      ]}
    >
      <Icon name={citation.kind === "photo" ? "photo" : "doc"} size={9} color="muted" />
      {citation.thumbnailPath ? (
        <Image
          source={{
            uri: `${API_URL}${citation.thumbnailPath}`,
            cacheKey: `citation-${citation.materialId}-${citation.page ?? 1}`,
          }}
          style={{ position: "absolute", width: "100%", height: "100%" }}
          contentFit="cover"
          contentPosition="top"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
}

/** Nudge's mark: a small blush dot with a soft glow, on the pill's leading edge. */
function NudgeDot() {
  return (
    <View
      style={{
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: "#f28bb0",
        shadowColor: "#f28bb0",
        shadowOpacity: 0.9,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 0 },
      }}
    />
  );
}

function useOpen(viewerRole: Role) {
  const { toast } = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  async function open(citation: Citation) {
    const key = `${citation.materialId}-${citation.page}`;
    if (opening) return;
    haptics.tap();
    setOpening(key);
    try {
      const link =
        viewerRole === "teacher"
          ? await api.teacherMaterialLink(citation.materialId, citation.page)
          : await api.materialLink(citation.materialId, citation.page);
      await WebBrowser.openBrowserAsync(link.page ? `${link.url}#page=${link.page}` : link.url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      });
    } catch (error) {
      haptics.error();
      toast.show({
        variant: "danger",
        label: "Couldn't open the file",
        description: error instanceof ApiError ? error.message : undefined,
      });
    } finally {
      setOpening(null);
    }
  }
  return { open, opening };
}

function SourcePill({
  citation,
  opening,
  onPress,
}: {
  citation: Citation;
  opening: boolean;
  onPress: () => void;
}) {
  const { where } = citationLabels(citation);
  const dark = useDark();
  return (
    <Tappable
      onPress={onPress}
      haptic="none"
      scale={0.95}
      accessibilityRole="link"
      accessibilityLabel={`Open ${citation.title}, ${where}`}
      className="flex-row items-center overflow-hidden rounded-full"
      style={{
        height: HEIGHT,
        borderWidth: 1,
        borderColor: rim(dark),
        shadowColor: "#0b2b2b",
        shadowOpacity: 0.1,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      <Glass level={citation.helpLevel} />
      <View className="flex-row items-center gap-2 pl-2.5 pr-3.5">
        <NudgeDot />
        {opening ? <Spinner size="sm" color="accent" /> : <MiniPage citation={citation} />}
        <Text
          className="text-[13px] font-semibold text-accent"
          numberOfLines={1}
          style={{ maxWidth: 170 }}
        >
          {citation.title}
        </Text>
        <Text className="text-[12px] text-accent/60">{where}</Text>
      </View>
    </Tappable>
  );
}

const GAP = 8; // between pills once they've fanned out
const PEEK = 5; // how far each glass layer shows under the stack
const LESS = 30; // the "Less" chip under the fanned-out pills

/** How the stack opens and folds; what's under it moves the same way, so it stays clear of the pills. */
export const SPREAD_MS = 420;
export const SPREAD_EASING = Easing.out(Easing.cubic);

/** Several sources as one pill: their pages fanned, and how many. Tap to fan them out. */
function StackPill({ citations, onPress }: { citations: Citation[]; onPress: () => void }) {
  const shown = citations.slice(0, 3);
  const dark = useDark();
  return (
    <Tappable
      onPress={onPress}
      haptic="none"
      scale={0.96}
      accessibilityRole="button"
      accessibilityLabel={`${citations.length} sources. Show them`}
      className="flex-row items-center self-start overflow-hidden rounded-full"
      style={{
        height: HEIGHT,
        borderWidth: 1,
        borderColor: rim(dark),
        shadowColor: "#0b2b2b",
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      <Glass level={citations[0].helpLevel} />
      <View className="flex-row items-center gap-2 pl-2.5 pr-3.5">
        <NudgeDot />
        <View style={{ width: 28 + (shown.length - 1) * 7, height: 22, justifyContent: "center" }}>
          {shown.map((citation, i) => (
            <MiniPage
              key={`${citation.materialId}-${citation.page}`}
              citation={citation}
              style={{
                position: "absolute",
                left: i * 7,
                transform: [{ rotate: `${(i - (shown.length - 1) / 2) * 6}deg` }],
                zIndex: shown.length - i,
              }}
            />
          ))}
        </View>
        <Text className="text-[13px] font-semibold text-accent">{`${citations.length} sources`}</Text>
      </View>
    </Tappable>
  );
}

/**
 * One source in the stack. Tucked, it hides under the stack pill; as the stack opens it
 * slides down into its own row and straightens, each a moment after the one above, like
 * files lifting out of a folder.
 */
function Layer({
  index,
  progress,
  children,
}: {
  index: number;
  progress: SharedValue<number>;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const start = index * 0.08;
    const p = interpolate(
      progress.value,
      [start, Math.min(1, start + 0.8)],
      [0, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(p, [0, 0.35], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: PEEK + (index * (HEIGHT + GAP) - PEEK) * p },
        { scale: 0.94 + 0.06 * p },
        { rotate: `${(1 - p) * (index % 2 === 0 ? -1.5 : 1.5)}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        { position: "absolute", left: 0, top: 0, zIndex: 20 - index, transformOrigin: "left" },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * A plain sheet of glass the size of the stack pill, tucked under it with just its edge
 * showing, so the stack reads as more than one. It melts away as the stack opens.
 */
function Sheet({
  depth,
  width,
  level,
  progress,
}: {
  depth: number;
  width: number;
  level: Citation["helpLevel"];
  progress: SharedValue<number>;
}) {
  const dark = useDark();
  const style = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, progress.value * 3),
    transform: [{ translateY: depth * PEEK }, { scaleX: 1 - depth * 0.05 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top: 0,
          width,
          height: HEIGHT,
          borderRadius: HEIGHT / 2,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: rim(dark, 0.85),
          zIndex: 29 - depth,
        },
        style,
      ]}
    >
      <Glass level={level} />
    </Animated.View>
  );
}

export function Sources({
  citations,
  viewerRole,
  onOpen,
  onFold,
}: {
  citations: Citation[];
  viewerRole: Role;
  /** Called once the open stack has taken its space, with how tall it is, so the feed can bring it into view. */
  onOpen?: (height: number) => void;
  /** Called as the stack starts folding back, with how much shorter the reply is about to get. */
  onFold?: (shrink: number) => void;
}) {
  const [spread, setSpread] = useState(false);
  // Whether the frame holds the open stack's space. It changes once each way, as the stack
  // starts to open or fold, and what's below glides to its new place while the pills move.
  const [tall, setTall] = useState(false);
  const [stackWidth, setStackWidth] = useState(0);
  const progress = useSharedValue(0);
  const syncLayout = useSyncLayout();
  const opened = useRef(false);
  const { open, opening } = useOpen(viewerRole);
  const count = citations.length;
  const key = (c: Citation) => `${c.materialId}-${c.page}`;

  const closedHeight = HEIGHT + Math.min(count, 2) * PEEK;
  const openHeight = count * HEIGHT + (count - 1) * GAP + GAP + LESS;
  const summary = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, progress.value * 2.5),
    transform: [{ scale: 1 - progress.value * 0.04 }, { translateY: -progress.value * 4 }],
  }));
  const less = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.6, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: (1 - progress.value) * -10 }],
  }));

  // Tell the feed about the new height straight away rather than waiting for its next
  // measure, then, once it has it, bring the open stack (and its "Less") into view.
  useLayoutEffect(() => {
    if (!opened.current && !tall) return;
    opened.current = true;
    syncLayout();
    if (!tall) return;
    const frameId = requestAnimationFrame(() => onOpen?.(openHeight));
    return () => cancelAnimationFrame(frameId);
    // Only a change of `tall` should resize or scroll; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tall]);

  if (!count) return null;
  if (count === 1) {
    return (
      <Animated.View entering={FadeIn.delay(80)} className="mt-3 self-start">
        <SourcePill
          citation={citations[0]}
          opening={opening === key(citations[0])}
          onPress={() => open(citations[0])}
        />
      </Animated.View>
    );
  }

  function toggle(next: boolean) {
    haptics.tap();
    setSpread(next);
    setTall(next);
    if (!next) onFold?.(openHeight - closedHeight);
    progress.set(withTiming(next ? 1 : 0, { duration: SPREAD_MS, easing: SPREAD_EASING }));
  }

  return (
    <Animated.View
      entering={FadeIn.delay(80)}
      className="mt-3 self-stretch"
      style={{ height: tall ? openHeight : closedHeight }}
    >
      {citations.map((citation, index) => (
        <Layer key={key(citation)} index={index} progress={progress}>
          <View pointerEvents={spread ? "auto" : "none"}>
            <SourcePill
              citation={citation}
              opening={opening === key(citation)}
              onPress={() => open(citation)}
            />
          </View>
        </Layer>
      ))}
      {stackWidth
        ? [1, 2]
            .slice(0, count - 1)
            .map((depth) => (
              <Sheet
                key={depth}
                depth={depth}
                width={stackWidth}
                level={citations[depth]?.helpLevel ?? null}
                progress={progress}
              />
            ))
        : null}
      <Animated.View
        pointerEvents={spread ? "none" : "auto"}
        onLayout={(e) => setStackWidth(Math.round(e.nativeEvent.layout.width))}
        style={[
          { position: "absolute", left: 0, top: 0, zIndex: 30, transformOrigin: "left" },
          summary,
        ]}
      >
        <StackPill citations={citations} onPress={() => toggle(true)} />
      </Animated.View>
      <Animated.View
        pointerEvents={spread ? "auto" : "none"}
        style={[{ position: "absolute", left: 0, top: count * (HEIGHT + GAP) }, less]}
      >
        <Tappable
          onPress={() => toggle(false)}
          hitSlop={8}
          className="flex-row items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1"
          accessibilityRole="button"
          accessibilityLabel="Fold the sources back"
        >
          <View style={{ transform: [{ rotate: "180deg" }] }}>
            <Icon name="chevronDown" size={8} color="muted" />
          </View>
          <Text className="text-[12px] font-medium text-muted">Less</Text>
        </Tappable>
      </Animated.View>
    </Animated.View>
  );
}
