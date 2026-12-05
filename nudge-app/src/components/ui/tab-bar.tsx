/**
 * The floating pill tab bar from the wireframes. The active tab is a teal circle that springs
 * between positions; the pill is frosted glass where the OS supports it. Content scrolling under
 * the bar is frosted edge to edge across the pill's row, so it doesn't show through sharply
 * beside and below the pill.
 *
 * A tab can float something of its own with the pill (`useTabBarAccessory`), as Teacher Home does
 * with Ask Nudge: it gets a layer one pill-height taller than the bar, so it can float above the
 * frosted strip or sit on it beside the pill, and the pill stays centered either way.
 */
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { springs } from "@/lib/motion";
import { useAccessoryFor } from "@/lib/tab-bar-accessory";

import { BottomBackdrop } from "./bottom-backdrop";
import { Icon, type IconName } from "./icon";
import { Tappable } from "./tappable";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const SLOT = 52;
const GAP = 6;
/** The pill's outer size: its slots, 6 points of padding all round, and a hairline border. */
export const PILL_HEIGHT = SLOT + 14;
export const pillWidth = (tabs: number) => tabs * SLOT + (tabs - 1) * GAP + 14;
/** Space between the pill and an accessory beside it. */
export const ACCESSORY_GAP = 10;
/**
 * Space between the pill and an accessory above it: room for the frosted strip, which starts
 * just above the pill, and its fade, with a clear gap left before the accessory.
 */
export const ACCESSORY_RISE = 26;

/** A soft shadow, so glass reads as floating without a backdrop behind it. */
export const floatShadow = {
  shadowColor: "#0f1b1d",
  shadowOpacity: 0.12,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
} as const;

export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter(
    (route) => descriptors[route.key].options.tabBarIcon !== undefined
  );
  const activeIndex = Math.max(
    0,
    routes.findIndex((route) => route.key === state.routes[state.index].key)
  );

  const accessory = useAccessoryFor(state.routes[state.index]?.name);

  const indicator = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(activeIndex * (SLOT + GAP), springs.snappy) }],
  }));

  const glass = isLiquidGlassAvailable();
  const Container = glass ? GlassView : BlurView;
  const containerProps = glass
    ? { glassEffectStyle: "regular" as const }
    : { intensity: 60, tint: "systemChromeMaterial" as const };

  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
      {/* Room for the accessory to sit above the pill; touches pass through it. */}
      {accessory ? (
        <View pointerEvents="none" style={{ height: PILL_HEIGHT + ACCESSORY_RISE }} />
      ) : null}
      {/* The frosted strip covers only the pill's row; an accessory above it floats free. */}
      <View
        pointerEvents="box-none"
        className="items-center"
        style={{ paddingTop: 8, paddingBottom: Math.max(insets.bottom - 6, 10) }}
      >
        {/* Frosted from just above the pill down; an accessory above stays clear of it. */}
        <BottomBackdrop top={4} />
        <View style={{ borderRadius: 999 }}>
          <Container
            {...containerProps}
            style={{ borderRadius: 999, overflow: "hidden", padding: 6, borderCurve: "continuous" }}
            className="border border-border"
          >
            <View className="flex-row" style={{ gap: GAP }}>
              <Animated.View
                className="absolute bg-accent"
                style={[{ width: SLOT, height: SLOT - 8, top: 4, borderRadius: 999 }, indicator]}
              />
              {routes.map((route, index) => {
                const focused = index === activeIndex;
                const { options } = descriptors[route.key];
                const icon = (options.tabBarIcon as unknown as () => IconName)();
                return (
                  <Tappable
                    key={route.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: focused }}
                    accessibilityLabel={options.title ?? route.name}
                    className="items-center justify-center"
                    style={{ width: SLOT, height: SLOT }}
                    scale={0.9}
                    onPress={() => {
                      const event = emitter.emit({
                        type: "tabPress",
                        target: route.key,
                        canPreventDefault: true,
                      });
                      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                    }}
                  >
                    <Icon name={icon} size={19} color={focused ? "accent-foreground" : "muted"} />
                  </Tappable>
                );
              })}
            </View>
          </Container>
        </View>
      </View>
      {accessory ? (
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 8,
            height: PILL_HEIGHT * 2 + ACCESSORY_RISE,
          }}
        >
          {accessory({ pillWidth: pillWidth(routes.length) })}
        </View>
      ) : null}
    </View>
  );
}
