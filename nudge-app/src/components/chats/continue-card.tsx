/**
 * The top of Chats: the latest chat as a large card of its course's liquid glass, with the
 * axolotl peeking in from the corner, so picking up where you left off is one tap.
 */
import type { ThreadSummary } from "@api";
import { Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { CourseGlass, useCourseLook } from "@/components/ui/course-glass";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { relativeTime } from "@/lib/format";
import { enterUp } from "@/lib/motion";

const HEIGHT = 156;
const RADIUS = 28;
const MASCOT = 112;

export function ContinueCard({ thread, onPress }: { thread: ThreadSummary; onPress: () => void }) {
  const { width: screen } = useWindowDimensions();
  const width = screen - 40;
  const { palette, dark } = useCourseLook(thread.courseCode);

  return (
    <Animated.View entering={enterUp(40)} className="mt-4">
      <Tappable
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`Continue ${thread.title}, ${thread.courseCode}`}
        style={{
          height: HEIGHT,
          borderRadius: RADIUS,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: palette.glow,
        }}
      >
        <CourseGlass palette={palette} dark={dark} width={width} height={HEIGHT} radius={RADIUS} />
        {/* the axolotl peeking in from the bottom corner */}
        <View pointerEvents="none" style={{ position: "absolute", right: -8, bottom: -26 }}>
          <NudgeAvatar size={MASCOT} state="idle" />
        </View>
        <View pointerEvents="none" style={{ padding: 18, paddingRight: MASCOT - 4, flex: 1 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: palette.inkSoft }}>
            Pick up where you left off
          </Text>
          <Text
            numberOfLines={2}
            style={{
              marginTop: 4,
              fontSize: 19,
              fontWeight: "700",
              letterSpacing: -0.3,
              lineHeight: 23,
              color: palette.ink,
            }}
          >
            {thread.title}
          </Text>
          <Text style={{ marginTop: 3, fontSize: 13, color: palette.inkSoft }}>
            {thread.courseCode} · {relativeTime(thread.updatedAt)}
          </Text>
          <View style={{ flexGrow: 1 }} />
          <View
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 13,
              paddingVertical: 6,
              backgroundColor: palette.strong,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: "#fff" }}>Continue</Text>
            <Icon name="chevronRight" size={11} color="#ffffff" />
          </View>
        </View>
      </Tappable>
    </Animated.View>
  );
}
