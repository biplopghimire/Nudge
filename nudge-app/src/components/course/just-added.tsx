/**
 * "Just added", at the top of a course's materials: every file the teacher just added, so
 * nothing disappears into a folder unseen. Each one shows its first page and where it is:
 * uploading, being read (with progress), couldn't be read, or which folder it went into.
 */
import type { Material } from "@api";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Spinner } from "heroui-native";
import { useState } from "react";
import { type NativeScrollEvent, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInRight, LinearTransition } from "react-native-reanimated";
import { useCSSVariable } from "uniwind";

import { TONE } from "@/components/course/canvas-items";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { API_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";
import {
  FOLDER_BY_ID,
  folderOf,
  type FolderId,
  materialName,
  recentHeadline,
  summarizeRecent,
} from "@/lib/material-folders";
import { KIND_ICON } from "@/lib/materials";

export type LocalUpload = { key: string; name: string; uri: string; type: string };

const TILE = 116;
const PICTURE = Math.round(TILE * 0.72);
const MAX_TILES = 12;
const EDGE = 32; // the row fades out at the card's sides, so a cut tile never ends on a hard line

/** A soft edge in the card's colour over one side of the row. */
function EdgeFade({ side, color }: { side: "left" | "right"; color: string }) {
  const clear = `${color}00`;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={side === "left" ? [color, color, clear] : [clear, color, color]}
      locations={side === "left" ? [0, 0.3, 1] : [0, 0.7, 1]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={{ position: "absolute", top: 0, bottom: 0, [side]: 0, width: EDGE }}
    />
  );
}

function Picture({
  uri,
  cacheKey,
  icon,
}: {
  uri?: string | null;
  cacheKey?: string;
  icon: Parameters<typeof Icon>[0]["name"];
}) {
  return (
    <View
      className="overflow-hidden rounded-xl border border-separator bg-white"
      style={{ width: TILE, height: PICTURE }}
    >
      <View className="absolute inset-0 items-center justify-center">
        <Icon name={icon} size={20} color="muted" />
      </View>
      {uri ? (
        <Image
          source={cacheKey ? { uri, cacheKey } : { uri }}
          style={{ width: TILE, height: PICTURE }}
          contentFit="cover"
          contentPosition="top"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
}

function UploadingTile({ upload }: { upload: LocalUpload }) {
  return (
    <Animated.View entering={FadeInRight.springify()} style={{ width: TILE }} className="gap-1.5">
      <View className="opacity-70">
        <Picture
          uri={upload.type.startsWith("image/") ? upload.uri : null}
          icon={upload.type.startsWith("image/") ? "photo" : "file"}
        />
      </View>
      <Text className="text-[12px] font-medium leading-[15px] text-foreground" numberOfLines={2}>
        {materialName(upload.name)}
      </Text>
      <View className="flex-row items-center gap-1.5">
        <Spinner size="sm" />
        <Text className="text-[11px] text-muted">Uploading…</Text>
      </View>
    </Animated.View>
  );
}

function RecentTile({
  material,
  onOpen,
  onOpenFolder,
}: {
  material: Material;
  onOpen: () => void;
  onOpenFolder: (folder: FolderId) => void;
}) {
  const folder = FOLDER_BY_ID[folderOf(material)];
  const tone = TONE[folder.level];
  return (
    <Animated.View
      entering={FadeInRight.springify()}
      layout={LinearTransition}
      style={{ width: TILE }}
    >
      <Tappable
        onPress={() => {
          haptics.tap();
          onOpen();
        }}
        haptic="none"
        scale={0.97}
        className="gap-1.5"
        accessibilityRole="button"
        accessibilityLabel={`${materialName(material.title)}, ${
          material.status === "ready"
            ? `in ${folder.title}`
            : material.status === "failed"
              ? "couldn't be read"
              : "being read"
        }`}
      >
        <Picture
          uri={material.thumbnailPath ? `${API_URL}${material.thumbnailPath}` : null}
          cacheKey={`material-${material.id}`}
          icon={KIND_ICON[material.kind]}
        />
        <Text className="text-[12px] font-medium leading-[15px] text-foreground" numberOfLines={2}>
          {materialName(material.title)}
        </Text>
      </Tappable>
      <View className="mt-1.5">
        {material.status === "processing" ? (
          <View className="gap-1">
            <View className="h-1 overflow-hidden rounded-full bg-surface-tertiary">
              <View
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.max(material.progress, 4)}%` }}
              />
            </View>
            <Text className="text-[11px] text-muted" style={{ fontVariant: ["tabular-nums"] }}>
              {`Reading ${material.progress}%`}
            </Text>
          </View>
        ) : material.status === "failed" ? (
          <Tappable
            onPress={onOpen}
            hitSlop={6}
            className="flex-row items-center gap-1"
            accessibilityRole="button"
          >
            <Icon name="warning" size={10} color="danger" />
            <Text className="shrink text-[11px] font-medium text-danger" numberOfLines={1}>
              {"Couldn't read · Retry"}
            </Text>
          </Tappable>
        ) : (
          <Animated.View entering={FadeIn}>
            <Tappable
              onPress={() => {
                haptics.tap();
                onOpenFolder(folder.id);
              }}
              hitSlop={6}
              className={`max-w-full flex-row items-center gap-1 self-start rounded-full px-2 py-0.5 ${tone.bg}`}
              accessibilityRole="button"
              accessibilityLabel={`Open ${folder.title}`}
            >
              <Icon name="check" size={9} color={tone.fg} />
              <Text className={`shrink text-[11px] font-semibold ${tone.text}`} numberOfLines={1}>
                {folder.title}
              </Text>
            </Tappable>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}

export function JustAdded({
  recent,
  uploads,
  onOpen,
  onOpenFolder,
  onDone,
}: {
  recent: Material[];
  uploads: LocalUpload[];
  onOpen: (material: Material) => void;
  onOpenFolder: (folder: FolderId) => void;
  onDone: () => void;
}) {
  const card = useCSSVariable("--surface-secondary");
  // fade a side only while there's more to scroll that way, so the first and last tiles rest clear
  const [edges, setEdges] = useState({ left: false, right: false });
  const [rowWidth, setRowWidth] = useState(0);
  const measure = (x: number, viewWidth: number, contentWidth: number) => {
    const left = x > 1;
    const right = x + viewWidth < contentWidth - 1;
    if (left !== edges.left || right !== edges.right) setEdges({ left, right });
  };
  if (!recent.length && !uploads.length) return null;
  const fade = typeof card === "string" && /^#[0-9a-f]{6}$/i.test(card) ? card : null;
  const summary = summarizeRecent(recent, uploads.length);
  const busy = summary.reading > 0;
  const shown = recent.slice(0, Math.max(0, MAX_TILES - uploads.length));
  const more = recent.length - shown.length;
  return (
    <Animated.View
      entering={FadeIn}
      layout={LinearTransition}
      className="mb-4 overflow-hidden rounded-3xl bg-surface-secondary pb-4 pt-3.5"
    >
      <View className="flex-row items-center gap-2 px-4">
        <View className="flex-1">
          <Text className="text-[15px] font-semibold text-foreground">Just added</Text>
          <Text className={`text-[13px] ${summary.failed && !busy ? "text-danger" : "text-muted"}`}>
            {recentHeadline(summary, uploads.length)}
          </Text>
        </View>
        {busy ? (
          <Text
            className="text-[14px] font-semibold text-accent"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {`${summary.percent}%`}
          </Text>
        ) : (
          <Tappable
            onPress={onDone}
            hitSlop={8}
            className="rounded-full bg-background px-3 py-1.5"
            accessibilityRole="button"
          >
            <Text className="text-[14px] font-semibold text-accent">Done</Text>
          </Tappable>
        )}
      </View>
      {busy ? (
        <View className="mx-4 mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-tertiary">
          <View
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.max(summary.percent, 3)}%` }}
          />
        </View>
      ) : null}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent: e }: { nativeEvent: NativeScrollEvent }) =>
            measure(e.contentOffset.x, e.layoutMeasurement.width, e.contentSize.width)
          }
          onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
          onContentSizeChange={(width) => measure(0, rowWidth, width)}
          contentContainerClassName="gap-3 px-4 pt-3.5"
          accessibilityLabel="Files just added"
        >
          {uploads.map((upload) => (
            <UploadingTile key={upload.key} upload={upload} />
          ))}
          {shown.map((material) => (
            <RecentTile
              key={material.id}
              material={material}
              onOpen={() => onOpen(material)}
              onOpenFolder={onOpenFolder}
            />
          ))}
          {more > 0 ? (
            <View
              style={{ width: TILE, height: PICTURE }}
              className="items-center justify-center rounded-xl border border-dashed border-separator"
            >
              <Text className="text-[15px] font-semibold text-muted">{`+${more} more`}</Text>
            </View>
          ) : null}
        </ScrollView>
        {fade ? (
          <>
            {edges.left ? <EdgeFade side="left" color={fade} /> : null}
            {edges.right ? <EdgeFade side="right" color={fade} /> : null}
          </>
        ) : null}
      </View>
    </Animated.View>
  );
}
