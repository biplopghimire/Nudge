import type { CanvasItem, CanvasItemTag } from "@api";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Skeleton, Spinner, Switch, useToast } from "heroui-native";
import { useMemo, useState } from "react";
import {
  FlatList,
  ScrollView,
  SectionList,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInLeft, FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCSSVariable } from "uniwind";

import { CanvasTile } from "@/components/brand/canvas-logo";
import { ItemRow, ItemTile, TONE, ToneTile } from "@/components/course/canvas-items";
import { CanvasItemSheet } from "@/components/course/canvas-item-sheet";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import {
  allItems,
  type CanvasSelection,
  type CategoryId,
  type CategorySummary,
  coverItems,
  type Grouping,
  groupItems,
  importedSummary,
  importLabel,
  importRequest,
  initialSelection,
  isPickable,
  isWaiting,
  keptOut,
  matches,
  pendingCanvasImport,
  retag,
  summarize,
  tagOf,
  toggle,
  toggleAll,
} from "@/lib/canvas-import";
import { API_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";
import { keys, useCanvasPreview } from "@/lib/queries";

type Screen =
  | { name: "summary" }
  | { name: "overview" }
  | { name: "category"; id: CategoryId }
  | { name: "browse"; waiting?: boolean };

/**
 * What an import from a Canvas course brings in.
 *
 * It opens on one line: how many items are ready, and one button. Nudge has already sorted
 * them, so most teachers just import. "Review" shows the categories, one row and one switch
 * each, and a category opens as a grid of first pages to look through. Auto sync is on;
 * it's turned off from the course's options.
 *
 * With `courseId` it imports into that course; without (from New course) it hands the pick
 * back to the New course screen, which imports once the course exists.
 */
export default function CanvasReview() {
  const { canvasId, courseId } = useLocalSearchParams<{ canvasId: string; courseId?: string }>();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { toast } = useToast();
  const preview = useCanvasPreview(canvasId, courseId);
  const data = preview.data;

  const [picked, setSelection] = useState<CanvasSelection | null>(null);
  const selection = picked ?? (data ? initialSelection(data) : null);
  const [stack, setStack] = useState<Screen[]>([{ name: "summary" }]);
  const [back, setBack] = useState(false); // which way the last screen change went
  const [importing, setImporting] = useState(false);
  const [opened, setOpened] = useState<CanvasItem | null>(null);
  const screen = stack[stack.length - 1];

  const items = useMemo(() => (data ? allItems(data) : []), [data]);
  const summaries = useMemo(
    () => (selection ? summarize(items, selection) : []),
    [items, selection]
  );
  const waiting = useMemo(
    () => (selection ? items.filter((item) => isWaiting(item, selection.tags)) : []),
    [items, selection]
  );
  const pickedFiles = selection
    ? items.filter((i) => i.kind === "file" && selection.keys.has(i.key)).length
    : 0;

  function go(next: Screen) {
    haptics.tap();
    setBack(false);
    setStack((current) => [...current, next]);
  }

  function pop() {
    haptics.tap();
    setBack(true);
    setStack((current) => current.slice(0, -1));
  }

  const update = (next: CanvasSelection) => setSelection(next);

  async function confirm() {
    if (!data || !selection || selection.keys.size === 0) return;
    haptics.press();
    const request = importRequest(data.course.id, selection, true);
    if (!courseId) {
      pendingCanvasImport.set({
        course: data.course,
        request,
        summary: importLabel(selection, "").trim(),
      });
      router.back();
      return;
    }
    setImporting(true);
    try {
      const result = await api.canvasImport(courseId, request);
      client.invalidateQueries({ queryKey: keys.teacherCourse(courseId) });
      client.invalidateQueries({ queryKey: keys.courseCanvas(courseId) });
      client.invalidateQueries({ queryKey: ["teacher", "canvas", "preview"] });
      client.invalidateQueries({ queryKey: keys.teacherCourses });
      haptics.success();
      toast.show({
        variant: result.warnings.length ? "warning" : "success",
        label: `Imported ${importedSummary(result.materialsImported, result.assignmentsImported)}`,
        description: result.warnings.length
          ? result.warnings.join(" ")
          : "Nudge is reading them now.",
      });
      router.back();
    } catch (error) {
      haptics.error();
      setImporting(false);
      toast.show({
        variant: "danger",
        label: "Couldn't import from Canvas",
        description: error instanceof ApiError ? error.message : undefined,
      });
    }
  }

  const entering = (back ? FadeInLeft : FadeInRight).duration(200);
  const bottomSpace = insets.bottom + 104;
  const kept = selection ? keptOut(items, selection) : { waiting: 0, keys: 0, inNudge: 0 };
  const onKept = (which: "waiting" | "keys") =>
    which === "waiting"
      ? go({ name: "browse", waiting: true })
      : go({ name: "category", id: "solution" });

  return (
    <View className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row items-center gap-3 px-5 pb-2 pt-4">
        {stack.length === 1 ? (
          <IconButton icon="close" label="Cancel" onPress={() => router.back()} />
        ) : (
          <IconButton icon="chevronLeft" label="Back" onPress={pop} />
        )}
        <View className="flex-1" />
        {screen.name === "overview" ? (
          <Tappable
            onPress={() => go({ name: "browse" })}
            hitSlop={8}
            accessibilityRole="button"
            className="flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-3 py-2"
          >
            <Icon name="search" size={12} color="accent" />
            <Text className="text-[14px] font-semibold text-accent">All items</Text>
          </Tappable>
        ) : (
          <CanvasTile size={34} radius={10} />
        )}
      </View>

      {preview.error ? (
        <View className="flex-1 items-center justify-center gap-3 px-8">
          <Text className="text-center text-[15px] text-muted">
            {preview.error instanceof ApiError
              ? preview.error.message
              : "Couldn't read this Canvas course."}
          </Text>
          <Tappable onPress={() => preview.refetch()} accessibilityRole="button">
            <Text className="text-[15px] font-semibold text-accent">Try again</Text>
          </Tappable>
        </View>
      ) : !data || !selection ? (
        <View className="items-center gap-3 px-5 pt-16">
          <Skeleton className="h-40 w-32 rounded-2xl" />
          <Skeleton className="mt-4 h-8 w-2/3 rounded-lg" />
          <Skeleton className="h-4 w-1/3 rounded-md" />
          <Text className="mt-2 text-center text-[13px] text-muted">
            Reading your Canvas course…
          </Text>
        </View>
      ) : screen.name === "summary" ? (
        <Animated.View
          key="summary"
          entering={back ? entering : FadeIn.duration(200)}
          className="flex-1"
        >
          <Summary
            courseName={data.course.name}
            subtitle={[data.course.courseCode, data.course.term].filter(Boolean).join(" · ")}
            ready={selection.keys.size}
            covers={coverItems(items, selection)}
            kept={kept}
            onKept={onKept}
            warnings={data.warnings}
            onReview={() => go({ name: "overview" })}
            bottomSpace={bottomSpace}
          />
        </Animated.View>
      ) : screen.name === "overview" ? (
        <Animated.View key="overview" entering={entering} className="flex-1">
          <Overview
            summaries={summaries}
            kept={kept}
            onKept={onKept}
            onOpen={(id) => go({ name: "category", id })}
            onToggleCategory={(summary) => update(toggleAll(selection, summary.pickable))}
            bottomSpace={bottomSpace}
          />
        </Animated.View>
      ) : screen.name === "category" ? (
        <Animated.View key={`category:${screen.id}`} entering={entering} className="flex-1">
          <CategoryGrid
            summary={summaries.find((s) => s.category.id === screen.id)}
            selection={selection}
            onChange={update}
            onOpen={setOpened}
            bottomSpace={bottomSpace}
          />
        </Animated.View>
      ) : (
        <Animated.View key={`browse:${!!screen.waiting}`} entering={entering} className="flex-1">
          <Browse
            items={screen.waiting ? waiting : items}
            onlyWaiting={!!screen.waiting}
            modules={data.modules}
            selection={selection}
            onChange={update}
            onOpen={setOpened}
            bottomSpace={bottomSpace}
          />
        </Animated.View>
      )}

      {/* Footer */}
      {data && selection ? (
        <View
          className="absolute inset-x-0 bottom-0 bg-background px-5 pt-3"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          {pickedFiles > data.maxFiles ? (
            <Text className="mb-2 text-center text-[12px] text-muted">
              {`First ${data.maxFiles} files now, the rest on the next sync`}
            </Text>
          ) : null}
          <Button
            size="lg"
            className="rounded-full"
            onPress={confirm}
            isDisabled={selection.keys.size === 0 || importing}
          >
            {importing ? (
              <View className="flex-row items-center gap-2">
                <Spinner size="sm" color="accent-foreground" />
                <Button.Label>Importing…</Button.Label>
              </View>
            ) : (
              <Button.Label>{importLabel(selection, courseId ? "Import" : "Use")}</Button.Label>
            )}
          </Button>
        </View>
      ) : null}

      <CanvasItemSheet
        item={opened}
        tag={opened && selection ? tagOf(opened, selection.tags) : null}
        pickable={!!opened && !!selection && isPickable(opened, selection.tags)}
        picked={!!opened && !!selection && selection.keys.has(opened.key)}
        onClose={() => setOpened(null)}
        onToggle={() => {
          if (opened && selection) update(toggle(selection, opened.key));
        }}
        onPickTag={(tag: CanvasItemTag) => {
          if (opened && selection) update(retag(selection, opened, tag));
        }}
      />
    </View>
  );
}

// ---- summary ----

type Kept = { waiting: number; keys: number; inNudge: number };

/** A small fanned stack of first pages, so the summary shows what's coming, not just a number. */
function Covers({ items }: { items: CanvasItem[] }) {
  const tilts = items.length === 1 ? [0] : items.length === 2 ? [-6, 6] : [-9, 0, 9];
  const shift = items.length === 1 ? [0] : items.length === 2 ? [-34, 34] : [-58, 0, 58];
  return (
    <View className="h-[150px] w-full items-center justify-center">
      {items.length ? (
        items.map((item, index) => (
          <View
            key={item.key}
            className="absolute overflow-hidden rounded-xl border border-separator bg-white"
            style={{
              width: 150,
              height: 112,
              transform: [
                { translateX: shift[index] },
                { translateY: index === 1 && items.length === 3 ? -6 : 0 },
                { rotate: `${tilts[index]}deg` },
              ],
              zIndex: index === 1 ? 2 : 1,
              shadowColor: "#000",
              shadowOpacity: 0.12,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            <Image
              source={{ uri: `${API_URL}${item.thumbnailPath}` }}
              style={{ width: 150, height: 112 }}
              contentFit="cover"
              contentPosition="top"
              transition={200}
              cachePolicy="memory-disk"
            />
          </View>
        ))
      ) : (
        <CanvasTile size={72} radius={20} />
      )}
    </View>
  );
}

/** "23 not published · 2 answer keys · 5 in Nudge": what isn't coming in, in one quiet line. */
function KeptLine({ kept, onPress }: { kept: Kept; onPress: (which: "waiting" | "keys") => void }) {
  const parts: { text: string; which?: "waiting" | "keys" }[] = [];
  if (kept.waiting) parts.push({ text: `${kept.waiting} not published`, which: "waiting" });
  if (kept.keys)
    parts.push({ text: `${kept.keys} answer ${kept.keys === 1 ? "key" : "keys"}`, which: "keys" });
  if (kept.inNudge) parts.push({ text: `${kept.inNudge} in Nudge` });
  if (!parts.length) return null;
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-x-1.5">
      <Text className="text-[13px] text-muted">Left out:</Text>
      {parts.map((part, index) => (
        <View key={part.text} className="flex-row items-center gap-x-1.5">
          {part.which ? (
            <Tappable onPress={() => onPress(part.which!)} hitSlop={6} accessibilityRole="button">
              <Text className="text-[13px] font-semibold text-accent">{part.text}</Text>
            </Tappable>
          ) : (
            <Text className="text-[13px] text-muted">{part.text}</Text>
          )}
          {index < parts.length - 1 ? <Text className="text-[13px] text-muted">·</Text> : null}
        </View>
      ))}
    </View>
  );
}

function Summary({
  courseName,
  subtitle,
  ready,
  covers,
  kept,
  onKept,
  warnings,
  onReview,
  bottomSpace,
}: {
  courseName: string;
  subtitle: string;
  ready: number;
  covers: CanvasItem[];
  kept: Kept;
  onKept: (which: "waiting" | "keys") => void;
  warnings: string[];
  onReview: () => void;
  bottomSpace: number;
}) {
  return (
    <ScrollView
      contentContainerClassName="flex-grow items-center justify-center px-6"
      contentContainerStyle={{ paddingBottom: bottomSpace }}
    >
      <Covers items={covers} />
      <Text className="mt-8 text-center text-[26px] font-bold leading-[31px] tracking-tight text-foreground">
        {ready ? `${ready} ${ready === 1 ? "item" : "items"} ready` : "Nothing new to import"}
      </Text>
      <Text className="mt-1.5 text-center text-[15px] text-muted" numberOfLines={2}>
        {courseName}
      </Text>
      {subtitle ? <Text className="text-center text-[13px] text-muted">{subtitle}</Text> : null}

      <Tappable
        onPress={onReview}
        className="mt-6 flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-4 py-2.5"
        accessibilityRole="button"
        scale={0.97}
      >
        <Text className="text-[15px] font-semibold text-foreground">Review</Text>
        <Icon name="chevronRight" size={11} color="muted" />
      </Tappable>

      <View className="mt-8 gap-2">
        <KeptLine kept={kept} onPress={onKept} />
        <View className="flex-row items-center justify-center gap-1.5">
          <Icon name="sync" size={11} color="muted" />
          <Text className="text-[13px] text-muted">New files sync automatically</Text>
        </View>
      </View>

      {warnings.map((warning) => (
        <View
          key={warning}
          className="mt-4 flex-row items-center gap-2 rounded-2xl bg-surface-secondary px-4 py-2.5"
        >
          <Icon name="warning" size={12} color="warning" />
          <Text className="flex-1 text-[12px] text-muted">{warning}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// ---- categories ----

function Overview({
  summaries,
  kept,
  onKept,
  onOpen,
  onToggleCategory,
  bottomSpace,
}: {
  summaries: CategorySummary[];
  kept: Kept;
  onKept: (which: "waiting" | "keys") => void;
  onOpen: (id: CategoryId) => void;
  onToggleCategory: (summary: CategorySummary) => void;
  bottomSpace: number;
}) {
  const main = summaries.filter((s) => s.category.id !== "solution" && s.pickable.length);
  return (
    <ScrollView
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingBottom: bottomSpace }}
    >
      <Text className="mb-4 mt-2 text-[28px] font-bold tracking-tight text-foreground">Review</Text>
      {main.length ? (
        <View className="overflow-hidden rounded-3xl border border-separator bg-surface">
          {main.map((summary, index) => (
            <CategoryRow
              key={summary.category.id}
              summary={summary}
              onOpen={() => onOpen(summary.category.id)}
              onToggle={() => onToggleCategory(summary)}
              last={index === main.length - 1}
            />
          ))}
        </View>
      ) : (
        <View className="items-center gap-2 rounded-3xl bg-surface-secondary px-6 py-8">
          <Icon name="checkCircle" size={26} color="success" />
          <Text className="text-[17px] font-semibold text-foreground">Everything is in Nudge</Text>
        </View>
      )}
      <View className="mt-5">
        <KeptLine kept={kept} onPress={onKept} />
      </View>
    </ScrollView>
  );
}

function CategoryRow({
  summary,
  onOpen,
  onToggle,
  last,
}: {
  summary: CategorySummary;
  onOpen: () => void;
  onToggle: () => void;
  last: boolean;
}) {
  const { category, pickable, picked } = summary;
  const on = picked > 0;
  const count = picked === pickable.length ? `${picked}` : `${picked}/${pickable.length}`;
  return (
    <View
      className={`flex-row items-center gap-3 pl-3.5 pr-3 ${last ? "" : "border-b border-separator"}`}
    >
      <Tappable
        onPress={onOpen}
        scale={0.98}
        className="flex-1 flex-row items-center gap-3 py-3"
        accessibilityRole="button"
        accessibilityLabel={`${category.title}, ${count}, ${category.chip}. Open to look through them`}
      >
        <ToneTile tone={category.tone} icon={category.icon} size={34} />
        <Text className="flex-shrink text-[16px] font-semibold text-foreground" numberOfLines={1}>
          {category.title}
        </Text>
        <View className={`rounded-full px-2 py-0.5 ${TONE[category.tone].bg}`}>
          <Text className={`text-[11px] font-semibold ${TONE[category.tone].text}`}>
            {category.chip}
          </Text>
        </View>
        <View className="flex-1" />
        <Text className={`text-[15px] font-medium ${on ? "text-foreground" : "text-muted"}`}>
          {count}
        </Text>
      </Tappable>
      <Switch
        isSelected={on}
        onSelectedChange={() => {
          haptics.tap();
          onToggle();
        }}
        accessibilityLabel={`Import ${category.title}`}
      />
    </View>
  );
}

// ---- one category, as a grid ----

function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const placeholderColor = useCSSVariable("--field-placeholder");
  return (
    <View className="flex-row items-center gap-2 rounded-xl bg-surface-secondary px-3.5">
      <Icon name="search" size={14} color="muted" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={typeof placeholderColor === "string" ? placeholderColor : undefined}
        className="h-11 flex-1 text-[15px] text-foreground"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
    </View>
  );
}

const COLUMNS = 2;
const GAP = 14;

function CategoryGrid({
  summary,
  selection,
  onChange,
  onOpen,
  bottomSpace,
}: {
  summary: CategorySummary | undefined;
  selection: CanvasSelection;
  onChange: (next: CanvasSelection) => void;
  onOpen: (item: CanvasItem) => void;
  bottomSpace: number;
}) {
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  if (!summary) return null;
  const tile = Math.floor((width - 40 - GAP * (COLUMNS - 1)) / COLUMNS);
  const { category } = summary;
  const shown = summary.items.filter((item) => matches(item, query, selection.tags));
  const shownPickable = shown
    .filter((item) => isPickable(item, selection.tags))
    .map((item) => item.key);
  const allOn = shownPickable.length > 0 && shownPickable.every((key) => selection.keys.has(key));
  return (
    <FlatList
      data={shown}
      key={`grid-${COLUMNS}`}
      numColumns={COLUMNS}
      keyExtractor={(item) => item.key}
      columnWrapperStyle={{ gap: GAP }}
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingBottom: bottomSpace, gap: 20 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View className="gap-4 pb-1">
          <View className="mt-2 flex-row items-center gap-2.5">
            <Text
              className="flex-shrink text-[28px] font-bold tracking-tight text-foreground"
              numberOfLines={1}
            >
              {category.title}
            </Text>
            <View className={`rounded-full px-2.5 py-1 ${TONE[category.tone].bg}`}>
              <Text className={`text-[12px] font-semibold ${TONE[category.tone].text}`}>
                {category.chip}
              </Text>
            </View>
            <View className="flex-1" />
            {shownPickable.length ? (
              <Tappable
                onPress={() => onChange(toggleAll(selection, shownPickable))}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text className="text-[15px] font-semibold text-accent">
                  {allOn ? "None" : "All"}
                </Text>
              </Tappable>
            ) : null}
          </View>
          {summary.items.length > 9 ? (
            <SearchField value={query} onChange={setQuery} placeholder="Search" />
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <ItemTile
          item={item}
          tag={tagOf(item, selection.tags)}
          width={tile}
          pickable={isPickable(item, selection.tags)}
          picked={selection.keys.has(item.key)}
          onToggle={() => onChange(toggle(selection, item.key))}
          onOpen={() => onOpen(item)}
        />
      )}
      ListEmptyComponent={
        <Text className="py-10 text-center text-[15px] text-muted">
          {query ? `Nothing matches “${query.trim()}”.` : "Nothing here."}
        </Text>
      }
    />
  );
}

// ---- browse everything ----

function Browse({
  items,
  onlyWaiting,
  modules,
  selection,
  onChange,
  onOpen,
  bottomSpace,
}: {
  items: CanvasItem[];
  onlyWaiting: boolean;
  modules: { id: string; name: string; published: boolean; itemKeys: string[] }[];
  selection: CanvasSelection;
  onChange: (next: CanvasSelection) => void;
  onOpen: (item: CanvasItem) => void;
  bottomSpace: number;
}) {
  const [grouping, setGrouping] = useState<Grouping>(modules.length ? "module" : "folder");
  const [query, setQuery] = useState("");
  const shown = items.filter((item) => matches(item, query, selection.tags));
  const sections = groupItems(shown, grouping, modules, selection.tags).map((group) => ({
    key: group.key,
    title: group.title,
    data: group.items,
    pickable: group.items
      .filter((item) => isPickable(item, selection.tags))
      .map((item) => item.key),
  }));
  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.key}
      stickySectionHeadersEnabled
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View className="gap-3 pb-2">
          <Text className="mt-2 text-[28px] font-bold tracking-tight text-foreground">
            {onlyWaiting ? "Not published yet" : "All items"}
          </Text>
          {onlyWaiting ? (
            <Text className="text-[14px] text-muted">Comes in when you publish it.</Text>
          ) : null}
          <SearchField value={query} onChange={setQuery} placeholder="Search" />
          {modules.length ? (
            <Segmented
              value={grouping}
              onChange={(value) => {
                haptics.tap();
                setGrouping(value);
              }}
              options={[
                { value: "module", label: "By week" },
                { value: "folder", label: "By folder" },
              ]}
            />
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => {
        const allOn =
          section.pickable.length > 0 && section.pickable.every((key) => selection.keys.has(key));
        return (
          <View className="flex-row items-center justify-between bg-background pb-1 pt-4">
            <Text className="flex-1 text-[15px] font-bold text-foreground" numberOfLines={1}>
              {section.title}
            </Text>
            {section.pickable.length ? (
              <Tappable
                onPress={() => onChange(toggleAll(selection, section.pickable))}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text className="text-[14px] font-semibold text-accent">
                  {allOn ? "None" : "All"}
                </Text>
              </Tappable>
            ) : null}
          </View>
        );
      }}
      renderItem={({ item, index, section }) => (
        <ItemRow
          item={item}
          tag={tagOf(item, selection.tags)}
          pickable={isPickable(item, selection.tags)}
          picked={selection.keys.has(item.key)}
          onToggle={() => onChange(toggle(selection, item.key))}
          onOpen={() => onOpen(item)}
          showTag
          last={index === section.data.length - 1}
        />
      )}
      ListEmptyComponent={
        <Text className="py-10 text-center text-[15px] text-muted">
          {query ? `Nothing matches “${query.trim()}”.` : "Nothing here."}
        </Text>
      }
    />
  );
}
