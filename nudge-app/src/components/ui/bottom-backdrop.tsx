import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { useCSSVariable } from "uniwind";

const FADE = 20;

/**
 * Frosted backdrop for a bar pinned to the bottom of the screen, edge to edge and down
 * to the screen's bottom edge. Without it only the bar itself is blurred, and content
 * scrolling underneath stays sharp in the gaps beside and below it. A short fade above
 * softens where the blur begins. Fills its parent, so the parent must wrap the bar and
 * its bottom padding.
 */
export function BottomBackdrop() {
  const background = useCSSVariable("--background");
  // The fade needs a 6-digit hex color to build its see-through end from.
  const hex = typeof background === "string" && /^#[0-9a-f]{6}$/i.test(background) ? background : null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {hex ? (
        <LinearGradient colors={[`${hex}00`, `${hex}b3`]} style={{ position: "absolute", left: 0, right: 0, top: -FADE, height: FADE }} />
      ) : null}
      <BlurView intensity={40} tint="systemChromeMaterial" style={StyleSheet.absoluteFill} />
    </View>
  );
}
