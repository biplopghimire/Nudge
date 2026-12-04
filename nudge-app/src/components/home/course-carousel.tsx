/**
 * Student Home's courses as a curved 3D carousel of liquid glass cards. The course in the middle
 * faces you; the ones beside it turn away, shrink and fade into depth, so the row reads as a
 * curved wall you swipe around. Each card is a pane of glass over soft patches of its course's
 * colour, so the colour glows through the glass.
 *
 * The course due soonest starts in the middle, with the others on both sides.
 *
 * Swiping snaps course to course with a tick. Tapping a card at the side brings it to the middle;
 * tapping the one in the middle opens it. `onFocus` says which course is in the middle, so the
 * rest of the page (Ask Nudge) can follow it.
 */
import type { StudentCourseSummary } from "@api";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useRef } from "react";
import { Pressable, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { Icon } from "@/components/ui/icon";
import { courseLook, type Hue } from "@/lib/course-look";
import { haptics } from "@/lib/haptics";
import { enterUp, springs } from "@/lib/motion";

/** The page's side padding, which the carousel reaches past to run edge to edge. */
const PAGE_PAD = 20;
const RADIUS = 30;

type Palette = { glow: string; haze: string; ink: string; inkSoft: string; strong: string };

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

export function CourseCarousel({
  courses,
  start = 0,
  dueSoonId,
  onFocus,
  onOpen,
}: {
  /** In carousel order. */
  courses: StudentCourseSummary[];
  /** Which course starts in the middle. */
  start?: number;
  /** The course with the work due soonest; its due chip is filled in. */
  dueSoonId?: string;
  onFocus: (course: StudentCourseSummary) => void;
  onOpen: (course: StudentCourseSummary) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.round(Math.min(width * 0.58, 260));
  const cardHeight = Math.round(cardWidth * 1.08);
  // Cards sit closer than their width, so the ones beside the middle tuck behind it.
  const spacing = Math.round(cardWidth * 0.74);
  const side = (width - spacing) / 2;

  const x = useSharedValue(start * spacing);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const focused = useRef(start);

  const onScroll = useAnimatedScrollHandler((event) => {
    x.value = event.contentOffset.x;
  });

  const focus = (index: number) => {
    if (index === focused.current || !courses[index]) return;
    focused.current = index;
    haptics.tap();
    onFocus(courses[index]);
  };
  useAnimatedReaction(
    () => Math.round(x.value / spacing),
    (index, previous) => {
      if (previous !== null && index !== previous) scheduleOnRN(focus, index);
    }
  );

  const press = (index: number) => {
    if (index === focused.current) {
      haptics.press();
      onOpen(courses[index]);
    } else {
      scrollRef.current?.scrollTo({ x: index * spacing, animated: true });
    }
  };

  return (
    <View style={{ marginHorizontal: -PAGE_PAD }}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentOffset={{ x: start * spacing, y: 0 }}
        snapToInterval={spacing}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: side, paddingVertical: 14 }}
        // the cards lean out past their slots; let them
        style={{ overflow: "visible" }}
      >
        {courses.map((course, index) => (
          <Card
            key={course.id}
            course={course}
            index={index}
            x={x}
            spacing={spacing}
            width={cardWidth}
            height={cardHeight}
            dueSoon={course.id === dueSoonId}
            onPress={() => press(index)}
          />
        ))}
      </Animated.ScrollView>
      {courses.length > 1 ? <Dots count={courses.length} x={x} spacing={spacing} /> : null}
    </View>
  );
}

