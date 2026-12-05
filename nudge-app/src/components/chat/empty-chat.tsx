/**
 * A new chat before its first message: the axolotl peeks out from behind a glass card in the
 * course's colours, with suggestions as tinted chips. While you type, its eyes follow along the composer.
 */
import { useEffect } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { CourseGlass } from "@/components/ui/course-glass";
import { Tappable } from "@/components/ui/tappable";
import { spring, springs } from "@/lib/motion";

import { useChatLook } from "./chat-course";

const CARD_HEIGHT = 150;
const RADIUS = 28;
const AVATAR = 96;
/** How much of the axolotl shows above the card: its hat, eyes and smile. */
const PEEK = Math.round(AVATAR * 0.6);
/** About how many characters fit on one line of the composer, for the eyes to scan across. */
const LINE = 34;

export function EmptyChat({
  courseCode,
  typed,
  suggestions,
  onPick,
}: {
  courseCode?: string;
  /** How many characters are in the composer, for the eyes to follow. */
  typed: number;
  suggestions: string[];
  onPick: (suggestion: string) => void;
}) {
  const { width } = useWindowDimensions();
  const { palette, dark } = useChatLook();
  const cardWidth = width - 48;

  const lookX = useSharedValue(0);
  const lookY = useSharedValue(0);
  useEffect(() => {
    if (typed === 0) {
      lookX.set(withSpring(0, springs.smooth));
      lookY.set(withSpring(0, springs.smooth));
      return;
    }
    // Down toward the composer, and along it as the line fills.
    lookX.set(withSpring(((typed % LINE) / LINE) * 1.6 - 0.8, springs.smooth));
    lookY.set(withSpring(1, springs.smooth));
  }, [typed, lookX, lookY]);

  return (
    <View className="w-full items-center">
      {/* Cut off at the card's top edge, so it peeks out from behind the card; layering alone
          doesn't hold on iOS, where the animated axolotl draws over its sibling. */}
      <View style={{ height: PEEK, overflow: "hidden" }}>
        <Animated.View entering={spring(new FadeInUp(), springs.bouncy)}>
          <NudgeAvatar size={AVATAR} look={{ x: lookX, y: lookY }} />
        </Animated.View>
      </View>
      <Animated.View
        entering={FadeIn.duration(300)}
        style={{
          width: cardWidth,
          height: CARD_HEIGHT,
          borderRadius: RADIUS,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: palette.glow,
        }}
      >
        <CourseGlass
          palette={palette}
          dark={dark}
          width={cardWidth}
          height={CARD_HEIGHT}
          radius={RADIUS}
        />
        <View
          pointerEvents="none"
          style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}
        >
          <Text
            style={{
              fontSize: 22,
              fontWeight: "700",
              letterSpacing: -0.4,
              color: palette.ink,
              textAlign: "center",
            }}
          >
            What are you working on?
          </Text>
          <Text
            style={{
              marginTop: 4,
              fontSize: 15,
              lineHeight: 20,
              color: palette.inkSoft,
              textAlign: "center",
            }}
          >
            Ask about {courseCode || "your course"}, or send a photo of your work.
          </Text>
        </View>
      </Animated.View>

      <View className="mt-5 flex-row flex-wrap justify-center gap-2">
        {suggestions.map((suggestion, index) => (
          <Animated.View
            key={suggestion}
            entering={spring(FadeInDown.delay(160 + index * 70), springs.smooth)}
          >
            <Tappable
              onPress={() => onPick(suggestion)}
              className="rounded-full px-4 py-2.5"
              style={{
                backgroundColor: dark ? palette.haze : palette.haze + "CC",
                borderWidth: 1,
                borderColor: dark ? "rgba(255,255,255,0.1)" : palette.glow,
              }}
              accessibilityRole="button"
            >
              <Text style={{ fontSize: 14, fontWeight: "500", color: palette.ink }}>
                {suggestion}
              </Text>
            </Tappable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
