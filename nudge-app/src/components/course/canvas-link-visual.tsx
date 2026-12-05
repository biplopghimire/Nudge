/**
 * Nudge and Canvas side by side on a dotted panel, joined by a line. Before Canvas is connected
 * the line is dashed and waiting; once it's connected, it lights up and files flow from Canvas
 * into Nudge.
 */
import {
  BlurMask,
  Canvas,
  Circle,
  DashPathEffect,
  LinearGradient as SkiaGradient,
  Path,
  Skia,
  vec,
} from "@shopify/react-native-skia";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useState } from "react";
import { Image, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useCSSVariable } from "uniwind";

import { CANVAS_MARK } from "@/components/brand/canvas-logo";
import { NudgeAvatar } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { enterPop, timings } from "@/lib/motion";

const DEFAULT_HEIGHT = 176;
const TILE = 68;
const NODE = 30;
const DOT_GAP = 16;
const CANVAS_RED = "#e4262a";

/**
 * The white frame around each logo, lifted off the panel like the app's other cards. The frame
 * zooms in and the logo fades in on top at full size: zooming the axolotl's view would stretch
 * its drawing, and it stayed blurry on first load (#107).
 */
function Tile({
  children,
  delay,
  className = "bg-surface",
}: {
  children: React.ReactNode;
  delay: number;
  className?: string;
}) {
  return (
    <View style={{ width: TILE, height: TILE }} className="items-center justify-center">
      <Animated.View
        entering={enterPop(delay)}
        className={`border border-separator ${className}`}
        style={{
          position: "absolute",
          width: TILE,
          height: TILE,
          borderRadius: 22,
          borderCurve: "continuous",
          shadowColor: "#0f1b1d",
          shadowOpacity: 0.08,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
        }}
      />
      <Animated.View entering={FadeIn.duration(timings.base.duration).delay(delay + 80)}>
        {children}
      </Animated.View>
    </View>
  );
}

/** The knot in the middle of the line: a link while waiting, a check once connected. */
function Node({ connected }: { connected: boolean }) {
  const ring = useSharedValue(0);
  const pop = useSharedValue(connected ? 1 : 0);

  useEffect(() => {
    ring.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }),
      -1,
      false
    );
    return () => cancelAnimation(ring);
  }, [ring]);

  useEffect(() => {
    pop.value = withDelay(250, withSpring(connected ? 1 : 0, { damping: 12 }));
  }, [connected, pop]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - ring.value),
    transform: [{ scale: 1 + ring.value * 0.9 }],
  }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ scale: 0.6 + pop.value * 0.4 }],
  }));
  const linkStyle = useAnimatedStyle(() => ({ opacity: 1 - pop.value }));

  return (
    <View style={{ width: NODE, height: NODE }} className="items-center justify-center">
      <Animated.View
        style={[
          {
            position: "absolute",
            width: NODE,
            height: NODE,
            borderRadius: NODE / 2,
            borderWidth: 1.5,
          },
          ringStyle,
        ]}
        className={connected ? "border-success" : "border-accent"}
      />
      <Animated.View
        style={[
          { position: "absolute", width: NODE, height: NODE, borderRadius: NODE / 2 },
          linkStyle,
        ]}
        className="items-center justify-center border border-separator bg-surface"
      >
        <Icon name="link" size={13} color="muted" />
      </Animated.View>
      <Animated.View
        style={[
          { position: "absolute", width: NODE, height: NODE, borderRadius: NODE / 2 },
          checkStyle,
        ]}
        className="items-center justify-center bg-success"
      >
        <Icon name="check" size={13} color="success-foreground" />
      </Animated.View>
    </View>
  );
}

