/**
 * The menu a long-pressed message opens: a pane of glass beside the message with Copy, and for
 * Nudge's replies, Report. It opens below the message, or above it when there's no room.
 */
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Modal, Pressable, Text, useColorScheme, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";
import { spring, springs } from "@/lib/motion";

import type { Anchor } from "./messages";

const WIDTH = 210;
const ROW = 46;
const GAP = 8;
/** Keeps the menu clear of the composer. */
const BOTTOM_ROOM = 110;

export type MenuItem = { label: string; icon: IconName; danger?: boolean; onPress: () => void };

export function MessageMenu({
  anchor,
  side,
  items,
  onClose,
}: {
  anchor: Anchor | null;
  /** Which edge of the message the menu lines up with: sent messages sit right, replies left. */
  side: "left" | "right";
  items: MenuItem[];
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const glass = isLiquidGlassAvailable();
  if (!anchor) return null;

  const menuHeight = items.length * ROW;
  const below = anchor.y + anchor.height + GAP;
  const top =
    below + menuHeight < height - BOTTOM_ROOM
      ? below
      : Math.max(insets.top + GAP, anchor.y - menuHeight - GAP);
  const left =
    side === "right"
      ? Math.max(16, anchor.x + anchor.width - WIDTH)
      : Math.min(width - WIDTH - 16, Math.max(16, anchor.x));

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View
        entering={FadeIn.duration(140)}
        exiting={FadeOut.duration(120)}
        style={{ flex: 1 }}
      >
        <Pressable
          onPress={onClose}
          style={{ flex: 1, backgroundColor: dark ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.1)" }}
          accessibilityLabel="Close menu"
        />
        <Animated.View
          entering={spring(new ZoomIn(), springs.snappy)}
          style={{
            position: "absolute",
            top,
            left,
            width: WIDTH,
            borderRadius: 22,
            borderCurve: "continuous",
            overflow: "hidden",
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 10 },
          }}
        >
          {glass ? (
            <GlassView glassEffectStyle="regular" style={{ position: "absolute", inset: 0 }} />
          ) : (
            <BlurView
              intensity={80}
              tint={dark ? "dark" : "light"}
              style={{ position: "absolute", inset: 0 }}
            />
          )}
          {items.map((item, index) => (
            <Pressable
              key={item.label}
              onPress={() => {
                haptics.tap();
                onClose();
                item.onPress();
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({
                height: ROW,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 16,
                backgroundColor: pressed
                  ? dark
                    ? "rgba(255,255,255,0.1)"
                    : "rgba(0,0,0,0.06)"
                  : undefined,
                borderTopWidth: index ? 0.5 : 0,
                borderTopColor: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)",
              })}
            >
              <Text
                style={{
                  fontSize: 16,
                  color: item.danger ? "#E5484D" : dark ? "#F2F4F4" : "#0F1B1D",
                }}
              >
                {item.label}
              </Text>
              <Icon
                name={item.icon}
                size={15}
                color={item.danger ? "#E5484D" : dark ? "#F2F4F4" : "#0F1B1D"}
                weight="medium"
              />
            </Pressable>
          ))}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
