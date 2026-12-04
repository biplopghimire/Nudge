/**
 * A course's own colours, and the liquid glass its cards are made of: soft patches of the
 * course's colour, blurred, under a pane of glass. Home's carousel and Chats share it, so a
 * course looks the same wherever it shows up.
 */
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useColorScheme, View } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import type { ViewStyle } from "react-native";

import { courseLook, type Hue } from "@/lib/course-look";

export type Palette = { glow: string; haze: string; ink: string; inkSoft: string; strong: string };

// Light: pale patches under the glass, dark ink. Dark: deep patches, light ink.
const PALETTES: Record<Hue, { light: Palette; dark: Palette }> = {
  pink: {
    light: {
      glow: "#F4A3BE",
      haze: "#FBD3E0",
      ink: "#4B1528",
      inkSoft: "#993556",
      strong: "#D4537E",
    },
    dark: {
      glow: "#993556",
      haze: "#72243E",
      ink: "#FBEAF0",
      inkSoft: "#F4C0D1",
      strong: "#D4537E",
    },
  },
  violet: {
    light: {
      glow: "#B3ADF0",
      haze: "#DCD9FA",
      ink: "#26215C",
      inkSoft: "#534AB7",
      strong: "#7F77DD",
    },
    dark: {
      glow: "#534AB7",
      haze: "#3C3489",
      ink: "#EEEDFE",
      inkSoft: "#CECBF6",
      strong: "#7F77DD",
    },
  },
  amber: {
    light: {
      glow: "#F7C064",
      haze: "#FBE3B5",
      ink: "#412402",
      inkSoft: "#854F0B",
      strong: "#BA7517",
    },
    dark: {
      glow: "#854F0B",
      haze: "#633806",
      ink: "#FAEEDA",
      inkSoft: "#FAC775",
      strong: "#BA7517",
    },
  },
  teal: {
    light: {
      glow: "#7ED6B9",
      haze: "#C4EEDF",
      ink: "#04342C",
      inkSoft: "#0F6E56",
      strong: "#1D9E75",
    },
    dark: {
      glow: "#0F6E56",
      haze: "#085041",
      ink: "#E1F5EE",
      inkSoft: "#9FE1CB",
      strong: "#1D9E75",
    },
  },
  blue: {
    light: {
      glow: "#8EBFF0",
      haze: "#CFE3F8",
      ink: "#042C53",
      inkSoft: "#185FA5",
      strong: "#378ADD",
    },
    dark: {
      glow: "#185FA5",
      haze: "#0C447C",
      ink: "#E6F1FB",
      inkSoft: "#B5D4F4",
      strong: "#378ADD",
    },
  },
  coral: {
    light: {
      glow: "#F2A88C",
      haze: "#F9D6C8",
      ink: "#4A1B0C",
      inkSoft: "#993C1D",
      strong: "#D85A30",
    },
    dark: {
      glow: "#993C1D",
      haze: "#712B13",
      ink: "#FAECE7",
      inkSoft: "#F5C4B3",
      strong: "#D85A30",
    },
  },
};

/** A course's icon and its colours for the current light or dark mode. */
export function useCourseLook(code: string) {
  const dark = useColorScheme() === "dark";
  const { icon, hue } = courseLook(code);
  return { icon, hue, dark, palette: PALETTES[hue][dark ? "dark" : "light"] };
}

/**
 * The glass itself, filling its parent (which should clip to `radius` and paint `palette.glow`
 * behind it). `drift` moves the colour under the glass, for depth as a card turns or scrolls.
 */
export function CourseGlass({
  palette,
  dark,
  width,
  height,
  radius,
  drift,
}: {
  palette: Palette;
  dark: boolean;
  width: number;
  height: number;
  radius: number;
  drift?: AnimatedStyle<ViewStyle>;
}) {
  const glass = isLiquidGlassAvailable();
  const size = Math.min(width, height * 1.2);
  return (
    <>
      {/* the colour the glass sits on */}
      <Animated.View style={[{ position: "absolute", inset: 0 }, drift]}>
        <View
          style={{
            position: "absolute",
            left: -size * 0.22,
            top: -size * 0.18,
            width: size * 0.95,
            height: size * 0.95,
            borderRadius: size,
            backgroundColor: palette.haze,
          }}
        />
        <View
          style={{
            position: "absolute",
            right: -size * 0.3,
            bottom: height * 0.12,
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size,
            backgroundColor: palette.strong,
            opacity: dark ? 0.45 : 0.7,
          }}
        />
      </Animated.View>

      {/* soften the colour first, so the glass reads frosted rather than see-through */}
      <BlurView
        intensity={glass ? 40 : 50}
        tint={dark ? "dark" : "light"}
        style={{ position: "absolute", inset: 0 }}
      />
      {glass ? (
        <GlassView
          glassEffectStyle="clear"
          isInteractive
          style={{ position: "absolute", inset: 0, borderRadius: radius }}
        />
      ) : (
        <View
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: dark ? "rgba(20,20,22,0.25)" : "rgba(255,255,255,0.3)",
          }}
        />
      )}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: radius,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.85)",
        }}
      />
    </>
  );
}
