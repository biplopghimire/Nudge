/**
 * When a reply lands while you're scrolled up reading older messages, a glass pill with the
 * axolotl floats above the composer. Tap it to jump down to the reply.
 */
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Text, useColorScheme, View } from "react-native";
import Animated, { FadeOutDown, ZoomIn } from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { spring, springs } from "@/lib/motion";

import { useChatLook } from "./chat-course";

export function NewReplyPill({ onPress }: { onPress: () => void }) {
  const dark = useColorScheme() === "dark";
  const { palette } = useChatLook();
  const glass = isLiquidGlassAvailable();
  return (
    <Animated.View
      entering={spring(new ZoomIn(), springs.bouncy)}
      exiting={FadeOutDown.duration(160)}
      style={{ alignSelf: "center" }}
    >
      <Tappable
        onPress={onPress}
        className="h-10 flex-row items-center gap-1.5 overflow-hidden rounded-full pl-1.5 pr-3.5"
        style={{
          borderCurve: "continuous",
          shadowColor: "#000",
          shadowOpacity: 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
        }}
        accessibilityRole="button"
        accessibilityLabel="New reply. Jump to it"
      >
        {glass ? (
          <GlassView
            glassEffectStyle="regular"
            isInteractive
            style={{ position: "absolute", inset: 0, borderRadius: 999 }}
          />
        ) : (
          <BlurView
            intensity={80}
            tint={dark ? "dark" : "light"}
            style={{ position: "absolute", inset: 0 }}
          />
        )}
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.haze,
          }}
        >
          <NudgeAvatar size={26} state="happy" />
        </View>
        <Text style={{ fontSize: 14, fontWeight: "600", color: palette.inkSoft }}>New reply</Text>
        <Icon name="arrowDown" size={12} color={palette.inkSoft} />
      </Tappable>
    </Animated.View>
  );
}
