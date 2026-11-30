/** Pieces of the Canvas import screen: thumbnails, item rows and category tiles. */
import type { CanvasItem, CanvasItemTag } from "@api";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Text, View } from "react-native";

import { Icon, type IconName } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { CATEGORY_BY_ID, categoryOf, folderLabel, type Tone } from "@/lib/canvas-import";
import { API_URL } from "@/lib/config";
import { fileSize } from "@/lib/format";
import { haptics } from "@/lib/haptics";

/** Background and foreground for each way Nudge helps, so a glance tells them apart. */
export const TONE: Record<Tone, { bg: string; fg: string; text: string }> = {
  info: { bg: "bg-mint-soft", fg: "mint-foreground", text: "text-mint-foreground" },
  learning: { bg: "bg-accent/10", fg: "accent", text: "text-accent" },
  practice: { bg: "bg-warning/15", fg: "warning", text: "text-warning" },
  assessment: { bg: "bg-danger/10", fg: "danger", text: "text-danger" },
  solution: { bg: "bg-foreground/10", fg: "foreground", text: "text-foreground" },
};

export const toneOf = (tag: CanvasItemTag) => CATEGORY_BY_ID[categoryOf(tag)].tone;

export function ToneTile({ tone, icon, size = 40 }: { tone: Tone; icon: IconName; size?: number }) {
  return (
    <View
      className={`items-center justify-center ${TONE[tone].bg}`}
      style={{ width: size, height: size, borderRadius: size * 0.3 }}
    >
      <Icon name={icon} size={size * 0.4} color={TONE[tone].fg} />
    </View>
  );
}

