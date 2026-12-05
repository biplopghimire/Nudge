import type { CanvasCourse } from "@api";
import { router, useFocusEffect } from "expo-router";
import { BottomSheet, Button, Spinner } from "heroui-native";
import { useCallback } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CanvasTile } from "@/components/brand/canvas-logo";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { ApiError } from "@/lib/api";
import { canvasConnectResume, canvasSubtitle } from "@/lib/canvas-connect";
import { useCanvasConnection, useCanvasCourses } from "@/lib/queries";

/**
 * How long the sheet takes to animate away. The sheet lives in its own window on iOS, and a
 * screen opened while it's still closing can be dropped (the Canvas review never appeared
 * after picking a course in New course), so the next screen opens once it's gone.
 */
export const SHEET_CLOSE_MS = 350;

/** How long the Canvas setup guide takes to slide away before the picker opens again. */
export const REOPEN_AFTER_SETUP_MS = 450;

/** Pick one of the teacher's Canvas courses. Offers the setup guide when Canvas isn't connected yet. */
export function CanvasSheet({
  isOpen,
  onOpenChange,
  onPick,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (course: CanvasCourse) => void;
}) {
  const insets = useSafeAreaInsets();
  const closeThen = (next: () => void) => {
    onOpenChange(false);
    setTimeout(next, SHEET_CLOSE_MS);
  };
  // Back from connecting Canvas: carry on to picking a course instead of starting over.
  useFocusEffect(
    useCallback(() => {
      if (!canvasConnectResume.take()) return;
      const timer = setTimeout(() => onOpenChange(true), REOPEN_AFTER_SETUP_MS);
      return () => clearTimeout(timer);
    }, [onOpenChange])
  );
  const connection = useCanvasConnection();
  const connected = connection.data?.connection.connected === true;
  const { data, error, isPending, refetch } = useCanvasCourses(isOpen && connected);
  const courses = data?.courses ?? [];
  const teaches = (role: string | null) =>
    role === "teacher" || role === "ta" || role === "designer";
  const sections = [
    { title: "Courses you teach", courses: courses.filter((c) => teaches(c.role)) },
    { title: "Other courses", courses: courses.filter((c) => !teaches(c.role)) },
  ];

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          detached
          bottomInset={insets.bottom + 10}
          className="mx-3"
          backgroundClassName="rounded-[30px]"
        >
          <View className="mb-1 flex-row items-center gap-3 px-1">
            <CanvasTile size={40} radius={12} />
            <Text className="text-[20px] font-bold text-foreground">Import from Canvas</Text>
          </View>
          <Text className="mb-2 px-1 text-[13px] text-muted">
            {connected
              ? "Pick a course. You’ll choose what comes in next."
              : "Brings in the syllabus, PDFs, photos and deadlines."}
          </Text>
          {connection.isPending ? (
            <View className="items-center py-10">
              <Spinner />
            </View>
          ) : !connected ? (
            <View className="items-center gap-3 px-2 pb-2 pt-4">
              <Text className="text-center text-[17px] font-semibold text-foreground">
                Connect your Canvas account
              </Text>
              <Text className="text-center text-[14px] leading-5 text-muted">
                {"About two minutes, once. We’ll show you exactly where to tap in Canvas."}
              </Text>
              <Button
                size="lg"
                className="mt-2 w-full rounded-full"
                onPress={() => {
                  canvasConnectResume.start();
                  closeThen(() => router.push("/canvas/connect"));
                }}
              >
                <Button.Label>Set up Canvas</Button.Label>
              </Button>
            </View>
          ) : isPending ? (
            <View className="items-center py-10">
              <Spinner />
            </View>
          ) : error ? (
            <View className="items-center gap-3 py-8">
              <Text className="text-center text-[15px] text-muted">
                {error instanceof ApiError ? error.message : "Couldn't load your Canvas courses."}
              </Text>
              <Tappable onPress={() => refetch()} accessibilityRole="button">
                <Text className="text-[15px] font-semibold text-accent">Try again</Text>
              </Tappable>
            </View>
          ) : courses.length === 0 ? (
            <Text className="py-8 text-center text-[15px] text-muted">
              No Canvas courses found.
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: 460 }}>
              {sections.map((section) =>
                section.courses.length ? (
                  <View key={section.title}>
                    <Text className="mb-1 mt-3 px-1 text-[13px] font-medium text-muted">
                      {section.title}
                    </Text>
                    {section.courses.map((course, index) => (
                      <Tappable
                        key={course.id}
                        onPress={() => closeThen(() => onPick(course))}
                        scale={0.98}
                        className={`flex-row items-center gap-3 px-1 py-3 ${index < section.courses.length - 1 ? "border-b border-separator" : ""}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${course.name}, ${canvasSubtitle(course)}`}
                      >
                        <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface-secondary">
                          <Text className="text-[11px] font-bold text-accent" numberOfLines={1}>
                            {course.courseCode.replace(/[^0-9A-Z]/gi, "").slice(0, 5)}
                          </Text>
                        </View>
                        <View className="flex-1">
                          <Text
                            className="text-[16px] font-semibold leading-5 text-foreground"
                            numberOfLines={2}
                          >
                            {course.name}
                          </Text>
                          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
                            {[course.courseCode, canvasSubtitle(course)]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                        </View>
                        <Icon name="chevronRight" size={13} color="muted" />
                      </Tappable>
                    ))}
                  </View>
                ) : null
              )}
            </ScrollView>
          )}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
