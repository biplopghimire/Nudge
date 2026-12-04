import type { HelpLevel, Material, UpdateMaterialRequest } from "@api";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { BottomSheet, Spinner } from "heroui-native";
import { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TONE } from "@/components/course/canvas-items";
import { MaterialDescription } from "@/components/course/material-description";
import { timeLeft } from "@/components/course/material-row";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { API_URL } from "@/lib/config";
import { fileSize } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { HELP_LEVEL, HELP_LEVELS, nudgeHelps } from "@/lib/help-levels";
import { materialName } from "@/lib/material-folders";
import { KIND_ICON, KIND_LABEL } from "@/lib/materials";

export async function openMaterial(material: Material) {
  if (!material.filePath) return;
  haptics.tap();
  await WebBrowser.openBrowserAsync(`${API_URL}${material.filePath}`, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

/**
 * Tap a file in a folder to see this: a big look at its first page (tap to open the whole
 * file), what it is, how Nudge helps with it as a row of chips (only the chosen one explains
 * itself, in one line), and what Nudge knows about it, which the teacher can correct.
 */
export function MaterialSheet({
  material,
  onClose,
  onChangeLevel,
  onRetry,
  retrying = false,
  onSaveDescription,
  onRewriteDescription,
  savingDescription = false,
  rewritingDescription = false,
}: {
  material: Material | null;
  onClose: () => void;
  onChangeLevel: (level: HelpLevel) => void;
  onRetry: () => void;
  retrying?: boolean;
  onSaveDescription: (changes: UpdateMaterialRequest) => Promise<unknown>;
  onRewriteDescription: () => void;
  savingDescription?: boolean;
  rewritingDescription?: boolean;
}) {
  const insets = useSafeAreaInsets();
  // Editing belongs to one file: opening another one, or closing the sheet, ends it.
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = !!material && editingId === material.id;
  const setEditing = (on: boolean) => setEditingId(on && material ? material.id : null);
  const close = () => {
    setEditingId(null);
    onClose();
  };
  // Solution keys are never listed to students, so there's nothing for Nudge to know about them.
  const describable = material?.status === "ready" && material.helpLevel !== "solution";
  const { width, height } = useWindowDimensions();
  // a long description and many topics scroll inside the sheet instead of running off its bottom
  const maxHeight = height - insets.top - insets.bottom - 92; // the insets, the handle and a margin
  const inner = width - 24 - 40;
  const level = material ? HELP_LEVEL[material.helpLevel] : null;
  return (
    <BottomSheet isOpen={!!material} onOpenChange={(open) => !open && close()}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          detached
          bottomInset={insets.bottom + 10}
          topInset={insets.top + 12} // a tall sheet stops below the status bar
          className="mx-3"
          backgroundClassName="rounded-[30px]"
          // The sheet sizes itself from the scroll view's content, so the padding lives there
          contentContainerProps={{ style: { paddingTop: 0, paddingBottom: 0 } }}
        >
          {material && level ? (
            <BottomSheetScrollView
              style={{ maxHeight, marginBottom: 12 }} // clips clear of the rounded corners
              contentContainerStyle={{
                gap: 20,
                paddingHorizontal: 4,
                paddingTop: 20,
                paddingBottom: insets.bottom + 12, // what the sheet gave its content before
              }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {editing ? null : (
                <Tappable
                  onPress={() => openMaterial(material)}
                  disabled={!material.filePath}
                  haptic="none"
                  scale={0.98}
                  className="overflow-hidden rounded-2xl border border-separator bg-white"
                  accessibilityRole="imagebutton"
                  accessibilityLabel={`Open ${material.title}`}
                >
                  {material.thumbnailPath ? (
                    <Image
                      source={{
                        uri: `${API_URL}${material.thumbnailPath}`,
                        cacheKey: `material-${material.id}`,
                      }}
                      style={{ width: inner, height: Math.round(inner * 0.56) }}
                      contentFit="cover"
                      contentPosition="top"
                      transition={150}
                      cachePolicy="memory-disk"
                      accessibilityIgnoresInvertColors
                    />
                  ) : (
                    <View
                      style={{ width: inner, height: Math.round(inner * 0.4) }}
                      className="items-center justify-center"
                    >
                      <Icon name={KIND_ICON[material.kind]} size={28} color="muted" />
                    </View>
                  )}
                  {material.filePath ? (
                    <View
                      pointerEvents="none"
                      className="absolute bottom-2.5 right-2.5 flex-row items-center gap-1 rounded-full bg-black/60 px-2.5 py-1"
                    >
                      <Icon name="search" size={10} color="#fff" />
                      <Text className="text-[12px] font-semibold text-white">Open</Text>
                    </View>
                  ) : null}
                </Tappable>
              )}

              <View className="gap-0.5">
                <Text
                  className="text-[18px] font-semibold leading-[23px] text-foreground"
                  numberOfLines={2}
                >
                  {materialName(material.title)}
                </Text>
                <Text className="text-[13px] text-muted" numberOfLines={1}>
                  {[KIND_LABEL[material.kind], fileSize(material.sizeBytes)].join(" · ")}
                </Text>
              </View>

              {material.status === "processing" ? (
                <View className="flex-row items-center gap-2 rounded-2xl bg-surface-secondary px-4 py-3">
                  <Spinner size="sm" />
                  <Text className="flex-1 text-[14px] text-muted" numberOfLines={1}>
                    {[material.stage ?? "Nudge is reading it", timeLeft(material.etaSeconds)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
              ) : material.status === "failed" ? (
                <View className="gap-2 rounded-2xl bg-blush px-4 py-3">
                  <Text className="text-[14px] text-blush-foreground">
                    {material.error ?? "Nudge couldn't read this file."}
                  </Text>
                  <Tappable
                    onPress={onRetry}
                    disabled={retrying}
                    haptic="press"
                    className="flex-row items-center gap-1.5 self-start"
                    accessibilityRole="button"
                  >
                    {retrying ? (
                      <Spinner size="sm" />
                    ) : (
                      <Icon name="retry" size={12} color="accent" />
                    )}
                    <Text className="text-[14px] font-semibold text-accent">Try again</Text>
                  </Tappable>
                </View>
              ) : null}

              <View className="gap-2.5">
                <Text className="text-[13px] font-medium text-muted">How Nudge helps</Text>
                <View className="flex-row flex-wrap gap-2">
                  {HELP_LEVELS.map((option) => {
                    const selected = option.level === material.helpLevel;
                    const tone = TONE[option.level];
                    return (
                      <Tappable
                        key={option.level}
                        onPress={() => {
                          if (selected) return;
                          haptics.tap();
                          onChangeLevel(option.level);
                        }}
                        haptic="none"
                        scale={0.95}
                        className={`rounded-full px-3 py-1.5 ${selected ? tone.bg : "bg-surface-secondary"}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={option.title}
                      >
                        <Text
                          className={`text-[14px] font-semibold ${selected ? tone.text : "text-foreground"}`}
                        >
                          {option.title}
                        </Text>
                      </Tappable>
                    );
                  })}
                </View>
                <Text className="text-[13px] text-muted" numberOfLines={2}>
                  {nudgeHelps(material.helpLevel)}
                </Text>
              </View>

              {describable ? (
                <MaterialDescription
                  material={material}
                  editing={editing}
                  onEditingChange={setEditing}
                  onSave={onSaveDescription}
                  onRewrite={onRewriteDescription}
                  saving={savingDescription}
                  rewriting={rewritingDescription}
                />
              ) : null}
            </BottomSheetScrollView>
          ) : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
