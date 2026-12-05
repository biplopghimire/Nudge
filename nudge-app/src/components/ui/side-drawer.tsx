/**
 * A panel that slides in from the left over the current screen, with a dimmed
 * backdrop that closes it. The teacher's course sidebar and the student's chat
 * sidebar both sit in one.
 */
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { timings } from "@/lib/motion";

type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
};

export function SideDrawer({ open, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(320, Math.round(width * 0.8));
  const progress = useSharedValue(0);
  // stays mounted until the slide-out finishes
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    progress.value = open
      ? withTiming(1, timings.base)
      : withTiming(0, timings.fast, (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        });
  }, [open, progress]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -panelWidth * (1 - progress.value) }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: 0.45 * progress.value }));

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View className="flex-1">
        <Animated.View className="absolute inset-0 bg-black" style={backdropStyle}>
          <Pressable
            className="flex-1"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close sidebar"
          />
        </Animated.View>
        <Animated.View
          className="h-full rounded-r-[28px] bg-background"
          style={[
            {
              width: panelWidth,
              paddingTop: insets.top + 12,
              paddingBottom: insets.bottom + 8,
              borderCurve: "continuous",
            },
            panelStyle,
          ]}
          accessibilityViewIsModal
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}
