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

import { CourseGlass, useCourseLook } from "@/components/ui/course-glass";
import { Icon } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";
import { enterUp, springs } from "@/lib/motion";

/** The page's side padding, which the carousel reaches past to run edge to edge. */
const PAGE_PAD = 20;
const RADIUS = 30;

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
  const { icon, palette } = useCourseLook(course.code);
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
            <CourseGlass
              palette={palette}
              dark={dark}
              width={width}
              height={height}
              radius={RADIUS}
              drift={drift}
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
