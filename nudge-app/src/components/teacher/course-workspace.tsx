import type { Material } from "@api";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Skeleton, Spinner, useToast } from "heroui-native";
import { type ReactNode, type RefObject, useEffect, useMemo, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { AttachSheet, type AttachChoice } from "@/components/chat/attach-sheet";
import { CanvasSheet } from "@/components/course/canvas-sheet";
import { GlassFolder } from "@/components/course/glass-folder";
import { JustAdded, type LocalUpload } from "@/components/course/just-added";
import { MaterialSheet } from "@/components/course/material-sheet";
import { Icon } from "@/components/ui/icon";
import { SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import {
  type FolderId,
  groupMaterials,
  newPerFolder,
  recentMaterials,
} from "@/lib/material-folders";
import { materialSources, pickMaterials } from "@/lib/materials";
import { enterRow } from "@/lib/motion";
import { keys, useCourseCanvas, useTeacherCourse } from "@/lib/queries";
import { useMaterialActions } from "@/lib/use-material-actions";

const FOLDER_GAP = 10;

/**
 * One course section's workspace: `children`, and then the
 * materials (folders, uploads, Canvas). Teacher Home renders it inside its own Screen, which
 * owns pull-to-refresh, and keeps the join code, Options and Ask Nudge itself. Give it
 * `key={id}` so switching courses starts fresh.
 */
export function CourseWorkspace({
  id,
  children,
  addFilesRef,
}: {
  id: string;
  children?: ReactNode;
  /** Filled with a function that opens Add files, so the page around it can offer it too. */
  addFilesRef?: RefObject<(() => void) | null>;
}) {
  const { data, isLoading } = useTeacherCourse(id);
  const client = useQueryClient();
  const { toast } = useToast();
  const [uploading, setUploading] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // files added while on this page stay in "Just added" until the teacher taps Done
  const [recentIds, setRecentIds] = useState<ReadonlySet<string>>(
    () => new Set((data?.materials ?? []).filter((m) => m.status !== "ready").map((m) => m.id))
  );
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const { setLevel, retry, describe, rewrite } = useMaterialActions(id);
  const { width } = useWindowDimensions();
  // three to a row, so the materials read at a glance without crowding the page
  const folderWidth = Math.floor((width - 40 - FOLDER_GAP * 2) / 3);
  const canvasLink = useCourseCanvas(id).data?.link;
  const materials = useMemo(() => data?.materials ?? [], [data]);

  // anything being read (an upload, a Canvas import or sync) joins "Just added" and stays after it's done
  // and so does any file that shows up after the page first loaded (another device, a Canvas sync)
  const [seenData, setSeenData] = useState(data);
  if (data !== seenData) {
    setSeenData(data);
    const before = new Set((seenData?.materials ?? []).map((m) => m.id));
    const arrived = materials
      .filter(
        (m) => !recentIds.has(m.id) && (m.status !== "ready" || (seenData && !before.has(m.id)))
      )
      .map((m) => m.id);
    if (arrived.length) setRecentIds(new Set([...recentIds, ...arrived]));
  }

  const recent = useMemo(() => recentMaterials(materials, recentIds), [materials, recentIds]);
  const fresh = useMemo(() => newPerFolder(materials, recentIds), [materials, recentIds]);
  const opened: Material | null = openId ? (materials.find((m) => m.id === openId) ?? null) : null;
  const openFolder = (folder: FolderId) =>
    router.push({ pathname: "/course/[id]/folder", params: { id, folder } });
  const clearRecent = () => {
    haptics.tap();
    setRecentIds(new Set(materials.filter((m) => m.status !== "ready").map((m) => m.id)));
  };

  /** Linked courses go straight to the review screen; others pick a Canvas course first. */
  function openCanvas() {
    if (canvasLink) {
      router.push({
        pathname: "/canvas/review",
        params: { canvasId: canvasLink.canvasCourseId, courseId: id },
      });
    } else {
      setTimeout(() => setCanvasOpen(true), 300); // after the Add files sheet closes
    }
  }

  async function upload(source: AttachChoice) {
    if (source === "canvas") {
      openCanvas();
      return;
    }
    const files = await pickMaterials(source);
    if (!files.length) return;
    setUploading(files.length);
    const pending = files.map((file, i) => ({
      key: `${Date.now()}-${i}`,
      name: file.name,
      uri: file.uri,
      type: file.type,
    }));
    setUploads((current) => [...pending, ...current]);
    try {
      for (const [i, file] of files.entries()) {
        const { material } = await api.uploadMaterial(
          id,
          { uri: file.uri, name: file.name, type: file.type },
          file.kind,
          file.restricted
        );
        setRecentIds((current) => new Set([...current, material.id]));
        setUploads((current) => current.filter((u) => u.key !== pending[i].key));
        setUploading((n) => n - 1);
        client.invalidateQueries({ queryKey: keys.teacherCourse(id) });
      }
      haptics.success();
    } catch (error) {
      haptics.error();
      toast.show({
        variant: "danger",
        label: "Upload failed",
        description: error instanceof ApiError ? error.message : undefined,
      });
    } finally {
      setUploading(0);
      setUploads((current) => current.filter((u) => !pending.some((p) => p.key === u.key)));
      client.invalidateQueries({ queryKey: keys.teacherCourses });
    }
  }

  useEffect(() => {
    if (!addFilesRef) return;
    addFilesRef.current = () => setSheetOpen(true);
    return () => {
      addFilesRef.current = null;
    };
  }, [addFilesRef]);

  return (
    <>
      {children}

      <View className="flex-row items-end justify-between">
        <SectionLabel>Materials</SectionLabel>
        <Tappable
          onPress={() => setSheetOpen(true)}
          disabled={uploading > 0}
          className="mb-2 flex-row items-center gap-1.5"
          accessibilityRole="button"
        >
          {uploading > 0 ? <Spinner size="sm" /> : <Icon name="plus" size={13} color="accent" />}
          <Text className="text-[15px] font-semibold text-accent">
            {uploading > 0 ? `Uploading ${uploading}…` : "Add files"}
          </Text>
        </Tappable>
      </View>

      {isLoading ? (
        <Skeleton className="h-14 rounded-xl" />
      ) : data && (data.materials.length > 0 || uploads.length > 0) ? (
        <>
          <JustAdded
            recent={recent}
            uploads={uploads}
            onOpen={(material) => setOpenId(material.id)}
            onOpenFolder={openFolder}
            onDone={clearRecent}
          />
          <View className="mt-2 flex-row flex-wrap gap-y-4" style={{ columnGap: FOLDER_GAP }}>
            {groupMaterials(data.materials).map((group, index) => (
              <GlassFolder
                key={group.folder.id}
                folder={group.folder}
                materials={group.materials}
                fresh={fresh[group.folder.id] ?? 0}
                width={folderWidth}
                index={index}
                onOpen={() => openFolder(group.folder.id)}
              />
            ))}
          </View>
        </>
      ) : (
        <Text className="py-6 text-center text-[15px] text-muted">
          Add slides, notes or homework so Nudge can answer from them.
        </Text>
      )}
      <AttachSheet
        isOpen={sheetOpen}
        onOpenChange={setSheetOpen}
        onChoose={upload}
        options={materialSources(canvasLink ? "Linked" : undefined)}
      />
      <MaterialSheet
        material={opened}
        onClose={() => setOpenId(null)}
        onChangeLevel={(level) => opened && setLevel.mutate({ materialId: opened.id, level })}
        onRetry={() => opened && retry.mutate(opened.id)}
        retrying={retry.isPending}
        onSaveDescription={(changes) =>
          opened ? describe.mutateAsync({ materialId: opened.id, changes }) : Promise.resolve()
        }
        onRewriteDescription={() => opened && rewrite.mutate(opened.id)}
        savingDescription={describe.isPending}
        rewritingDescription={rewrite.isPending}
      />
      <CanvasSheet
        isOpen={canvasOpen}
        onOpenChange={setCanvasOpen}
        onPick={(course) =>
          router.push({ pathname: "/canvas/review", params: { canvasId: course.id, courseId: id } })
        }
      />
    </>
  );
}
