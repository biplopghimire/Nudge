import type { Material } from "@api";
import { Image } from "expo-image";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { API_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";
import { materialName } from "@/lib/material-folders";
import { KIND_ICON } from "@/lib/materials";

/** A file in an open folder: its first page and its name. Tap to open its card. */
export function MaterialTile({
  material,
  width,
  onOpen,
}: {
  material: Material;
  width: number;
  onOpen: () => void;
}) {
  const height = Math.round(width * 0.72);
  const processing = material.status === "processing";
  const failed = material.status === "failed";
  return (
    <Tappable
      onPress={() => {
        haptics.tap();
        onOpen();
      }}
      onLongPress={onOpen}
      haptic="none"
      scale={0.97}
      style={{ width }}
      accessibilityRole="button"
      accessibilityLabel={materialName(material.title)}
      accessibilityHint="Opens it to look at or change how Nudge helps"
    >
      <View
        className="overflow-hidden rounded-xl border border-separator bg-white"
        style={{ width, height }}
      >
        {/* what shows until the picture arrives, and for files without one */}
        <View className="absolute inset-0 items-center justify-center">
          <Icon name={KIND_ICON[material.kind]} size={Math.max(18, width / 6)} color="muted" />
        </View>
        {material.thumbnailPath ? (
          <Image
            source={{
              uri: `${API_URL}${material.thumbnailPath}`,
              cacheKey: `material-${material.id}`,
            }}
            style={{ width, height }}
            contentFit="cover"
            contentPosition="top"
            transition={150}
            cachePolicy="memory-disk"
            recyclingKey={material.id}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>
      <Text
        className="mt-2 text-[13px] font-medium leading-[17px] text-foreground"
        numberOfLines={2}
      >
        {materialName(material.title)}
      </Text>
      {processing || failed ? (
        <Text
          className={`mt-0.5 text-[11px] ${failed ? "text-danger" : "text-muted"}`}
          numberOfLines={1}
        >
          {failed ? "Couldn't read" : `Reading · ${material.progress}%`}
        </Text>
      ) : null}
    </Tappable>
  );
}