export function CanvasLinkVisual({
  connected,
  height = DEFAULT_HEIGHT,
}: {
  connected: boolean;
  height?: number;
}) {
  const [width, setWidth] = useState(0);
  const foreground = (useCSSVariable("--foreground") as string | undefined) ?? "#0f1b1d";
  const accent = (useCSSVariable("--accent") as string | undefined) ?? "#1f5c60";
  const panel = (useCSSVariable("--surface-secondary") as string | undefined) ?? "#f3f6f5";

  // Tile centres; the line runs between their inner edges.
  const leftX = width * 0.24;
  const rightX = width * 0.76;
  const cy = height / 2;
  const from = rightX - TILE / 2; // files travel from Canvas...
  const to = leftX + TILE / 2; // ...into Nudge

  const dots = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    for (let x = DOT_GAP / 2; x < width; x += DOT_GAP) {
      for (let y = DOT_GAP / 2; y < height; y += DOT_GAP) path.addCircle(x, y, 1);
    }
    return path.build();
  }, [width, height]);

  const line = useMemo(() => {
    return Skia.PathBuilder.Make().moveTo(to, cy).lineTo(from, cy).build();
  }, [to, from, cy]);

  const flow = useSharedValue(0);
  useEffect(() => {
    flow.value = 0;
    flow.value = withRepeat(
      withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.quad) }),
      -1,
      false
    );
    return () => cancelAnimation(flow);
  }, [flow]);

  // Two packets, half a cycle apart, gliding from Canvas into Nudge and fading at the ends.
  const packet = (offset: number) => {
    "worklet";
    const t = (flow.value + offset) % 1;
    return { x: from + (to - from) * t, alpha: Math.sin(Math.PI * t) };
  };
  const ax = useDerivedValue(() => packet(0).x);
  const aAlpha = useDerivedValue(() => (connected ? packet(0).alpha : 0));
  const bx = useDerivedValue(() => packet(0.5).x);
  const bAlpha = useDerivedValue(() => (connected ? packet(0.5).alpha : 0));

  return (
    <View
      style={{ height: height }}
      className="bg-surface-secondary"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={
        connected ? "Nudge is connected to Canvas" : "Nudge isn't connected to Canvas yet"
      }
    >
      {width > 0 ? (
        <>
          <Canvas style={{ position: "absolute", width, height: height }}>
            <Path path={dots} color={foreground} opacity={0.12} />
            {connected ? (
              <Path path={line} style="stroke" strokeWidth={2} strokeCap="round">
                <SkiaGradient
                  start={vec(to, cy)}
                  end={vec(from, cy)}
                  colors={[accent, CANVAS_RED]}
                />
              </Path>
            ) : (
              <Path
                path={line}
                style="stroke"
                strokeWidth={1.5}
                strokeCap="round"
                color={accent}
                opacity={0.35}
              >
                <DashPathEffect intervals={[5, 6]} />
              </Path>
            )}
            <Circle cx={ax} cy={cy} r={4} color={accent} opacity={aAlpha}>
              <BlurMask blur={3} style="solid" />
            </Circle>
            <Circle cx={bx} cy={cy} r={4} color={accent} opacity={bAlpha}>
              <BlurMask blur={3} style="solid" />
            </Circle>
          </Canvas>
          {/* Fade the dots into the panel at the top and bottom. */}
          <LinearGradient
            pointerEvents="none"
            colors={[panel, `${panel}00`, `${panel}00`, panel]}
            locations={[0, 0.3, 0.7, 1]}
            style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          />
          <View style={{ position: "absolute", left: leftX - TILE / 2, top: cy - TILE / 2 }}>
            <Tile delay={60} className="bg-mint-soft">
              <NudgeAvatar size={58} />
            </Tile>
          </View>
          <View style={{ position: "absolute", left: width / 2 - NODE / 2, top: cy - NODE / 2 }}>
            <Node connected={connected} />
          </View>
          <View style={{ position: "absolute", left: rightX - TILE / 2, top: cy - TILE / 2 }}>
            <Tile delay={140}>
              <Image
                source={CANVAS_MARK}
                style={{ width: 38, height: 38 }}
                resizeMode="contain"
                accessibilityLabel="Canvas"
              />
            </Tile>
          </View>
        </>
      ) : null}
    </View>
  );
}
