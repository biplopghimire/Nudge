import type { CanvasLinkResponse } from "@api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Skeleton, Spinner, useToast } from "heroui-native";
import { useState } from "react";
import { Alert, Text, View } from "react-native";

import { CanvasTile } from "@/components/brand/canvas-logo";
import { CanvasSheet } from "@/components/course/canvas-sheet";
import { Icon } from "@/components/ui/icon";
import { Row } from "@/components/ui/list";
import { SwitchRow } from "@/components/ui/profile";
import { SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { importedSummary } from "@/lib/canvas-import";
import { relativeTime } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { keys, useCourseCanvas } from "@/lib/queries";

/** A course's Canvas link: import, auto sync, sync now and unlink (Teacher · Course options). */
export function CanvasSection({ courseId, index = 0 }: { courseId: string; index?: number }) {
  const client = useQueryClient();
  const { toast } = useToast();
  const { data, isPending } = useCourseCanvas(courseId);
  const [sheetOpen, setSheetOpen] = useState(false);
  const link = data?.link;
  const key = keys.courseCanvas(courseId);

  const autoSync = useMutation({
    mutationFn: (value: boolean) => api.updateCourseCanvas(courseId, value),
    onMutate: async (value) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<CanvasLinkResponse>(key);
      if (previous?.link) client.setQueryData(key, { link: { ...previous.link, autoSync: value } });
      return { previous };
    },
    onError: (_e, _v, context) => context?.previous && client.setQueryData(key, context.previous),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  const sync = useMutation({
    mutationFn: () => api.syncCourseCanvas(courseId),
    onSuccess: ({ result, link: updated }) => {
      client.setQueryData(key, { link: updated });
      client.invalidateQueries({ queryKey: keys.teacherCourse(courseId) });
      haptics.success();
      const brought = result.materialsImported + result.assignmentsImported;
      const updatedCount = result.materialsUpdated + result.assignmentsUpdated;
      toast.show({
        variant: "success",
        label:
          brought > 0
            ? `Brought in ${importedSummary(result.materialsImported, result.assignmentsImported)}`
            : "Already up to date",
        description: updatedCount > 0 ? `${updatedCount} updated from Canvas.` : undefined,
      });
    },
    onError: (error) => {
      haptics.error();
      client.invalidateQueries({ queryKey: key });
      toast.show({
        variant: "danger",
        label: "Couldn't sync with Canvas",
        description: error instanceof ApiError ? error.message : undefined,
      });
    },
  });

  function unlink() {
    Alert.alert(
      "Unlink from Canvas?",
      "Everything already imported stays. Nudge stops syncing this course.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unlink",
          style: "destructive",
          onPress: async () => {
            await api.unlinkCourseCanvas(courseId);
            client.setQueryData(key, { link: null });
            haptics.success();
          },
        },
      ]
    );
  }

  const review = (canvasId: string) =>
    router.push({ pathname: "/canvas/review", params: { canvasId, courseId } });

  return (
    <>
      <SectionLabel>Canvas</SectionLabel>
      {isPending ? (
        <Skeleton className="h-16 rounded-xl" />
      ) : !link ? (
        <Tappable
          onPress={() => setSheetOpen(true)}
          className="flex-row items-center gap-3 border-b border-separator py-4"
          accessibilityRole="button"
          accessibilityLabel="Import from Canvas"
          scale={0.98}
        >
          <CanvasTile size={36} radius={11} />
          <View className="flex-1">
            <Text className="text-[17px] font-semibold text-foreground">Import from Canvas</Text>
            <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
              Syllabus, files and deadlines, kept in sync
            </Text>
          </View>
          <Icon name="chevronRight" size={13} color="muted" />
        </Tappable>
      ) : (
        <>
          <View className="flex-row items-center gap-3 border-b border-separator py-4">
            <CanvasTile size={36} radius={11} />
            <View className="flex-1">
              <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
                {link.canvasCourseName}
              </Text>
              <Text className="mt-0.5 text-[13px] text-muted">
                {link.syncedAt ? `Synced ${relativeTime(link.syncedAt)}` : "Not synced yet"}
              </Text>
            </View>
            <Tappable
              onPress={() => sync.mutate()}
              disabled={sync.isPending}
              className="flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-3.5 py-2"
              accessibilityRole="button"
              accessibilityLabel="Sync now"
            >
              {sync.isPending ? (
                <Spinner size="sm" />
              ) : (
                <Icon name="sync" size={13} color="accent" />
              )}
              <Text className="text-[14px] font-semibold text-accent">Sync now</Text>
            </Tappable>
          </View>
          {link.lastError ? (
            <View className="mt-3 flex-row items-center gap-2.5 rounded-2xl bg-surface-secondary px-4 py-3">
              <Icon name="warning" size={14} color="warning" />
              <Text className="flex-1 text-[13px] leading-[18px] text-muted">{link.lastError}</Text>
              {/token|Connect Canvas/i.test(link.lastError) ? (
                <Tappable
                  onPress={() => router.push("/canvas/connect")}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text className="text-[14px] font-semibold text-accent">Fix</Text>
                </Tappable>
              ) : null}
            </View>
          ) : null}
          <SwitchRow
            index={index + 1}
            title="Auto sync"
            description="Bring in new files and deadlines from Canvas, and update changed due dates"
            value={link.autoSync}
            onChange={(value) => autoSync.mutate(value)}
          />
          <Row
            index={index + 2}
            icon="plus"
            title="Choose more from Canvas"
            subtitle="Add files and deadlines you left out"
            onPress={() => review(link.canvasCourseId)}
          />
          <Tappable onPress={unlink} className="py-4" accessibilityRole="button">
            <Text className="text-[15px] font-semibold text-danger">Unlink from Canvas</Text>
          </Tappable>
        </>
      )}
      <CanvasSheet
        isOpen={sheetOpen}
        onOpenChange={setSheetOpen}
        onPick={(course) => review(course.id)}
      />
    </>
  );
}
