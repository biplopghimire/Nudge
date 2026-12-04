import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, { interpolate, type SharedValue, useAnimatedStyle } from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { ACCESSORY_GAP, ACCESSORY_RISE, floatShadow, PILL_HEIGHT } from "@/components/ui/tab-bar";
import { Tappable } from "@/components/ui/tappable";

const SIDE = 20;

/**
 * "Ask Nudge" floating with the tab bar on Home, so a question is a tap away from anywhere on
 * the page. At the top of the page it's a full bar above the tabs;
 * scrolled down (`collapse` → 1) it shrinks into a round axolotl bubble beside them, so the bar
 * is one row while browsing. The tabs stay centered either way.
 */
export function AskBar({
  onPress,
  collapse,
  pillWidth,
  label = "Ask Nudge anything…",
}: {
  onPress: () => void;
  /** What the bar says; students see which course they'd be asking about. */
  label?: string;
  /** 0: the full bar above the tabs; 1: a bubble beside them. */
  collapse: SharedValue<number>;
  pillWidth: number;
}) {
  const { width } = useWindowDimensions();
  const glass = isLiquidGlassAvailable();
  const Container = glass ? GlassView : BlurView;
  const containerProps = glass
    ? { glassEffectStyle: "regular" as const }
    : { intensity: 60, tint: "systemChromeMaterial" as const };

  // The bubble tucks in to the left of the centered pill.
  const bubbleLeft = (width - pillWidth) / 2 - ACCESSORY_GAP - PILL_HEIGHT;
  const frame = useAnimatedStyle(() => {
    const c = collapse.value;
    return {
      left: interpolate(c, [0, 1], [SIDE, bubbleLeft]),
      top: interpolate(c, [0, 1], [0, PILL_HEIGHT + ACCESSORY_RISE]),
      width: interpolate(c, [0, 1], [width - SIDE * 2, PILL_HEIGHT]),
    };
  });
  const fade = useAnimatedStyle(() => ({
    opacity: interpolate(collapse.value, [0, 0.4], [1, 0], "clamp"),
  }));

  return (
    <Animated.View
      style={[{ position: "absolute", height: PILL_HEIGHT, borderRadius: 999 }, floatShadow, frame]}
    >
      <Container
        {...containerProps}
        style={{ flex: 1, borderRadius: 999, overflow: "hidden", borderCurve: "continuous" }}
        className="border border-border"
      >
        <Tappable
          onPress={onPress}
          scale={0.97}
          accessibilityRole="button"
          accessibilityLabel={label.replace("…", "")}
          className="flex-1 flex-row items-center gap-2.5 p-1.5"
        >
          <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-mint-soft">
            <NudgeAvatar size={42} state="still" />
          </View>
          <Animated.View style={[{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }, fade]}>
            <Text className="text-[16px] text-muted" numberOfLines={1}>
              {label}
            </Text>
          </Animated.View>
        </Tappable>
      </Container>
    </Animated.View>
  );
}
