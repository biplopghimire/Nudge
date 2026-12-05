/**
 * A panel that slides in from the left over the current screen, with a dimmed
 * backdrop that closes it. Swiping left drags it closed, like the system back
 * gesture. The teacher's course sidebar and the student's chat sidebar both sit
 * in one.
 */
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, useWindowDimensions } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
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

  // Drag left to pull the panel back; let go past a third (or flick) to close.
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-16, 16],
    onUpdate: (e) => {
      progress.set(Math.min(1, Math.max(0, 1 + e.translationX / panelWidth)));
    },
    onDeactivate: (e) => {
      if (e.translationX < -panelWidth / 3 || e.velocityX < -500) {
        scheduleOnRN(onClose);
      } else {
        progress.set(withTiming(1, timings.fast));
      }
    },
  });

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
      {/* Modals render outside the app's root view, so gestures need their own. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GestureDetector gesture={pan}>
          <Animated.View className="flex-1">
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
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
