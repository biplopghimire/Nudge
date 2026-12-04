import { Text, View } from "react-native";

import { CanvasLinkVisual } from "@/components/course/canvas-link-visual";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";

/**
 * Canvas on the teacher's profile: the same Nudge-and-Canvas picture as New course, so a
 * connected account reads at a glance. Tapping it opens Canvas setup (or Disconnect).
 */
export function CanvasProfileCard({
  connected,
  name,
  host,
  onPress,
}: {
  connected: boolean;
  name?: string | null;
  host?: string | null;
  onPress: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={connected ? "Manage Canvas" : "Connect Canvas"}
      className="overflow-hidden border border-separator bg-surface"
      style={{ borderRadius: 24, borderCurve: "continuous" }}
    >
      <CanvasLinkVisual connected={connected} height={132} />
      <View className="flex-row items-center gap-3 border-t border-separator px-4 py-3.5">
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
          <View className="flex-row items-center gap-1.5">
            {connected ? <View className="h-2 w-2 rounded-full bg-success" /> : null}
            <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
              {connected ? (name ? `Connected as ${name}` : "Connected") : "Connect Canvas"}
            </Text>
          </View>
          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
            {connected ? (host ?? "Canvas") : "Import your courses in one tap"}
          </Text>
        </View>
        <Icon name="chevronRight" size={13} color="muted" />
      </View>
    </Tappable>
  );
}
