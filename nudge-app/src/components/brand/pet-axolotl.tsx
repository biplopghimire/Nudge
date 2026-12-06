/**
 * The axolotl as something to play with, on Teacher Home's hero and Student Home's title:
 * - Tap it: a wiggle. Three quick taps: a spin and a hop.
 * - Pull the page down: it stretches with the pull (`stretch`, in points pulled).
 * - Switch sections: it swims out one side and back in the other (`swimKey`).
 * - Its eyes follow the phone's tilt, a finger held on the hero, and glance at any button
 *   touch anywhere on the screen (`useAxolotlLook`).
 * Under Reduce Motion it stays put.
 */
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, View } from "react-native";
import Animated, {
  Easing,
  SensorType,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import {
  type AvatarAccessory,
  type AvatarLook,
  type AvatarState,
  NudgeAvatar,
} from "@/components/brand/nudge-avatar";
import { haptics } from "@/lib/haptics";
import { onPress as onAnyPress } from "@/lib/look-at";
import { springs } from "@/lib/motion";

const clamp = (v: number) => {
  "worklet";
  return Math.max(-1, Math.min(1, v));
};

/**
 * Where the eyes look. The phone's tilt moves them (measured from a slowly drifting rest
 * position, so any way of holding the phone reads as straight ahead); while a finger is down,
 * they follow the finger instead. Spread `handlers` on the view the finger can touch, and put
 * `anchor` on the view wrapping the axolotl.
 */
export function useAxolotlLook(enabled = true) {
  const sensor = useAnimatedSensor(SensorType.ROTATION, { interval: "auto" });
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const touching = useSharedValue(false);
  const restRoll = useSharedValue<number | null>(null);
  const restPitch = useSharedValue<number | null>(null);
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const centre = useRef<{ x: number; y: number } | null>(null);
  // A finger on the hero itself is followed, not glanced at.
  const following = useRef(false);
  // While a screen holds the gaze (`hold`), touches elsewhere don't pull it away.
  const held = useRef(false);
  const glanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useAnimatedReaction(
    () => sensor.sensor.value,
    (now) => {
      if (!enabled || touching.value) return;
      if (restRoll.value === null || restPitch.value === null) {
        restRoll.value = now.roll;
        restPitch.value = now.pitch;
        return;
      }
      restRoll.value += (now.roll - restRoll.value) * 0.02;
      restPitch.value += (now.pitch - restPitch.value) * 0.02;
      x.value += (clamp((now.roll - restRoll.value) / 0.3) - x.value) * 0.2;
      y.value += (clamp((now.pitch - restPitch.value) / 0.3) - y.value) * 0.2;
    }
  );

  // Glance wherever the teacher touches, then look back ahead.
  useEffect(() => {
    if (!enabled) return;
    const stop = onAnyPress((pageX, pageY) => {
      if (following.current || held.current) return;
      anchor.current?.measureInWindow(
        (left: number, top: number, width: number, height: number) => {
          const dx = pageX - (left + width / 2);
          const dy = pageY - (top + height / 2);
          // Far or near, it looks straight at the press: only the direction counts.
          const length = Math.max(1, Math.hypot(dx, dy));
          touching.set(true);
          x.set(withSpring(dx / length, springs.snappy));
          y.set(withSpring(dy / length, springs.snappy));
          clearTimeout(glanceTimer.current);
          glanceTimer.current = setTimeout(() => {
            touching.set(false);
            x.set(withSpring(0, springs.smooth));
            y.set(withSpring(0, springs.smooth));
          }, 1200);
        }
      );
    });
    return () => {
      stop();
      clearTimeout(glanceTimer.current);
    };
  }, [enabled, touching, x, y]);

  const follow = (event: GestureResponderEvent) => {
    const c = centre.current;
    if (!c) return;
    // A finger about 150 points away gets a full look; nearer, a partial one.
    x.set(withSpring(clamp((event.nativeEvent.pageX - c.x) / 150), springs.snappy));
    y.set(withSpring(clamp((event.nativeEvent.pageY - c.y) / 150), springs.snappy));
  };

  const handlers = {
    onTouchStart: (event: GestureResponderEvent) => {
      if (!enabled) return;
      following.current = true;
      touching.set(true);
      const { pageX, pageY } = event.nativeEvent;
      anchor.current?.measureInWindow(
        (left: number, top: number, width: number, height: number) => {
          centre.current = { x: left + width / 2, y: top + height / 2 };
          follow({ nativeEvent: { pageX, pageY } } as GestureResponderEvent);
        }
      );
    },
    onTouchMove: (event: GestureResponderEvent) => {
      if (enabled) follow(event);
    },
    onTouchEnd: () => {
      following.current = false;
      touching.set(false);
      x.set(withSpring(0, springs.smooth));
      y.set(withSpring(0, springs.smooth));
    },
    onTouchCancel: () => {
      following.current = false;
      touching.set(false);
      x.set(withSpring(0, springs.smooth));
      y.set(withSpring(0, springs.smooth));
    },
  };

  /** Look at a point (-1 … 1 on each axis) until `release`, whatever else happens. */
  const hold = (lookX: number, lookY: number) => {
    held.current = true;
    clearTimeout(glanceTimer.current);
    touching.set(true);
    x.set(withSpring(lookX, springs.snappy));
    y.set(withSpring(lookY, springs.snappy));
  };
  const release = () => {
    if (!held.current) return;
    held.current = false;
    touching.set(false);
    x.set(withSpring(0, springs.smooth));
    y.set(withSpring(0, springs.smooth));
  };

  return { look: { x, y } satisfies AvatarLook, handlers, anchor, hold, release };
}

/** How long it stays happy after a refresh lands. */
const CELEBRATE_MS = 900;

/**
 * The axolotl's part in pull to refresh: `pull` is how far the finger has pulled the page
 * (for `stretch`), and `celebrating` is true for a moment after a refresh finishes. Spread
 * `scrollHandlers` on the page's ScrollView, and call `trackPull` from its onScroll if the
 * page needs onScroll for something else too.
 */
export function useAxolotlPull(refreshing: boolean) {
  const pull = useSharedValue(0);
  const dragging = useRef(false);
  const [celebrating, setCelebrating] = useState(false);
  const wasRefreshing = useRef(false);

  useEffect(() => {
    if (wasRefreshing.current && !refreshing) {
      setCelebrating(true);
      const timer = setTimeout(() => setCelebrating(false), CELEBRATE_MS);
      wasRefreshing.current = false;
      return () => clearTimeout(timer);
    }
    wasRefreshing.current = refreshing;
  }, [refreshing]);

  // Stretch only while the finger pulls: once it lets go, the axolotl lands at once, even
  // while the page is held open for the refresh or springs back after it.
  const trackPull = (offsetY: number) => {
    if (dragging.current) pull.set(Math.max(0, -offsetY));
  };
  const scrollHandlers = {
    onScrollBeginDrag: () => {
      dragging.current = true;
    },
    onScrollEndDrag: () => {
      dragging.current = false;
      pull.set(withTiming(0, { duration: 160 }));
    },
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) =>
      trackPull(event.nativeEvent.contentOffset.y),
    scrollEventThrottle: 16,
  };

  return { pull, celebrating, trackPull, scrollHandlers };
}

