import { Button, Spinner } from "heroui-native";
import { Text, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";

import { CanvasTile } from "@/components/brand/canvas-logo";
import { CanvasLinkVisual } from "@/components/course/canvas-link-visual";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import type { PendingCanvasImport } from "@/lib/canvas-import";
import { enterUp } from "@/lib/motion";

/**
 * The top of New course: starting from Canvas is the fastest way to set up a course, so it
 * leads. Once a Canvas course is picked, it shows what will come in, with Edit and remove. When
 * the teacher sets it up by hand it shrinks to one row, so Canvas is still a tap away.
 */
export function CanvasStartCard({
  connected,
  canvasUser,
  picked,
  busy,
  importing,
  onStart,
  onEdit,
  onRemove,
  compact = false,
}: {
  /** Whether the teacher has connected Canvas; undefined while that's loading. */
  connected: boolean | undefined;
  /** The Canvas name the teacher connected as, when Canvas tells us. */
  canvasUser?: string | null;
  picked: PendingCanvasImport | null;
  /** The course is being created: nothing can change. */
  busy: boolean;
  importing: boolean;
  onStart: () => void;
  onEdit: () => void;
  onRemove: () => void;
  /** The teacher chose to set it up by hand: shrink to a slim row so the form leads. */
  compact?: boolean;
}) {
  if (picked) {
    return (
      <Animated.View
        entering={enterUp()}
        exiting={FadeOut.duration(150)}
        className="flex-row items-center gap-3 rounded-3xl border border-separator bg-surface px-4 py-3.5"
      >
        <CanvasTile size={48} radius={15} />
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
          <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
            {picked.course.name}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={2}>
            {picked.summary}
            {picked.request.autoSync ? " · Auto sync on" : ""}
          </Text>
        </View>
        {importing ? (
          <Spinner size="sm" />
        ) : busy ? null : (
          <View className="flex-row items-center gap-3" style={{ flexShrink: 0 }}>
            <Tappable
              onPress={onEdit}
              hitSlop={10}
              accessibilityRole="button"
              className="rounded-full bg-surface-secondary px-3 py-1.5"
            >
              <Text className="text-[13px] font-semibold text-accent">Edit</Text>
            </Tappable>
            <Tappable onPress={onRemove} hitSlop={10} accessibilityLabel="Don't import from Canvas">
              <Icon name="close" size={13} color="muted" />
            </Tappable>
          </View>
        )}
      </Animated.View>
    );
  }

  if (compact) {
    return (
      <Animated.View entering={enterUp()}>
        <Tappable
          onPress={onStart}
          disabled={busy || connected === undefined}
          accessibilityRole="button"
          className="flex-row items-center gap-3 rounded-3xl border border-separator bg-surface px-4 py-3"
        >
          <CanvasTile size={40} radius={13} />
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
            <Text className="text-[15px] font-semibold text-foreground">
              Start from Canvas instead
            </Text>
            <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
              {connected
                ? canvasUser
                  ? `Connected as ${canvasUser}`
                  : "Connected"
                : "Bring in your files and deadlines"}
            </Text>
          </View>
          <Icon name="chevronRight" size={13} color="muted" />
        </Tappable>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={enterUp()}
      className="overflow-hidden border border-separator bg-surface"
      style={{ borderRadius: 28, borderCurve: "continuous" }}
    >
      <CanvasLinkVisual connected={connected === true} />
      <View className="gap-4 px-5 pb-5 pt-4">
        <View>
          <Text className="text-[21px] font-bold tracking-tight text-foreground">
            Start from Canvas
          </Text>
          {connected ? (
            <View className="mt-1 flex-row items-center gap-1.5">
              <View className="h-2 w-2 rounded-full bg-success" />
              <Text className="text-[15px] text-muted" numberOfLines={1}>
                {canvasUser ? `Connected as ${canvasUser}` : "Connected"}
              </Text>
            </View>
          ) : (
            <Text className="mt-1 text-[15px] text-muted">
              Bring in your syllabus, files and deadlines.
            </Text>
          )}
        </View>
        <Button
          size="lg"
          className="rounded-full"
          onPress={onStart}
          isDisabled={busy || connected === undefined}
        >
          <Button.Label>{connected ? "Choose a course" : "Connect Canvas"}</Button.Label>
        </Button>
      </View>
    </Animated.View>
  );
}
