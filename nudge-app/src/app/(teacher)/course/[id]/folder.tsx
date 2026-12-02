import type { Material } from "@api";
import { useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { useState } from "react";
import { FlatList, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCSSVariable } from "uniwind";

import { TONE } from "@/components/course/canvas-items";
import { MaterialSheet } from "@/components/course/material-sheet";
import { MaterialTile } from "@/components/course/material-tile";
import { Icon } from "@/components/ui/icon";
import { BackButton } from "@/components/ui/screen";
import { levelChip, nudgeHelps } from "@/lib/help-levels";
import {
  FOLDER_BY_ID,
  fileCount,
  type FolderId,
  groupMaterials,
  searchMaterials,
} from "@/lib/material-folders";
import { useTeacherCourse } from "@/lib/queries";
import { useMaterialActions } from "@/lib/use-material-actions";

const COLUMNS = 2;
const GAP = 14;

/** One folder of course files, as a grid of first pages. Tap a file to look at it or change how Nudge helps. */
export default function CourseFolder() {
  const { id, folder: folderId } = useLocalSearchParams<{ id: string; folder: FolderId }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const placeholder = useCSSVariable("--field-placeholder");
  const { data, isLoading } = useTeacherCourse(id);
  const { setLevel, retry, describe, rewrite } = useMaterialActions(id);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const folder = FOLDER_BY_ID[folderId] ?? FOLDER_BY_ID.other;
  const materials = data
    ? (groupMaterials(data.materials).find((g) => g.folder.id === folder.id)?.materials ?? [])
    : [];
  const shown = searchMaterials(materials, query);
  const opened: Material | null = openId
    ? (data?.materials.find((m) => m.id === openId) ?? null)
    : null;
  const tile = Math.floor((width - 40 - GAP * (COLUMNS - 1)) / COLUMNS);
  const tone = TONE[folder.level];

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={shown}
        key={`grid-${COLUMNS}`}
        numColumns={COLUMNS}
        keyExtractor={(m) => m.id}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerClassName="px-5"
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 32,
          gap: 20,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View className="gap-4 pb-1">
            <BackButton />
            <View className="gap-1.5">
              <Text
                className="text-[30px] font-bold tracking-tight text-foreground"
                accessibilityRole="header"
              >
                {folder.title}
              </Text>
              <View className="flex-row items-center gap-2">
                <Text className="text-[14px] text-muted">{fileCount(materials.length)}</Text>
                <View
                  className={`rounded-full px-2 py-0.5 ${tone.bg}`}
                  accessibilityLabel={nudgeHelps(folder.level)}
                >
                  <Text className={`text-[12px] font-semibold ${tone.text}`}>
                    {levelChip(folder.level)}
                  </Text>
                </View>
              </View>
            </View>
            {materials.length > 8 ? (
              <View className="flex-row items-center gap-2 rounded-xl bg-surface-secondary px-3.5">
                <Icon name="search" size={14} color="muted" />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search"
                  placeholderTextColor={typeof placeholder === "string" ? placeholder : undefined}
                  className="h-11 flex-1 text-[15px] text-foreground"
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <MaterialTile material={item} width={tile} onOpen={() => setOpenId(item.id)} />
        )}
        ListEmptyComponent={
          isLoading ? (
            <View className="flex-row gap-3.5">
              <Skeleton className="h-28 flex-1 rounded-xl" />
              <Skeleton className="h-28 flex-1 rounded-xl" />
            </View>
          ) : (
            <Text className="py-10 text-center text-[15px] text-muted">
              {query ? `Nothing matches “${query.trim()}”.` : "This folder is empty."}
            </Text>
          )
        }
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
    </View>
  );
}
