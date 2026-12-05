import { useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { Button, Input, Label, Spinner, TextField, useToast } from "heroui-native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AttachSheet, type AttachChoice } from "@/components/chat/attach-sheet";
import { CanvasSheet } from "@/components/course/canvas-sheet";
import { CanvasStartCard } from "@/components/course/canvas-start-card";
import { HintsOnlyCard } from "@/components/course/hints-only-card";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/list";
import { BackButton } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { canvasConnectResume, nudgeCourseCode, nudgeCourseName } from "@/lib/canvas-connect";
import {
  importedSummary,
  type PendingCanvasImport,
  pendingCanvasImport,
} from "@/lib/canvas-import";
import { fileSize } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import {
  KIND_ICON,
  KIND_LABEL,
  MATERIAL_SOURCES,
  pickMaterials,
  type PickedFile,
} from "@/lib/materials";
import { enterUp, layoutSpring } from "@/lib/motion";
import { keys, useCanvasConnection } from "@/lib/queries";
import { formatCourseCode, isValidCourseCode, MAX_COURSE_NAME } from "@/lib/validation";

const SEMESTERS = ["Fall 2026", "Spring 2027"] as const;
type Step = "idle" | "creating" | "uploading" | "importing";

export default function NewCourse() {
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [section, setSection] = useState("Sec 1");
  const [semester, setSemester] = useState<(typeof SEMESTERS)[number]>("Fall 2026");
  // new courses start with "hints only" on (the API default)
  const [hintsOnly, setHintsOnly] = useState(true);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [step, setStep] = useState<Step>("idle");
  const [uploaded, setUploaded] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasImport, setCanvasImport] = useState<PendingCanvasImport | null>(null);
  // The form stays folded away until the teacher picks a Canvas course or asks to set it up by hand,
  // so the screen opens on one clear choice instead of a long scroll.
  const [manual, setManual] = useState(false);
  const showForm = manual || canvasImport !== null;
  const canvasConnection = useCanvasConnection().data?.connection;
  const canvasConnected = canvasConnection ? canvasConnection.connected : undefined;

  // The review screen hands back what the teacher picked.
  useFocusEffect(
    useCallback(() => {
      const picked = pendingCanvasImport.take();
      if (picked) {
        haptics.tap();
        setCanvasImport(picked);
        setCode((current) => current.trim() || nudgeCourseCode(picked.course.courseCode));
        setName((current) => current.trim() || nudgeCourseName(picked.course.name));
      }
    }, [])
  );

  const ready =
    isValidCourseCode(code) &&
    name.trim().length > 0 &&
    section.trim().length > 0 &&
    step === "idle";

  async function addFiles(source: AttachChoice) {
    const picked = await pickMaterials(source);
    if (picked.length) {
      haptics.tap();
      setFiles((current) => [
        ...current,
        ...picked.filter((p) => !current.some((c) => c.uri === p.uri)),
      ]);
    }
  }

  /** Pick a Canvas course, or set Canvas up first; the picker opens by itself once it's connected. */
  function startFromCanvas() {
    haptics.tap();
    if (canvasConnected) {
      setCanvasOpen(true);
    } else {
      canvasConnectResume.start();
      router.push("/canvas/connect");
    }
  }

  function reviewCanvasCourse(canvasId: string) {
    router.push({ pathname: "/canvas/review", params: { canvasId } });
  }

  /** Runs after the course exists. Problems become a toast; the course is still ready. */
  async function importFromCanvas(courseId: string): Promise<boolean> {
    if (!canvasImport) return true;
    setStep("importing");
    try {
      const result = await api.canvasImport(courseId, canvasImport.request);
      const brought = importedSummary(result.materialsImported, result.assignmentsImported);
      toast.show({
        variant: result.warnings.length ? "warning" : "success",
        label: `Imported ${brought} from Canvas`,
        description: result.warnings.length
          ? result.warnings.join(" ")
          : "Files are being read now.",
      });
      return true;
    } catch (error) {
      toast.show({
        variant: "warning",
        label: "Couldn't import from Canvas",
        description:
          error instanceof ApiError ? error.message : "Your course is ready. Add files from Home.",
      });
      return false;
    }
  }

  /** Courses are created with "hints only" on; this turns it off. A problem becomes a toast. */
  async function saveHintsOff(courseId: string) {
    try {
      await api.updateSettings(courseId, { hintsOnly: false });
    } catch {
      toast.show({
        variant: "warning",
        label: "Hints only is still on",
        description: "Your course is ready. Turn it off from Home.",
      });
    }
  }

  async function create() {
    if (!ready) return;
    haptics.press();
    setStep("creating");
    try {
      const { course } = await api.createCourse({
        code: code.trim(),
        name: name.trim(),
        section: section.trim(),
        semester,
      });
      // The course exists now, so never go back to the form (that would create a duplicate).
      if (!hintsOnly) await saveHintsOff(course.id);
      setStep("uploading");
      const failed: string[] = [];
      for (const [index, file] of files.entries()) {
        try {
          await api.uploadMaterial(
            course.id,
            { uri: file.uri, name: file.name, type: file.type },
            file.kind,
            file.restricted
          );
        } catch {
          failed.push(file.name);
        }
        setUploaded(index + 1);
      }
      const imported = await importFromCanvas(course.id);
      client.invalidateQueries({ queryKey: keys.teacherCourses });
      if (failed.length) {
        haptics.error();
        toast.show({
          variant: "warning",
          label: `${failed.length} ${failed.length === 1 ? "file" : "files"} didn't upload`,
          description: "Your course is ready. Add them again from Home.",
        });
      } else if (imported) {
        haptics.success();
      } else {
        haptics.error();
      }
      const added = files.length - failed.length > 0 || (!!canvasImport && imported);
      router.replace({
        pathname: "/course/[id]/share",
        params: {
          id: course.id,
          code: course.joinCode ?? "",
          name: `${course.code} · ${course.section}`,
          ...(added ? {} : { noMaterials: "1" }),
        },
      });
    } catch (error) {
      haptics.error();
      setStep("idle");
      toast.show({
        variant: "danger",
        label: "Couldn't create the course",
        description: error instanceof ApiError ? error.message : undefined,
      });
    }
  }

  return (
    <View className="flex-1 bg-background">
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 140 }}
        contentContainerClassName="px-5"
        bottomOffset={120}
        keyboardShouldPersistTaps="handled"
      >
        <BackButton label="Close" />
        <Text className="mb-5 mt-6 text-[30px] font-bold tracking-tight text-foreground">
          New course
        </Text>

        <CanvasStartCard
          compact={manual}
          connected={canvasConnected}
          canvasUser={canvasConnection?.userName}
          picked={canvasImport}
          busy={step !== "idle"}
          importing={step === "importing"}
          onStart={startFromCanvas}
          onEdit={() => canvasImport && reviewCanvasCourse(canvasImport.course.id)}
          onRemove={() => setCanvasImport(null)}
        />

        {showForm ? null : (
          <Tappable
            onPress={() => setManual(true)}
            className="mt-3 flex-row items-center justify-center gap-2 rounded-full bg-surface-secondary py-4"
            accessibilityRole="button"
          >
            <Text className="text-[15px] font-semibold text-foreground">Set it up yourself</Text>
            <Icon name="chevronDown" size={12} color="muted" />
          </Tappable>
        )}

        {showForm ? (
          <Animated.View entering={enterUp()}>
            <Text className="mb-3 mt-8 text-[13px] font-medium text-muted">Course details</Text>
            <View className="gap-4">
              <TextField>
                <Label>Course code</Label>
                <Input
                  value={code}
                  onChangeText={(text) => setCode(formatCourseCode(text))}
                  placeholder="67-272"
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </TextField>
              <TextField>
                <Label>Course name</Label>
                <Input
                  value={name}
                  onChangeText={setName}
                  placeholder="Application Design and Development"
                  autoCapitalize="words"
                  maxLength={MAX_COURSE_NAME}
                />
              </TextField>
              <TextField>
                <Label>Section</Label>
                <Input value={section} onChangeText={setSection} placeholder="Sec 1" />
              </TextField>
              <View>
                <Text className="mb-2 text-[14px] font-medium text-foreground">Semester</Text>
                <Segmented
                  value={semester}
                  onChange={setSemester}
                  options={SEMESTERS.map((s) => ({ value: s, label: s }))}
                />
              </View>
            </View>

            <Text className="mb-3 mt-8 text-[13px] font-medium text-muted">How Nudge helps</Text>
            <HintsOnlyCard value={hintsOnly} onChange={setHintsOnly} disabled={step !== "idle"} />

            <Text className="mb-3 mt-8 text-[13px] font-medium text-muted">
              {canvasImport ? "More files" : "Course materials"}
            </Text>

            <Tappable
              onPress={() => setSheetOpen(true)}
              className="flex-row items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-5"
              accessibilityRole="button"
            >
              <Icon name="plus" size={14} color="accent" />
              <Text className="text-[15px] font-semibold text-accent">
                Add slides, notes, photos
              </Text>
            </Tappable>

            <Animated.View layout={layoutSpring} className="mt-2">
              {files.map((file, index) => (
                <Animated.View
                  key={file.uri}
                  entering={enterUp()}
                  exiting={FadeOut.duration(150)}
                  layout={LinearTransition}
                  className="flex-row items-center gap-3 border-b border-separator py-3.5"
                >
                  <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface-secondary">
                    <Icon name={KIND_ICON[file.kind]} size={17} color="accent" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[15px] font-semibold text-foreground" numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text className="text-[12px] text-muted">
                      {file.restricted
                        ? "Solution key, hidden from students"
                        : KIND_LABEL[file.kind]}{" "}
                      · {fileSize(file.size)}
                    </Text>
                  </View>
                  {step === "uploading" && index < uploaded ? (
                    <Icon name="checkCircle" size={18} color="success" />
                  ) : step === "uploading" && index === uploaded ? (
                    <Spinner size="sm" />
                  ) : file.restricted ? (
                    <Badge tone="muted">Hidden</Badge>
                  ) : step === "idle" ? (
                    <Tappable
                      onPress={() => setFiles((f) => f.filter((x) => x.uri !== file.uri))}
                      hitSlop={10}
                      accessibilityLabel={`Remove ${file.name}`}
                    >
                      <Icon name="close" size={13} color="muted" />
                    </Tappable>
                  ) : null}
                </Animated.View>
              ))}
            </Animated.View>
          </Animated.View>
        ) : null}
      </KeyboardAwareScrollView>

      {showForm ? (
        <View
          className="absolute inset-x-0 bottom-0 bg-background px-5 pt-3"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          <Button size="lg" className="rounded-full" onPress={create} isDisabled={!ready}>
            {step === "idle" ? (
              <Button.Label>Create course</Button.Label>
            ) : (
              <View className="flex-row items-center gap-2">
                <Spinner size="sm" color="accent-foreground" />
                <Button.Label>
                  {step === "creating"
                    ? "Creating…"
                    : step === "importing"
                      ? "Importing from Canvas…"
                      : `Uploading ${uploaded + 1} of ${files.length}…`}
                </Button.Label>
              </View>
            )}
          </Button>
        </View>
      ) : null}
      <CanvasSheet
        isOpen={canvasOpen}
        onOpenChange={setCanvasOpen}
        onPick={(course) => reviewCanvasCourse(course.id)}
      />
      <AttachSheet
        isOpen={sheetOpen}
        onOpenChange={setSheetOpen}
        onChoose={addFiles}
        options={MATERIAL_SOURCES}
      />
    </View>
  );
}
