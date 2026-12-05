/**
 * The top of Chats: the latest chat as a large card, with the axolotl peeking in
 * from the corner, so picking up where you left off is one tap. Plain card in the
 * simple style; only the Continue pill takes the course's colour.
 */
import type { ThreadSummary } from "@api";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { courseLook } from "@/lib/course-look";
import { relativeTime } from "@/lib/format";
import { enterUp } from "@/lib/motion";

const MASCOT = 112;
/** How much the card shrinks while held. */
const PRESS_SCALE = 0.98;

export function ContinueCard({ thread, onPress }: { thread: ThreadSummary; onPress: () => void }) {
  const { color } = courseLook(thread.courseCode);
  // The card shrinks while held. Scaling the axolotl's view would stretch its drawing and blur
  // it (#105), so it grows back by as much, keeping it at full size and sharp.
  const pressed = useSharedValue(0);
  const steady = useAnimatedStyle(() => ({
    transform: [{ scale: 1 / (1 - (1 - PRESS_SCALE) * pressed.value) }],
  }));
  return (
    <Animated.View entering={enterUp(40)} className="mt-4">
      <Tappable
        onPress={onPress}
        scale={PRESS_SCALE}
        pressed={pressed}
        accessibilityRole="button"
        accessibilityLabel={`Continue ${thread.title}, ${thread.courseCode}`}
        className="h-[156px] overflow-hidden rounded-[28px] bg-surface-secondary"
        style={{ borderCurve: "continuous" }}
      >
        {/* the axolotl in the bottom corner, raised so the card's edge doesn't cut it off */}
        <Animated.View
          pointerEvents="none"
          style={[{ position: "absolute", right: -4, bottom: -6 }, steady]}
        >
          <NudgeAvatar size={MASCOT} state="idle" />
        </Animated.View>
        <View pointerEvents="none" className="flex-1 p-[18px]" style={{ paddingRight: MASCOT - 4 }}>
          <Text className="text-[13px] font-semibold text-muted">Pick up where you left off</Text>
          <Text className="mt-1 text-[19px] font-bold leading-[23px] tracking-tight text-foreground" numberOfLines={2}>
            {thread.title}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted">
            {thread.courseCode} · {relativeTime(thread.updatedAt)}
          </Text>
          <View className="flex-grow" />
          <View
            className="flex-row items-center gap-1.5 self-start rounded-full px-[13px] py-1.5"
            style={{ backgroundColor: color }}
          >
            <Text className="text-[14px] font-semibold text-white">Continue</Text>
            <Icon name="chevronRight" size={11} color="#FFFFFF" />
          </View>
        </View>
      </Tappable>
    </Animated.View>
  );
}
