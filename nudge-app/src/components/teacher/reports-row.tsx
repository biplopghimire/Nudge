import { router } from "expo-router";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/list";
import { Tappable } from "@/components/ui/tappable";
import { enterRow } from "@/lib/motion";
/**
 * Reported answers for the course on Home. The badge stays until each one is opened, so none go unseen.
 * `courseIds` and `course` pass through to the Reports screen so it shows only this course's.
 */
export function ReportsRow({
  reportCount,
  unread,
  courseIds,
  course,
}: {
  reportCount: number;
  unread: number;
  courseIds: string[];
  course: string;
}) {
  if (reportCount === 0) return null;
  const label = unread > 0 ? `${unread} new` : `${reportCount}`;
  return (
    <Animated.View entering={enterRow(0)} className="mb-4">
      <Tappable
        onPress={() =>
          router.push({ pathname: "/reports", params: { courseIds: courseIds.join(","), course } })
        }
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={unread > 0 ? `Reports, ${unread} unread` : "Reports"}
        className="flex-row items-center gap-3 rounded-3xl bg-surface-secondary px-4 py-4"
        style={{ borderCurve: "continuous" }}
      >
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-background">
          <Icon name="flagFilled" size={16} color="accent" />
        </View>
        <View className="flex-1">
          <Text className="text-[17px] font-semibold text-foreground">Reports</Text>
          <Text className="mt-0.5 text-[13px] text-muted">Answers students said were wrong</Text>
        </View>
        <Badge tone={unread > 0 ? "blush" : "muted"}>{label}</Badge>
        <Icon name="chevronRight" size={13} color="muted" />
      </Tappable>
    </Animated.View>
  );
}
