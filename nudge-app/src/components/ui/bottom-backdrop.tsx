import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, useColorScheme, View } from "react-native";
import { useCSSVariable } from "uniwind";

const FADE = 20;

/**
 * Frosted backdrop for a bar pinned to the bottom of the screen, edge to edge and down
 * to the screen's bottom edge. Without it only the bar itself is blurred, and content
 * scrolling underneath stays sharp in the gaps beside and below it. A short fade above
 * softens where the blur begins. Fills its parent, so the parent must wrap the bar and
 * its bottom padding. `top` starts it lower than the parent's top edge, for a shorter strip.
 *
 * The blur itself is neutral and the app's own background color is laid over it, so the
 * strip is the same hue as the screen. A system material tint would wash it gray.
 */
export function BottomBackdrop({ top = 0 }: { top?: number } = {}) {
  const dark = useColorScheme() === "dark";
  const background = useCSSVariable("--background");
  // The fade and the wash need a 6-digit hex color to build see-through versions from.
  const hex = typeof background === "string" && /^#[0-9a-f]{6}$/i.test(background) ? background : null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top }]}>
      {hex ? (
        <LinearGradient colors={[`${hex}00`, `${hex}b3`]} style={{ position: "absolute", left: 0, right: 0, top: -FADE, height: FADE }} />
      ) : null}
      <BlurView intensity={30} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
      {hex ? <View style={[StyleSheet.absoluteFill, { backgroundColor: `${hex}b3` }]} /> : null}
    </View>
  );
}
