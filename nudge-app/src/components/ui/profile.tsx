/** Pieces shared by the student and teacher profile screens. */
import { Switch } from "heroui-native";
import { type ReactNode } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { type Appearance, setAppearance, useAppearance } from "@/lib/appearance";
import { initials } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { enterRow } from "@/lib/motion";

import { Icon } from "./icon";
import { Segmented } from "./segmented";
import { Tappable } from "./tappable";

export function ProfileHeader({ name, detail }: { name: string; detail: string }) {
  return (
    <Animated.View entering={enterRow(0)} className="mb-6 flex-row items-center gap-4">
      <View className="h-16 w-16 items-center justify-center rounded-full bg-mint-soft">
        <Text className="text-[26px] font-bold text-mint-foreground">{initials(name)}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-[24px] font-bold tracking-tight text-foreground">{name}</Text>
        <Text className="text-[14px] text-muted">{detail}</Text>
      </View>
    </Animated.View>
  );
}

/** A tint for a stat tile. Each one reads in light and dark mode (see global.css). */
export type StatTone = "mint" | "sky" | "blush";

/** Class names per tone, spelled out whole so Tailwind finds them. No tone keeps the neutral grey tile. */
const STAT_TONES: Record<StatTone | "neutral", { tile: string; value: string; label: string }> = {
  neutral: { tile: "bg-surface-secondary", value: "text-foreground", label: "text-muted" },
  mint: { tile: "bg-mint-soft", value: "text-mint-foreground", label: "text-mint-foreground" },
  sky: { tile: "bg-sky", value: "text-sky-foreground", label: "text-sky-foreground" },
  blush: { tile: "bg-blush", value: "text-blush-foreground", label: "text-blush-foreground" },
};

export type Stat = {
  value: number;
  /** Plural, shown for every count but 1: "Students". */
  label: string;
  /** Shown when the count is exactly 1: "Student". */
  singular?: string;
  tone?: StatTone;
};

export function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <Animated.View entering={enterRow(1)} className="flex-row gap-3">
      {stats.map((stat) => {
        const tone = STAT_TONES[stat.tone ?? "neutral"];
        return (
          <View
            key={stat.label}
            testID={`stat-${stat.tone ?? "neutral"}`}
            className={`flex-1 rounded-2xl p-4 ${tone.tile}`}
            style={{ borderCurve: "continuous" }}
          >
            <Text className={`text-[24px] font-bold ${tone.value}`}>{stat.value}</Text>
            <Text className={`mt-1 text-[12px] leading-4 ${tone.label}`}>
              {stat.value === 1 && stat.singular ? stat.singular : stat.label}
            </Text>
          </View>
        );
      })}
    </Animated.View>
  );
}

export function SwitchRow({
  title,
  description,
  value,
  onChange,
  index = 0,
}: {
  title: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
  index?: number;
}) {
  return (
    <Animated.View entering={enterRow(index)} className="flex-row items-center gap-4 border-b border-separator py-4">
      <View className="flex-1">
        <Text className="text-[16px] font-semibold text-foreground">{title}</Text>
        <Text className="mt-0.5 text-[13px] leading-4 text-muted">{description}</Text>
      </View>
      <Switch
        isSelected={value}
        onSelectedChange={(next: boolean) => {
          haptics.tap();
          onChange(next);
        }}
        accessibilityLabel={title}
      />
    </Animated.View>
  );
}

export function SignOutRow({ onPress, children }: { onPress: () => void; children?: ReactNode }) {
  return (
    <Tappable onPress={onPress} className="mt-8 flex-row items-center gap-2 py-3" accessibilityRole="button" haptic="press">
      <Icon name="signOut" size={16} color="danger" />
      <Text className="text-[16px] font-semibold text-danger">{children ?? "Sign out"}</Text>
    </Tappable>
  );
}

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Light or dark for the whole app, or follow the phone. Switches at once and is remembered. */
export function AppearanceRow({ index = 0 }: { index?: number }) {
  const appearance = useAppearance();
  return (
    <Animated.View entering={enterRow(index)} className="py-2">
      <Segmented
        options={APPEARANCES}
        value={appearance}
        onChange={(next) => {
          haptics.tap();
          setAppearance(next);
        }}
      />
    </Animated.View>
  );
}
