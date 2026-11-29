import type { CanvasItem, CanvasItemTag } from "@api";
import { BottomSheet, Switch } from "heroui-native";
import { Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  displayName,
  itemMeta,
  itemStatus,
  openPreview,
  Thumb,
  TONE,
} from "@/components/course/canvas-items";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { CATEGORY_BY_ID, categoryOf, TAG_LABEL, TAG_ORDER } from "@/lib/canvas-import";
import { haptics } from "@/lib/haptics";

/**
 * Tap any item to open this: a big look at it, whether it comes in, and what it is. Types
 * are a row of chips; only the chosen one explains how Nudge helps, in one line.
 */
export function CanvasItemSheet({
  item,
  tag,
  pickable,
  picked,
  onClose,
  onToggle,
  onPickTag,
}: {
  item: CanvasItem | null;
  tag: CanvasItemTag | null;
  pickable: boolean;
  picked: boolean;
  onClose: () => void;
  onToggle: () => void;
  onPickTag: (tag: CanvasItemTag) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const inner = width - 24 - 40; // sheet margin and padding
  const imported = item?.status === "imported";
  const category = tag ? CATEGORY_BY_ID[categoryOf(tag)] : null;
  const status = item && tag ? itemStatus(item, tag) : null;

  return (
    <BottomSheet isOpen={!!item} onOpenChange={(open) => !open && onClose()}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          detached
          bottomInset={insets.bottom + 10}
          className="mx-3"
          backgroundClassName="rounded-[30px]"
        >
          {item && tag && category ? (
            <View className="gap-5 px-1 pb-1">
              {/* Look at it */}
              <View>
                <Thumb
                  item={item}
                  tag={tag}
                  width={inner}
                  height={Math.round(inner * 0.56)}
                  rounded="rounded-2xl"
                  onPress={item.previewPath ? () => openPreview(item) : undefined}
                />
                {item.previewPath ? (
                  <View
                    pointerEvents="none"
                    className="absolute bottom-2.5 right-2.5 flex-row items-center gap-1 rounded-full bg-black/60 px-2.5 py-1"
                  >
                    <Icon name="search" size={10} color="#fff" />
                    <Text className="text-[12px] font-semibold text-white">Open</Text>
                  </View>
                ) : null}
              </View>

              <View className="gap-0.5">
                <Text
                  className="text-[18px] font-semibold leading-[23px] text-foreground"
                  numberOfLines={2}
                >
                  {displayName(item.name)}
                </Text>
                <Text className="text-[13px] text-muted" numberOfLines={1}>
                  {[itemMeta(item), status?.text].filter(Boolean).join(" · ")}
                </Text>
              </View>

              {/* Bring it in or not */}
              {pickable ? (
                <View className="flex-row items-center justify-between rounded-2xl bg-surface-secondary px-4 py-3">
                  <Text className="text-[16px] font-semibold text-foreground">Import</Text>
                  <Switch
                    isSelected={picked}
                    onSelectedChange={() => {
                      haptics.tap();
                      onToggle();
                    }}
                    accessibilityLabel={`Import ${item.name}`}
                  />
                </View>
              ) : null}

              {/* What it is */}
              {imported ? null : (
                <View className="gap-2.5">
                  <Text className="text-[13px] font-medium text-muted">Type</Text>
                  <View className="flex-row flex-wrap gap-2">
                    {TAG_ORDER.map((option) => {
                      const tone = TONE[CATEGORY_BY_ID[categoryOf(option)].tone];
                      const selected = option === tag;
                      return (
                        <Tappable
                          key={option}
                          onPress={() => {
                            haptics.tap();
                            onPickTag(option);
                          }}
                          haptic="none"
                          scale={0.95}
                          className={`rounded-full px-3 py-1.5 ${selected ? tone.bg : "bg-surface-secondary"}`}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          accessibilityLabel={TAG_LABEL[option]}
                        >
                          <Text
                            className={`text-[14px] font-semibold ${selected ? tone.text : "text-foreground"}`}
                          >
                            {TAG_LABEL[option]}
                          </Text>
                        </Tappable>
                      );
                    })}
                  </View>
                  <View className="flex-row items-center gap-2 pt-0.5">
                    <View className={`rounded-full px-2 py-0.5 ${TONE[category.tone].bg}`}>
                      <Text className={`text-[11px] font-semibold ${TONE[category.tone].text}`}>
                        {category.chip}
                      </Text>
                    </View>
                    <Text className="flex-1 text-[13px] text-muted" numberOfLines={2}>
                      {`Nudge ${category.help.charAt(0).toLowerCase()}${category.help.slice(1)}`}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          ) : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