function Card({
  course,
  index,
  x,
  spacing,
  width,
  height,
  dueSoon,
  onPress,
}: {
  course: StudentCourseSummary;
  index: number;
  x: SharedValue<number>;
  spacing: number;
  width: number;
  height: number;
  dueSoon: boolean;
  onPress: () => void;
}) {
  const dark = useColorScheme() === "dark";
  const { icon, hue } = courseLook(course.code);
  const palette = PALETTES[hue][dark ? "dark" : "light"];
  const glass = isLiquidGlassAvailable();
  const pressed = useSharedValue(0);

  // Where the card is from the middle, in slots: 0 in the middle, 1 one to the right, -1 one to the left.
  const style = useAnimatedStyle(() => {
    const d = index - x.value / spacing;
    const far = Math.abs(d);
    return {
      opacity: interpolate(far, [0, 1, 2.4], [1, 0.82, 0], Extrapolation.CLAMP),
      transform: [
        { perspective: 900 },
        // pulled in a little toward the middle, so the curve closes around you
        {
          translateX: interpolate(d, [-2, -1, 0, 1, 2], [34, 14, 0, -14, -34], Extrapolation.CLAMP),
        },
        { translateY: interpolate(far, [0, 1, 2], [0, 10, 26], Extrapolation.CLAMP) },
        {
          rotateY: `${interpolate(d, [-2, -1, 0, 1, 2], [-56, -40, 0, 40, 56], Extrapolation.CLAMP)}deg`,
        },
        {
          scale:
            interpolate(far, [0, 1, 2], [1, 0.84, 0.7], Extrapolation.CLAMP) *
            (1 - pressed.value * 0.03),
        },
      ],
    };
  });
  // The card nearest the middle draws over its neighbours.
  const layer = useAnimatedStyle(() => ({
    zIndex: Math.round(100 - Math.abs(index - x.value / spacing) * 10),
  }));
  // The colour under the glass drifts the other way as the card turns, so it reads as depth.
  const drift = useAnimatedStyle(() => {
    const d = index - x.value / spacing;
    return {
      transform: [{ translateX: interpolate(d, [-1, 0, 1], [-26, 0, 26], Extrapolation.CLAMP) }],
    };
  });

  return (
    <Animated.View style={[{ width: spacing, height }, layer]}>
      <Animated.View
        entering={enterUp(index * 80)}
        style={{ position: "absolute", left: (spacing - width) / 2, top: 0, width, height }}
      >
        <Animated.View style={[{ flex: 1 }, style]}>
          <Pressable
            onPress={onPress}
            onPressIn={() => pressed.set(withSpring(1, springs.snappy))}
            onPressOut={() => pressed.set(withSpring(0, springs.bouncy))}
            accessibilityRole="button"
            accessibilityLabel={`${course.code}, ${course.teacherName}${course.nextDue ? `, ${course.nextDue}` : ""}`}
            accessibilityHint="Opens a chat about this course"
            style={{
              flex: 1,
              borderRadius: RADIUS,
              borderCurve: "continuous",
              overflow: "hidden",
              backgroundColor: palette.glow,
            }}
          >
            {/* the colour the glass sits on */}
            <Animated.View style={[{ position: "absolute", inset: 0 }, drift]}>
              <View
                style={{
                  position: "absolute",
                  left: -width * 0.22,
                  top: -width * 0.18,
                  width: width * 0.95,
                  height: width * 0.95,
                  borderRadius: width,
                  backgroundColor: palette.haze,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  right: -width * 0.3,
                  bottom: height * 0.12,
                  width: width * 0.7,
                  height: width * 0.7,
                  borderRadius: width,
                  backgroundColor: palette.strong,
                  opacity: dark ? 0.45 : 0.7,
                }}
              />
            </Animated.View>

            {/* the glass */}
            {glass ? (
              <>
                {/* soften the colour first, so the glass reads frosted rather than see-through */}
                <BlurView
                  intensity={40}
                  tint={dark ? "dark" : "light"}
                  style={{ position: "absolute", inset: 0 }}
                />
                <GlassView
                  glassEffectStyle="clear"
                  isInteractive
                  style={{ position: "absolute", inset: 0, borderRadius: RADIUS }}
                />
              </>
            ) : (
              <>
                <BlurView
                  intensity={50}
                  tint={dark ? "dark" : "light"}
                  style={{ position: "absolute", inset: 0 }}
                />
                <View
                  style={{
                    position: "absolute",
                    inset: 0,
                    backgroundColor: dark ? "rgba(20,20,22,0.25)" : "rgba(255,255,255,0.3)",
                  }}
                />
              </>
            )}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: RADIUS,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.85)",
              }}
            />

            <View
              pointerEvents="none"
              style={{ flex: 1, padding: 18, justifyContent: "space-between" }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.7)",
                }}
              >
                <Icon name={icon} size={20} color={palette.inkSoft} />
              </View>
              <View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    fontSize: 28,
                    fontWeight: "700",
                    letterSpacing: -0.5,
                    color: palette.ink,
                  }}
                >
                  {course.code}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ marginTop: 2, fontSize: 14, color: palette.inkSoft }}
                >
                  {course.teacherName} · {course.section}
                </Text>
                <View
                  style={{
                    alignSelf: "flex-start",
                    marginTop: 12,
                    borderRadius: 999,
                    paddingHorizontal: 11,
                    paddingVertical: 5,
                    backgroundColor: dueSoon
                      ? palette.strong
                      : dark
                        ? "rgba(255,255,255,0.14)"
                        : "rgba(255,255,255,0.7)",
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: dueSoon ? "#fff" : palette.ink,
                    }}
                  >
                    {course.nextDue ?? "Nothing due"}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

/** Which course is in the middle: the dot under it stretches into a bar. */
function Dots({ count, x, spacing }: { count: number; x: SharedValue<number>; spacing: number }) {
  return (
    <View className="mt-1 flex-row items-center justify-center gap-1.5">
      {Array.from({ length: count }, (_, index) => (
        <Dot key={index} index={index} x={x} spacing={spacing} />
      ))}
    </View>
  );
}

function Dot({ index, x, spacing }: { index: number; x: SharedValue<number>; spacing: number }) {
  const style = useAnimatedStyle(() => {
    const near = 1 - Math.min(1, Math.abs(index - x.value / spacing));
    return { width: 6 + near * 12, opacity: 0.35 + near * 0.65 };
  });
  return <Animated.View className="h-1.5 rounded-full bg-mint-foreground" style={style} />;
}
