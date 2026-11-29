import type { HelpLevel, Material } from "@api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Skeleton, Spinner, useToast } from "heroui-native";
import { useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { AttachSheet, type AttachChoice } from "@/components/chat/attach-sheet";
import { CanvasSheet } from "@/components/course/canvas-sheet";
import { HelpLevelSheet } from "@/components/course/help-level-sheet";
import { MaterialRow } from "@/components/course/material-row";
import { Icon } from "@/components/ui/icon";
import { BackButton, Screen, SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { materialSources, pickMaterials } from "@/lib/materials";
import { enterRow } from "@/lib/motion";
import { keys, useCourseCanvas, useTeacherCourse } from "@/lib/queries";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { startChat } from "@/lib/start-chat";

export default function TeacherCourse() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading, refetch } = useTeacherCourse(id);
  const pullToRefresh = usePullToRefresh(refetch);
  const client = useQueryClient();
  const { toast } = useToast();
  const [uploading, setUploading] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [levelFor, setLevelFor] = useState<Material | null>(null);
  const setLevel = useMutation({
    mutationFn: ({ materialId, level }: { materialId: string; level: HelpLevel }) =>
      api.updateMaterial(materialId, level),
    onSuccess: () => {
      haptics.success();
      client.invalidateQueries({ queryKey: keys.teacherCourse(id) });
    },
    onError: (error) => {
      haptics.error();
      toast.show({ variant: "danger", label: "Couldn't change that", description: error instanceof ApiError ? error.message : undefined });
    },
  });
  const canvasLink = useCourseCanvas(id).data?.link;

  /** Linked courses go straight to the review screen; others pick a Canvas course first. */
  function openCanvas() {
    if (canvasLink) {
      router.push({ pathname: "/canvas/review", params: { canvasId: canvasLink.canvasCourseId, courseId: id } });
    } else {
      setTimeout(() => setCanvasOpen(true), 300); // after the Add files sheet closes
    }
  }

  const retry = useMutation({
    mutationFn: (materialId: string) => api.retryMaterial(materialId),
    onSuccess: () => {
      haptics.success();
      client.invalidateQueries({ queryKey: keys.teacherCourse(id) });
    },
    onError: (error) => {
      haptics.error();
      toast.show({ variant: "danger", label: "Couldn't retry", description: error instanceof ApiError ? error.message : undefined });
    },
  });

  async function upload(source: AttachChoice) {
    if (source === "canvas") {
      openCanvas();
      return;
    }
    const files = await pickMaterials(source);
    if (!files.length) return;
    setUploading(files.length);
    try {
      for (const file of files) {
        await api.uploadMaterial(id, { uri: file.uri, name: file.name, type: file.type }, file.kind, file.restricted);
        setUploading((n) => n - 1);
        client.invalidateQueries({ queryKey: keys.teacherCourse(id) });
      }
      haptics.success();
    } catch (error) {
      haptics.error();
      toast.show({ variant: "danger", label: "Upload failed", description: error instanceof ApiError ? error.message : undefined });
    } finally {
      setUploading(0);
      client.invalidateQueries({ queryKey: keys.teacherCourses });
    }
  }

  const course = data?.course;
  return (
    <Screen refreshControl={<RefreshControl {...pullToRefresh} />}>
      <BackButton />
      {course ? (
        <Animated.View entering={FadeIn} className="mb-2 mt-5">
          <Text className="text-[13px] font-medium text-muted">{course.semester}</Text>
          <Text className="text-[30px] font-bold tracking-tight text-foreground">
            {course.code} · {course.section}
          </Text>
          <Text className="mt-1 text-[14px] text-muted">
            {course.studentCount} students · {course.materialCount} materials
          </Text>
        </Animated.View>
      ) : (
        <Skeleton className="mt-5 h-20 rounded-2xl" />
      )}

      {course?.joinCode ? (
        <Animated.View entering={enterRow(0)}>
          <Tappable
            onPress={() => router.push({ pathname: "/course/[id]/share", params: { id, code: course.joinCode!, name: `${course.code} · ${course.section}` } })}
            className="mt-5 flex-row items-center justify-between rounded-3xl bg-mint-soft px-5 py-4"
            accessibilityRole="button"
            accessibilityLabel={`Join code ${course.joinCode}. Share it`}
          >
            <View>
              <Text className="text-[13px] font-medium text-mint-foreground">Join code</Text>
              <Text className="mt-0.5 text-[26px] font-bold tracking-[4px] text-mint-foreground">{course.joinCode}</Text>
            </View>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-background/60">
              <Icon name="share" size={16} color="mint-foreground" />
            </View>
          </Tappable>
        </Animated.View>
      ) : null}

      <View className="mt-3 flex-row gap-3">
        <QuickAction icon="sliders" label="Options" onPress={() => router.push({ pathname: "/course/[id]/options", params: { id } })} />
        <QuickAction
          icon="sparkles"
          label="Ask Nudge"
          onPress={() => course && startChat({ courseId: course.id, courseCode: course.code, title: "Teacher chat" })}
        />
      </View>

      <View className="flex-row items-end justify-between">
        <SectionLabel>Materials</SectionLabel>
        <Tappable onPress={() => setSheetOpen(true)} disabled={uploading > 0} className="mb-2 flex-row items-center gap-1.5" accessibilityRole="button">
          {uploading > 0 ? <Spinner size="sm" /> : <Icon name="plus" size={13} color="accent" />}
          <Text className="text-[15px] font-semibold text-accent">{uploading > 0 ? `Uploading ${uploading}…` : "Add files"}</Text>
        </Tappable>
      </View>

      {isLoading ? (
        <Skeleton className="h-14 rounded-xl" />
      ) : data && data.materials.length > 0 ? (
        data.materials.map((material, index) => (
          <MaterialRow
            key={material.id}
            material={material}
            index={index + 1}
            retrying={retry.isPending && retry.variables === material.id}
            onRetry={() => retry.mutate(material.id)}
            onChangeLevel={() => setLevelFor(material)}
          />
        ))
      ) : (
        <Text className="py-6 text-center text-[15px] text-muted">Add slides, notes or homework so Nudge can answer from them.</Text>
      )}
      <AttachSheet
        isOpen={sheetOpen}
        onOpenChange={setSheetOpen}
        onChoose={upload}
        options={materialSources(canvasLink ? "Linked" : undefined)}
      />
      <HelpLevelSheet
        material={levelFor}
        onClose={() => setLevelFor(null)}
        onPick={(level) => levelFor && setLevel.mutate({ materialId: levelFor.id, level })}
      />
      <CanvasSheet
        isOpen={canvasOpen}
        onOpenChange={setCanvasOpen}
        onPick={(course) => router.push({ pathname: "/canvas/review", params: { canvasId: course.id, courseId: id } })}
      />
    </Screen>
  );
}

function QuickAction({ icon, label, onPress }: { icon: "sliders" | "sparkles"; label: string; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} className="flex-1 flex-row items-center gap-3 rounded-2xl bg-surface-secondary px-4 py-3.5" accessibilityRole="button">
      <Icon name={icon} size={16} color="accent" />
      <Text className="text-[15px] font-semibold text-foreground">{label}</Text>
    </Tappable>
  );
}
