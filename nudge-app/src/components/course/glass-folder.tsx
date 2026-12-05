/**
 * A folder drawn as an object: a plain coloured back, the folder's real files (their first
 * pages) standing in the pocket, and a frosted-glass front that blurs whatever sits behind it.
 *
 * Phones have no hover, so the folder answers to the hand instead:
 * - Tilt the phone: light slides across the glass and the files shift at different depths,
 *   so the folder reads as a real object with things inside it.
 * - Appear: one sweep of light crosses the glass as the folder arrives.
 * - Press: the glass leans toward you on its bottom edge and the files lift a little.
 * - Tap: the files fly up out of the pocket and fan, then the folder opens. Coming back,
 *   they settle back in.
 * With Reduce Motion on, the tilt and sweep stay still.
 *
 * Geometry is drawn at 340 × 272 and scaled to `width`; text stays at its own size.
 */
import type { Material } from "@api";
import {
  Canvas,
  Fill,
  Group,
  LinearGradient as SkiaGradient,
  Path,
  Skia,
  vec,
} from "@shopify/react-native-skia";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  SensorType,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { TONE } from "@/components/course/canvas-items";
import { API_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";
import { levelChip, nudgeHelps } from "@/lib/help-levels";
import { coverMaterials, fileCount, type Folder } from "@/lib/material-folders";
import { enterPop, enterUp, springs } from "@/lib/motion";

const W = 340;
const H = 272;
const HEADROOM = 40; // room above the back panel for the files to rise into
const FRONT_TOP = 104;
const SHEET = { x: 46, y: 112, w: 248, h: 168 };
const OPEN_DELAY_MS = 210; // let the files fly before the folder screen slides in

const BACK_PATH =
  "M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z";

/** A stable small tilt and nudge per file, so the stack looks placed by hand. */
function jitter(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const a = ((h >>> 0) % 1000) / 1000 - 0.5;
  const b = (((h >>> 10) >>> 0) % 1000) / 1000 - 0.5;
  return { x: a * 10, r: b * 3.4 };
}

/**
 * How the phone has been tilted lately, -1 … 1 on each axis. It follows changes, not the
 * absolute angle (a slowly drifting rest position is subtracted), so holding the phone at
 * any angle reads as still and only moving it moves the folder.
 */
function useTilt(enabled: boolean) {
  const sensor = useAnimatedSensor(SensorType.ROTATION, { interval: "auto" });
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const restRoll = useSharedValue<number | null>(null);
  const restPitch = useSharedValue<number | null>(null);
  useAnimatedReaction(
    () => sensor.sensor.value,
    (now) => {
      if (!enabled) return;
      if (restRoll.value === null || restPitch.value === null) {
        restRoll.value = now.roll;
        restPitch.value = now.pitch;
        return;
      }
      restRoll.value += (now.roll - restRoll.value) * 0.02;
      restPitch.value += (now.pitch - restPitch.value) * 0.02;
      const tx = Math.max(-1, Math.min(1, (now.roll - restRoll.value) / 0.35));
      const ty = Math.max(-1, Math.min(1, (now.pitch - restPitch.value) / 0.35));
      x.value += (tx - x.value) * 0.18;
      y.value += (ty - y.value) * 0.18;
    }
  );
  return { x, y };
}

type Motion = {
  press: SharedValue<number>; // finger down
  launch: SharedValue<number>; // tapped: files flying out
  tiltX: SharedValue<number>;
  tiltY: SharedValue<number>;
};

// ---- a file in the pocket ----

function Sheet({
  material,
  depth,
  slot,
  k,
  motion,
}: {
  material: Material;
  depth: number; // 0 nearest the glass
  slot: number; // -1 … 1 across the fan
  k: number;
  motion: Motion;
}) {
  const { x: jx, r: jr } = useMemo(() => jitter(material.id), [material.id]);
  const style = useAnimatedStyle(() => {
    const p = motion.press.value;
    const l = motion.launch.value;
    const lift = -50 - 30 * p - 55 * l - depth * 8 * l;
    const stack = 19 + 7 * p;
    const spread = 4 + 12 * p + 14 * l;
    const fan = 0.6 + 3.5 * p + 3 * l;
    // deeper files drift further with the tilt: parallax
    const parallax = 1 + depth * 0.6;
    return {
      transform: [
        { translateX: (jx + slot * spread - motion.tiltX.value * 7 * parallax) * k },
        { translateY: (lift - depth * stack - motion.tiltY.value * 5 * parallax) * k },
        { rotate: `${jr * (1 - Math.min(1, p + l) * 0.5) + slot * fan}deg` },
        { scale: 1 + 0.015 * l },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: SHEET.x * k,
          top: SHEET.y * k,
          width: SHEET.w * k,
          height: SHEET.h * k,
          borderRadius: 14 * k,
          backgroundColor: "#fff",
          overflow: "hidden",
          shadowColor: "#0a0c14",
          shadowOpacity: 0.22,
          shadowRadius: 10 * k,
          shadowOffset: { width: 0, height: 6 * k },
          transformOrigin: "bottom",
        },
        style,
      ]}
    >
      {material.thumbnailPath ? (
        <Image
          source={{
            uri: `${API_URL}${material.thumbnailPath}`,
            cacheKey: `material-${material.id}`,
          }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          contentPosition="top"
          transition={200}
          cachePolicy="memory-disk"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={{ padding: 16 * k, gap: 9 * k }}>
          {[62, 88, 92, 70, 84, 44].map((w, i) => (
            <View
              key={i}
              style={{
                width: `${w}%`,
                height: (i === 0 ? 10 : 5) * k,
                borderRadius: 3 * k,
                backgroundColor: i === 0 ? "rgba(24,24,27,.16)" : "rgba(24,24,27,.08)",
                marginBottom: i === 0 ? 5 * k : 0,
              }}
            />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

// ---- the folder ----

export function GlassFolder({
  folder,
  materials,
  fresh = 0,
  width,
  index = 0,
  onOpen,
}: {
  folder: Folder;
  materials: Material[];
  /** Files that just came in: shown as "3 new" until the teacher has seen them. */
  fresh?: number;
  width: number;
  index?: number;
  onOpen: () => void;
}) {
  const k = width / W;
  // three to a row on a phone: smaller labels so they still fit
  const compact = width < 140;
  const reduceMotion = useReducedMotion();
  const dark = folder.tone === "dark";
  const covers = coverMaterials(materials);
  const back = useMemo(() => Skia.Path.MakeFromSVGString(BACK_PATH)!, []);
  const tone = TONE[folder.level];

  const press = useSharedValue(0);
  const launch = useSharedValue(0);
  const sweep = useSharedValue(-1.3);
  const tilt = useTilt(!reduceMotion);
  const motion: Motion = { press, launch, tiltX: tilt.x, tiltY: tilt.y };
  const opening = useRef<ReturnType<typeof setTimeout> | null>(null);

  // one sweep of light as the folder arrives
  useEffect(() => {
    if (reduceMotion) return;
    sweep.set(
      withDelay(
        300 + index * 110,
        withTiming(0.35, { duration: 1100, easing: Easing.out(Easing.cubic) })
      )
    );
  }, [reduceMotion, index, sweep]);

  // back from the folder: the files settle back into the pocket
  useFocusEffect(
    useCallback(() => {
      launch.set(withSpring(0, springs.smooth));
      return () => {
        if (opening.current) clearTimeout(opening.current);
      };
    }, [launch])
  );

  const body = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { rotateY: `${tilt.x.value * 5}deg` },
      { rotateX: `${-tilt.y.value * 4}deg` },
      { scale: interpolate(press.value, [0, 1], [1, 0.985]) },
    ],
  }));
  const front = useAnimatedStyle(() => ({
    transform: [
      { perspective: 700 },
      { translateY: launch.value * 4 * k },
      { rotateX: `${-16 * press.value - 8 * launch.value}deg` },
    ],
  }));
  const shine = useAnimatedStyle(() => ({
    transform: [{ translateX: (sweep.value + tilt.x.value * 0.45) * width }, { rotate: "18deg" }],
    opacity: dark ? 0.5 : 0.9,
  }));

  return (
    <Animated.View entering={enterUp(index * 70)}>
      <Pressable
        onPressIn={() => press.set(withSpring(1, springs.snappy))}
        onPressOut={() => press.set(withSpring(0, springs.bouncy))}
        onPress={() => {
          haptics.press();
          launch.set(withSpring(1, { damping: 22, stiffness: 260, mass: 0.7 }));
          opening.current = setTimeout(onOpen, reduceMotion ? 0 : OPEN_DELAY_MS);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${folder.title}, ${fileCount(materials.length)}${fresh ? `, ${fresh} new` : ""}. ${nudgeHelps(folder.level)}`}
        accessibilityHint="Opens the folder"
      >
        <Animated.View style={[{ width, height: (H + HEADROOM) * k }, body]}>
          <View style={{ position: "absolute", left: 0, top: HEADROOM * k, width, height: H * k }}>
            {/* shadow */}
            <View
              style={{
                position: "absolute",
                left: 18 * k,
                right: 18 * k,
                bottom: 0,
                height: 60 * k,
                borderRadius: 40 * k,
                backgroundColor: "transparent",
                shadowColor: "#10121a",
                shadowOpacity: dark ? 0.45 : 0.25,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 10 },
              }}
            />

            {/* the back: a plain folder in its own colour */}
            <Canvas style={{ position: "absolute", left: 0, top: 0, width, height: H * k }}>
              <Group transform={[{ scale: k }]} clip={back}>
                <Fill>
                  <SkiaGradient start={vec(0, 0)} end={vec(0, H)} colors={folder.tint} />
                </Fill>
                <Fill>
                  <SkiaGradient
                    start={vec(0, 0)}
                    end={vec(0, H * 0.35)}
                    colors={[
                      dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.45)",
                      "rgba(255,255,255,0)",
                    ]}
                  />
                </Fill>
                <Path
                  path={back}
                  style="stroke"
                  strokeWidth={1.4}
                  color={dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.65)"}
                />
              </Group>
            </Canvas>

            {/* the files */}
            {covers.map((material, i) => (
              <Sheet
                key={material.id}
                material={material}
                depth={covers.length - 1 - i}
                slot={covers.length <= 1 ? 0 : (i / (covers.length - 1)) * 2 - 1}
                k={k}
                motion={motion}
              />
            ))}

            {/* the frosted front, hinged on its bottom edge */}
            <Animated.View
              style={[
                {
                  position: "absolute",
                  left: 0,
                  top: FRONT_TOP * k,
                  width,
                  height: (H - FRONT_TOP) * k,
                  borderRadius: 22 * k,
                  overflow: "hidden",
                  borderWidth: 1,
                  borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.8)",
                  transformOrigin: "bottom",
                },
                front,
              ]}
            >
              <BlurView
                intensity={dark ? 40 : 30}
                tint={dark ? "dark" : "light"}
                style={{ position: "absolute", inset: 0 }}
              />
              <LinearGradient
                colors={
                  dark
                    ? ["rgba(18,18,20,0.15)", "rgba(14,14,16,0.6)", "rgba(8,8,10,0.92)"]
                    : ["rgba(255,255,255,0.12)", "rgba(255,255,255,0.5)", "rgba(252,252,252,0.94)"]
                }
                locations={[0, 0.42, 1]}
                style={{ position: "absolute", inset: 0 }}
              />
              {/* light on the glass: follows the tilt */}
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    top: -40 * k,
                    bottom: -40 * k,
                    left: -width * 0.25,
                    width: width * 0.5,
                  },
                  shine,
                ]}
              >
                <LinearGradient
                  colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.55)", "rgba(255,255,255,0)"]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={{ flex: 1 }}
                />
              </Animated.View>
              <View
                style={{
                  position: "absolute",
                  left: compact ? 10 : 14,
                  right: compact ? 8 : 12,
                  bottom: compact ? 9 : 12,
                  gap: compact ? 3 : 5,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: compact ? 14 : 16,
                    fontWeight: "600",
                    letterSpacing: -0.2,
                    color: dark ? "#f5f5f7" : "#141416",
                  }}
                >
                  {folder.title}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 4 : 6 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: compact ? 11 : 12,
                      fontVariant: ["tabular-nums"],
                      color: dark ? "rgba(245,245,247,.62)" : "rgba(20,20,22,.55)",
                    }}
                  >
                    {/* three to a row there's only room for the number; the label says "files" */}
                    {compact ? materials.length : fileCount(materials.length)}
                  </Text>
                  <View
                    className={`shrink rounded-full px-1.5 py-px ${dark ? "bg-white/15" : tone.bg}`}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      className={`text-[10px] font-semibold ${dark ? "text-white" : tone.text}`}
                    >
                      {levelChip(folder.level)}
                    </Text>
                  </View>
                </View>
              </View>
            </Animated.View>
          </View>
          {fresh > 0 ? (
            // on the folder's tab, top right, where it never meets the title
            <Animated.View
              entering={enterPop(0, springs.bouncy)}
              pointerEvents="none"
              className="absolute rounded-full bg-accent px-2 py-0.5"
              style={{ top: HEADROOM * k - 7, right: -3 }}
            >
              <Text
                className={`${compact ? "text-[10px]" : "text-[11px]"} font-bold text-accent-foreground`}
              >{`${fresh} new`}</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
