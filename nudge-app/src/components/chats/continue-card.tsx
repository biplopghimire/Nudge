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
const HEIGHT = 156;
const RADIUS = 28;
/** How much the card shrinks while held. */
const PRESS_SCALE = 0.98;

export function ContinueCard({ thread, onPress }: { thread: ThreadSummary; onPress: () => void }) {
  const { color } = courseLook(thread.courseCode);
  // The card shrinks while held. The axolotl sits outside it, because any scaled view around it
  // stretches its drawing and blurs it (#105). Its frame follows the card's shrinking edges by
  // moving them, not by scaling, so the axolotl clips like before and stays sharp.
  const pressed = useSharedValue(0);
  const width = useSharedValue(0);
  const frame = useAnimatedStyle(() => {
    const shrink = (1 - PRESS_SCALE) * pressed.value;
    const x = (width.value * shrink) / 2;
    const y = (HEIGHT * shrink) / 2;
    return { left: x, right: x, top: y, bottom: y, borderRadius: RADIUS * (1 - shrink) };
  });
  return (
    <Animated.View
      entering={enterUp(40)}
      className="mt-4"
      onLayout={(event) => width.set(event.nativeEvent.layout.width)}
    >
      <Tappable
        onPress={onPress}
        scale={PRESS_SCALE}
        pressed={pressed}
        accessibilityRole="button"
        accessibilityLabel={`Continue ${thread.title}, ${thread.courseCode}`}
        className="overflow-hidden bg-surface-secondary"
        style={{ height: HEIGHT, borderRadius: RADIUS, borderCurve: "continuous" }}
      >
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
      {/* the axolotl in the bottom corner, raised so the card's edge doesn't cut it off */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", overflow: "hidden", borderCurve: "continuous" }, frame]}
      >
        <View style={{ position: "absolute", right: -4, bottom: -6 }}>
          <NudgeAvatar size={MASCOT} state="idle" />
        </View>
      </Animated.View>
    </Animated.View>
  );
}
