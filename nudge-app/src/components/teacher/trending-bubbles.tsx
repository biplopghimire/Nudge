import type { TrendingTopic } from "@api";
import { router } from "expo-router";
import { Skeleton } from "heroui-native";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { bubbleSizes } from "@/lib/bubble-sizes";
import { enterPop } from "@/lib/motion";

/** How many topics get a bubble; the rest fold into "+N". */
export const MAX_BUBBLES = 5;
const TONES = [
  { bg: "bg-blush", fg: "text-blush-foreground" },
  { bg: "bg-mint-soft", fg: "text-mint-foreground" },
  { bg: "bg-surface-secondary", fg: "text-foreground" },
];

/** Drifts up and down a little, each bubble on its own beat. */
function useFloat(index: number) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    t.value = withDelay(
      index * 260,
      withRepeat(
        withTiming(1, { duration: 2200 + index * 330, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    return () => cancelAnimation(t);
  }, [index, reduceMotion, t]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: (t.value - 0.5) * 6 }] }));
}

function Bubble({ topic, size, index }: { topic: TrendingTopic; size: number; index: number }) {
  const float = useFloat(index);
  const tone = TONES[index % TONES.length];
  return (
    <Animated.View entering={enterPop(index * 60)} style={float}>
      <Tappable
        onPress={() =>
          router.push({
            pathname: "/trending/[courseId]/[id]",
            params: { courseId: topic.courseId, id: topic.id },
          })
        }
        scale={0.94}
        accessibilityRole="button"
        accessibilityLabel={`${topic.title}, ${topic.studentCount} students asked`}
        className={`items-center justify-center rounded-full px-3 ${tone.bg}`}
        style={{ width: size, height: size }}
      >
        <Text
          className="text-center font-bold text-foreground"
          style={{ fontSize: size > 104 ? 16 : 14, lineHeight: size > 104 ? 19 : 17 }}
          numberOfLines={2}
        >
          {topic.title}
        </Text>
        <Text className={`mt-0.5 text-[12px] font-semibold ${tone.fg}`}>
          {`${topic.studentCount} asked`}
        </Text>
      </Tappable>
    </Animated.View>
  );
}

/**
 * What students asked Nudge about most this week, as a cluster of bubbles sized by how many
 * students asked. Tapping one opens a closer look at that topic.
 */
export function TrendingBubbles({
  topics,
  isLoading,
  isError,
}: {
  topics: TrendingTopic[];
  isLoading: boolean;
  isError: boolean;
}) {
  const shown = [...topics].sort((a, b) => b.studentCount - a.studentCount).slice(0, MAX_BUBBLES);
  const more = topics.length - shown.length;
  const sizes = bubbleSizes(shown.map((topic) => topic.studentCount));

  return (
    <View className="mt-2">
      <SectionLabel>What students ask this week</SectionLabel>
      {isLoading ? (
        <Skeleton className="h-32 rounded-3xl" />
      ) : isError || shown.length === 0 ? (
        <Text className="py-2 text-[15px] leading-5 text-muted">
          {isError
            ? "Couldn’t load what students are asking. Pull down to try again."
            : "Topics show up here once two or more students ask Nudge about the same thing."}
        </Text>
      ) : (
        <View className="flex-row flex-wrap items-center justify-center gap-2.5 py-1">
          {shown.map((topic, index) => (
            <Bubble
              key={`${topic.courseId}:${topic.id}`}
              topic={topic}
              size={sizes[index]}
              index={index}
            />
          ))}
          {more > 0 ? (
            <View
              className="h-14 w-14 items-center justify-center rounded-full border border-separator"
              accessibilityLabel={`${more} more topics`}
            >
              <Text className="text-[14px] font-semibold text-muted">{`+${more}`}</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
