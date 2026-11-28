import type { MaterialKind } from "@api";
import { BottomSheet } from "heroui-native";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { KIND_DETAIL, KIND_ICON, KIND_LABEL, KIND_ORDER } from "@/lib/materials";

/** Pick what a course file is. The kind decides what Nudge may do with it (issue #71). */
export function KindSheet({
  fileName,
  current,
  onChoose,
  onClose,
}: {
  fileName: string | null; // the sheet is open while this is set
  current?: MaterialKind;
  onChoose: (kind: MaterialKind) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <BottomSheet isOpen={fileName !== null} onOpenChange={(open) => !open && onClose()}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          detached
          bottomInset={insets.bottom + 10}
          className="mx-3"
          backgroundClassName="rounded-[30px]"
        >
          <Text className="px-2 pb-2 text-[13px] text-muted" numberOfLines={1}>
            {fileName}
          </Text>
          <ScrollView style={{ maxHeight: 520 }}>
            <View className="gap-1 pb-2">
              {KIND_ORDER.map((kind) => (
                <Tappable
                  key={kind}
                  onPress={() => {
                    onChoose(kind);
                    onClose();
                  }}
                  className="flex-row items-center gap-4 rounded-2xl px-2 py-2.5"
                  accessibilityRole="button"
                  accessibilityLabel={KIND_LABEL[kind]}
                  accessibilityState={{ selected: kind === current }}
                  scale={0.98}
                >
                  <View className="h-10 w-10 items-center justify-center rounded-2xl bg-mint-soft">
                    <Icon name={KIND_ICON[kind]} size={17} color="mint-foreground" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[16px] font-semibold text-foreground">
                      {KIND_LABEL[kind]}
                    </Text>
                    <Text className="text-[13px] text-muted">{KIND_DETAIL[kind]}</Text>
                  </View>
                  {kind === current ? <Icon name="check" size={15} color="accent" /> : null}
                </Tappable>
              ))}
            </View>
          </ScrollView>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
