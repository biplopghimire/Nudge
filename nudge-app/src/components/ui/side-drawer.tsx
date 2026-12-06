/**
 * A panel that slides in from the left over the current screen, with a dimmed
 * backdrop that closes it. Swiping left drags it closed, like the system back
 * gesture; a screen can also let a swipe in from its left edge pull it open
 * (`useEdgeSwipe`). The teacher's course sidebar and the student's chat sidebar
 * both sit in one.
 */
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, useWindowDimensions } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { timings } from "@/lib/motion";

/** How far in from the left edge a swipe can start to pull the drawer open. */
const EDGE_WIDTH = 24;

const drawerWidth = (screenWidth: number) => Math.min(320, Math.round(screenWidth * 0.8));
const clamp01 = (value: number) => {
  "worklet";
  return Math.min(1, Math.max(0, value));
};

/** A drawer being pulled open by a swipe from the screen's edge: how far out it is, 0 to 1. */
export type EdgeDrag = { progress: SharedValue<number>; dragging: boolean };

type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** From `useEdgeSwipe`, when the screen lets an edge swipe pull the drawer open. */
  edgeDrag?: EdgeDrag;
};

export function SideDrawer({ open, onClose, children, edgeDrag }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelWidth = drawerWidth(width);
  const ownProgress = useSharedValue(0);
  const progress = edgeDrag?.progress ?? ownProgress;
  const dragging = !!edgeDrag?.dragging;
  // Shown while open or being pulled out, and until the slide-out finishes.
  const [mounted, setMounted] = useState(open);
  if ((open || dragging) && !mounted) setMounted(true);

  useEffect(() => {
    // While a finger pulls it out, the finger moves it.
    if (dragging) return;
    progress.value = open
      ? withTiming(1, timings.base)
      : withTiming(0, timings.fast, (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        });
  }, [open, dragging, progress]);

  // Drag left to pull the panel back; let go past a third (or flick) to close.
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-16, 16],
    onUpdate: (e) => {
      progress.set(clamp01(1 + e.translationX / panelWidth));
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

/**
 * Lets a swipe in from the left edge of a screen pull the drawer out with the finger: past a
 * third of the way (or a flick) it opens, otherwise it slides back. Wrap the screen in a
 * `GestureDetector` with `gesture`, and pass `edgeDrag` to the drawer. Swipes that start
 * further in, and vertical drags, are left to the screen.
 */
export function useEdgeSwipe(onOpen: () => void) {
  const { width } = useWindowDimensions();
  const panelWidth = drawerWidth(width);
  const progress = useSharedValue(0);
  const [dragging, setDragging] = useState(false);

  function finish(open: boolean) {
    setDragging(false);
    if (open) onOpen();
  }

  const gesture = usePanGesture({
    hitSlop: { left: 0, width: EDGE_WIDTH },
    // Only a swipe to the right counts; up and down stay scrolling.
    activeOffsetX: [-10000, 10],
    failOffsetY: [-16, 16],
    onActivate: () => {
      progress.set(0);
      scheduleOnRN(setDragging, true);
    },
    onUpdate: (e) => {
      progress.set(clamp01(e.translationX / panelWidth));
    },
    onDeactivate: (e) => {
      const open = !e.canceled && (e.translationX > panelWidth / 3 || e.velocityX > 500);
      scheduleOnRN(finish, open);
    },
  });

  const edgeDrag: EdgeDrag = { progress, dragging };
  return { gesture, edgeDrag };
}
