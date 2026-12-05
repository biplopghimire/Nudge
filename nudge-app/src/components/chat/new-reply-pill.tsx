/**
 * When a reply lands while you're scrolled up reading older messages, a pill in the course's colour with the
 * axolotl floats above the composer. Tap it to jump down to the reply.
 */
import { Text, View } from "react-native";
import Animated, { FadeOutDown, ZoomIn } from "react-native-reanimated";

import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { spring, springs } from "@/lib/motion";

import { useChatLook } from "./chat-course";

export function NewReplyPill({ onPress }: { onPress: () => void }) {
  const { palette } = useChatLook();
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
          backgroundColor: palette.haze,
          shadowColor: "#000",
          shadowOpacity: 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
        }}
        accessibilityRole="button"
        accessibilityLabel="New reply. Jump to it"
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: "center",
            justifyContent: "center",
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