export async function openPreview(item: CanvasItem) {
  if (!item.previewPath) return;
  haptics.tap();
  await WebBrowser.openBrowserAsync(`${API_URL}${item.previewPath}`, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

/**
 * What the item looks like: the first page of a PDF or the photo itself, or for pages and
 * assignments a little sheet with the start of their text. Tap it to open the whole thing.
 */
export function Thumb({
  item,
  tag,
  width = 60,
  height: fixedHeight,
  onPress,
  onLongPress,
  rounded = "rounded-lg",
}: {
  item: CanvasItem;
  tag: CanvasItemTag;
  width?: number;
  height?: number; // fill this box instead of following the picture's shape
  onPress?: () => void;
  onLongPress?: () => void;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(0.78); // width / height; a portrait page until the picture loads
  const height =
    fixedHeight ?? Math.round(Math.min(Math.max(width / ratio, width * 0.6), width * 1.35));
  const tone = toneOf(tag);
  const frame = `overflow-hidden ${rounded} border border-separator bg-white`;
  const text = Math.max(5.5, width / 11);
  let body;
  if (item.thumbnailPath && !failed) {
    body = (
      <Image
        source={{ uri: `${API_URL}${item.thumbnailPath}` }}
        style={{ width, height }}
        contentFit="cover"
        contentPosition="top"
        transition={150}
        cachePolicy="memory-disk"
        recyclingKey={item.key}
        onLoad={({ source }) =>
          !fixedHeight && source.width && source.height && setRatio(source.width / source.height)
        }
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
    );
  } else if (item.snippet) {
    body = (
      <View style={{ width, height, padding: width / 10 }}>
        <View className={`mb-1 h-1 rounded-full ${TONE[tone].bg}`} style={{ width: width * 0.4 }} />
        <Text
          style={{ fontSize: text, lineHeight: text * 1.3 }}
          className="text-muted"
          numberOfLines={Math.floor(height / (text * 1.3)) - 1}
        >
          {item.snippet}
        </Text>
      </View>
    );
  } else {
    body = (
      <View style={{ width, height }} className="items-center justify-center">
        <Icon
          name={item.kind === "assignment" ? "flag" : item.kind === "page" ? "doc" : "file"}
          size={Math.max(16, width / 4)}
          color="muted"
        />
      </View>
    );
  }
  return (
    <Tappable
      onPress={onPress ?? (() => openPreview(item))}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={!onPress && !item.previewPath}
      haptic="none"
      scale={0.95}
      className={frame}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Preview ${item.name}`}
    >
      {body}
    </Tappable>
  );
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dueDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** One line about where it is and what it is: "Lectures · 1.5 MB", "Due Mon, Oct 5", "Page". */
export function itemMeta(item: CanvasItem, showFolder = true): string {
  if (item.kind === "assignment")
    return item.dueAt ? `Due ${dueDate(item.dueAt)}` : "Assignment, no due date";
  if (item.kind === "page") return item.key === "syllabus" ? "Syllabus page" : "Canvas page";
  return [
    showFolder ? folderLabel(item.folder) : null,
    item.sizeBytes ? fileSize(item.sizeBytes) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Data_Visualization_S26.pdf" -> "Data Visualization S26": names as a person would write them. */
export const displayName = (name: string) =>
  name
    .replace(/\.(pdf|png|jpe?g|heic|webp)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** "In Nudge", "Opens Oct 5", "Not published", "Left out before", or nothing. */
export function itemStatus(item: CanvasItem, tag: CanvasItemTag) {
  if (item.status === "imported") return { icon: "check" as const, text: "In Nudge", warn: false };
  if (item.availability === "scheduled")
    return {
      icon: "clock" as const,
      text: item.availableFrom ? `Opens ${shortDate(item.availableFrom)}` : "Scheduled",
      warn: true,
    };
  if (item.availability === "unpublished" && tag !== "solution")
    return { icon: "eyeSlash" as const, text: "Not published", warn: false };
  return null;
}

/**
 * A tile in the grid: the item's first page, its name under it, and a tick in the corner.
 * Tap it to open its card (a big preview, include it or not, what it is); the tick picks it in one tap.
 */
export function ItemTile({
  item,
  tag,
  width,
  pickable,
  picked,
  onToggle,
  onOpen,
}: {
  item: CanvasItem;
  tag: CanvasItemTag;
  width: number;
  pickable: boolean;
  picked: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const status = itemStatus(item, tag);
  const dim = !pickable;
  const open = () => {
    haptics.tap();
    onOpen();
  };
  return (
    <View style={{ width }}>
      <View className={dim ? "opacity-50" : pickable && !picked ? "opacity-60" : ""}>
        <Thumb
          item={item}
          tag={tag}
          width={width}
          height={Math.round(width * 0.72)}
          rounded="rounded-xl"
          onPress={open}
          onLongPress={open}
        />
      </View>
      {pickable ? (
        <Tappable
          onPress={() => {
            haptics.tap();
            onToggle();
          }}
          haptic="none"
          hitSlop={10}
          className="absolute right-1.5 top-1.5"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: picked }}
          accessibilityLabel={`Import ${item.name}`}
        >
          <View
            className={`h-6 w-6 items-center justify-center rounded-full ${picked ? "bg-accent" : "border-[1.5px] border-white bg-black/25"}`}
          >
            {picked ? <Icon name="check" size={11} color="accent-foreground" /> : null}
          </View>
        </Tappable>
      ) : null}
      <Text
        className={`mt-2 text-[13px] font-medium leading-[17px] ${dim ? "text-muted" : "text-foreground"}`}
        numberOfLines={2}
      >
        {displayName(item.name)}
      </Text>
      {status ? (
        <View className="mt-0.5 flex-row items-center gap-1">
          <Icon name={status.icon} size={9} color={status.warn ? "warning" : "muted"} />
          <Text
            className={`text-[11px] ${status.warn ? "text-warning" : "text-muted"}`}
            numberOfLines={1}
          >
            {status.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * A row: thumbnail, name, where it is, and a tick. Tap the row to open its card; tap the tick
 * to pick it. Not-yet-published and already-imported items say so.
 */
export function ItemRow({
  item,
  tag,
  pickable,
  picked,
  onToggle,
  onOpen,
  showTag = false,
  last = false,
}: {
  item: CanvasItem;
  tag: CanvasItemTag;
  pickable: boolean;
  picked: boolean;
  onToggle: () => void;
  onOpen: () => void;
  showTag?: boolean;
  last?: boolean;
}) {
  const imported = item.status === "imported";
  const waiting = !pickable && !imported;
  const category = CATEGORY_BY_ID[categoryOf(tag)];
  const status = imported
    ? { icon: "check" as const, text: "In Nudge", tone: "text-muted" }
    : item.availability === "scheduled"
      ? {
          icon: "clock" as const,
          text: item.availableFrom ? `Opens ${shortDate(item.availableFrom)}` : "Scheduled",
          tone: "text-warning",
        }
      : item.availability === "unpublished" && tag !== "solution"
        ? { icon: "eyeSlash" as const, text: "Not published", tone: "text-muted" }
        : item.status === "skipped"
          ? { icon: "circle" as const, text: "Left out before", tone: "text-muted" }
          : null;
  return (
    <Tappable
      onPress={() => {
        haptics.tap();
        onOpen();
      }}
      haptic="none"
      scale={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${category.title}`}
      accessibilityHint="Opens it to preview or change what it is"
    >
      <View
        className={`flex-row items-center gap-3.5 py-2.5 ${last ? "" : "border-b border-separator"}`}
      >
        <View className={waiting || imported ? "opacity-55" : ""}>
          <Thumb
            item={item}
            tag={tag}
            onPress={() => {
              haptics.tap();
              onOpen();
            }}
          />
        </View>
        <View className="flex-1 gap-1">
          <Text
            className={`text-[15px] font-semibold leading-[19px] ${waiting ? "text-muted" : "text-foreground"}`}
            numberOfLines={2}
          >
            {item.name}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            {showTag ? (
              <View className={`rounded-full px-2 py-0.5 ${TONE[category.tone].bg}`}>
                <Text className={`text-[11px] font-semibold ${TONE[category.tone].text}`}>
                  {category.title}
                </Text>
              </View>
            ) : null}
            <Text className="text-[12px] text-muted" numberOfLines={1}>
              {itemMeta(item, !showTag)}
            </Text>
            {status ? (
              <View className="flex-row items-center gap-1">
                <Icon
                  name={status.icon}
                  size={10}
                  color={status.tone === "text-warning" ? "warning" : "muted"}
                />
                <Text className={`text-[12px] font-medium ${status.tone}`}>{status.text}</Text>
              </View>
            ) : null}
          </View>
        </View>
        {pickable ? (
          <Tappable
            onPress={() => {
              haptics.tap();
              onToggle();
            }}
            haptic="none"
            hitSlop={12}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked }}
            accessibilityLabel={`Import ${item.name}`}
          >
            <Icon
              name={picked ? "checkCircle" : "circle"}
              size={23}
              color={picked ? "accent" : "muted"}
            />
          </Tappable>
        ) : null}
      </View>
    </Tappable>
  );
}
