/**
 * The chat's + menu: a small card that pops up from the + button with Camera, Photo library and
 * Files. The composer's + turns into an × while it's open, and the chat behind it dims.
 */
import { Pressable, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from "react-native-reanimated";
import { useCSSVariable } from "uniwind";

import { Icon, type IconName } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";
import { spring, springs } from "@/lib/motion";

import type { AttachChoice } from "./attach-sheet";

type Option = { choice: AttachChoice; icon: IconName; title: string; detail: string };

const OPTIONS: Option[] = [
  { choice: "camera", icon: "camera", title: "Camera", detail: "Snap your work" },
  { choice: "library", icon: "photo", title: "Photo library", detail: "Pick an existing photo" },
  { choice: "files", icon: "file", title: "Files", detail: "PDF or document" },
];

/** About two-thirds of the screen, so the chat stays in view beside it. */
const MAX_WIDTH = 290;
/** The space between the card and the top of the composer. */
const GAP = 10;

const color = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);

/** Dims the chat while the menu is open; a tap anywhere on it closes the menu. */
export function AttachMenuBackdrop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dark = useColorScheme() === "dark";
  if (!open) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(140)}
      exiting={FadeOut.duration(120)}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
    >
      <Pressable
        onPress={onClose}
        style={{ flex: 1, backgroundColor: dark ? "rgba(0,0,0,0.35)" : "rgba(15,27,29,0.12)" }}
        accessibilityLabel="Close attach menu"
      />
    </Animated.View>
  );
}

/**
 * The card itself. Place it inside the composer's container, after the composer, and pass that
 * container's height as `above`: the card sits just over it, lined up with the + button.
 */
export function AttachMenu({
  open,
  above,
  onClose,
  onChoose,
}: {
  open: boolean;
  /** How far up from the container's bottom edge the composer's top is. */
  above: number;
  onClose: () => void;
  onChoose: (choice: AttachChoice) => void;
}) {
  const { width } = useWindowDimensions();
  const card = color(useCSSVariable("--overlay"), "#ffffff");
  const pressedRow = color(useCSSVariable("--mint-soft"), "#e2f4ee");
  const tile = color(useCSSVariable("--surface-secondary"), "#f3f6f5");
  if (!open) return null;
  return (
    <Animated.View
      entering={spring(new ZoomIn(), springs.snappy)}
      exiting={ZoomOut.duration(140)}
      style={{
        position: "absolute",
        bottom: above + GAP,
        left: 12,
        width: Math.min(MAX_WIDTH, Math.round(width * 0.7)),
        padding: 8,
        gap: 2,
        backgroundColor: card,
        borderRadius: 26,
        borderCurve: "continuous",
        transformOrigin: "bottom left",
        shadowColor: "#000",
        shadowOpacity: 0.16,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
      }}
      accessibilityViewIsModal
      testID="attach-menu"
    >
      {OPTIONS.map((option) => (
        <Pressable
          key={option.choice}
          onPress={() => {
            haptics.tap();
            onClose();
            onChoose(option.choice);
          }}
          accessibilityRole="button"
          accessibilityLabel={option.title}
          accessibilityHint={option.detail}
          // Only the row being held lights up.
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 18,
            borderCurve: "continuous",
            backgroundColor: pressed ? pressedRow : "transparent",
          })}
        >
          {({ pressed }) => (
            <>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? card : tile,
                }}
              >
                <Icon name={option.icon} size={17} color="mint-foreground" />
              </View>
              <View style={{ flex: 1 }}>
                <Text className="text-[16px] font-semibold text-foreground">{option.title}</Text>
                <Text className="text-[13px] text-muted">{option.detail}</Text>
              </View>
            </>
          )}
        </Pressable>
      ))}
    </Animated.View>
  );
}