export function PetAxolotl({
  size,
  state,
  accessory,
  look,
  stretch,
  swimKey,
  anchor,
}: {
  size: number;
  state: AvatarState;
  accessory?: AvatarAccessory | null;
  look?: AvatarLook;
  /** How far the page is pulled down, in points. */
  stretch?: SharedValue<number>;
  /** Changing this sends it swimming across. */
  swimKey?: string;
  anchor?: React.RefObject<ComponentRef<typeof View> | null>;
}) {
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);
  const squish = useSharedValue(0);
  const hop = useSharedValue(0);
  const swim = useSharedValue(0);
  const taps = useRef<number[]>([]);
  const lastSwimKey = useRef(swimKey);

  useEffect(() => {
    if (swimKey === lastSwimKey.current) return;
    lastSwimKey.current = swimKey;
    if (reduceMotion) return;
    // Out to the right, then in from the left: quick, so switching never waits on it.
    swim.value = withSequence(
      withTiming(1, { duration: 180, easing: Easing.in(Easing.quad) }),
      withTiming(-1, { duration: 0 }),
      withSpring(0, springs.smooth)
    );
  }, [swimKey, reduceMotion, swim]);

  function onPress() {
    if (reduceMotion) return;
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 700), now];
    if (taps.current.length >= 3) {
      taps.current = [];
      haptics.success();
      spin.value = withSequence(
        withTiming(360, { duration: 640, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 0 })
      );
      hop.value = withSequence(
        withTiming(-0.15, { duration: 240, easing: Easing.out(Easing.quad) }),
        withSpring(0, springs.bouncy)
      );
      return;
    }
    haptics.tap();
    spin.value = withSequence(
      withTiming(-10, { duration: 70 }),
      withTiming(10, { duration: 100 }),
      withTiming(-6, { duration: 90 }),
      withSpring(0, springs.snappy)
    );
    squish.value = withSequence(withTiming(1, { duration: 80 }), withSpring(0, springs.bouncy));
  }

  const style = useAnimatedStyle(() => {
    const pull = stretch ? Math.max(0, Math.min(1, stretch.value / 110)) : 0;
    const stretchY = 1 + 0.16 * pull - 0.08 * squish.value;
    const stretchX = 1 - 0.07 * pull + 0.06 * squish.value;
    return {
      opacity: 1 - Math.abs(swim.value) * 0.9,
      transform: [
        { translateX: swim.value * size * 0.7 },
        // Stretch from its feet, so it reaches up as the page comes down.
        { translateY: hop.value * size - ((stretchY - 1) * size * 0.83) / 2 },
        { rotate: `${spin.value}deg` },
        { scaleX: stretchX },
        { scaleY: stretchY },
      ],
    };
  });

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Nudge"
      accessibilityHint="Tap to make it wiggle"
    >
      <View ref={anchor} collapsable={false}>
        <Animated.View style={style}>
          <NudgeAvatar size={size} state={state} accessory={accessory} look={look} effects />
        </Animated.View>
      </View>
    </Pressable>
  );
}
