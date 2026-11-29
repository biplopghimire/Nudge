import type { HelpLevel, Material } from "@api";
import { BottomSheet } from "heroui-native";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ToneTile } from "@/components/course/canvas-items";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { HELP_LEVELS } from "@/lib/help-levels";

/** Choose how Nudge helps with one course file. */
export function HelpLevelSheet({
  material,
  onClose,
  onPick,
}: {
  material: Material | null;
  onClose: () => void;
  onPick: (level: HelpLevel) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <BottomSheet isOpen={!!material} onOpenChange={(open) => !open && onClose()}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content detached bottomInset={insets.bottom + 10} className="mx-3" backgroundClassName="rounded-[30px]">
          <Text className="px-1 text-[13px] font-medium text-muted">How should Nudge help with</Text>
          <Text className="mb-2 px-1 text-[17px] font-semibold text-foreground" numberOfLines={1}>
            {material?.title}
          </Text>
          {HELP_LEVELS.map((option) => {
            const selected = option.level === material?.helpLevel;
            return (
              <Tappable
                key={option.level}
                onPress={() => {
                  onPick(option.level);
                  onClose();
                }}
                scale={0.98}
                className={`flex-row items-center gap-3 rounded-2xl px-2 py-2.5 ${selected ? "bg-surface-secondary" : ""}`}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${option.title}: ${option.help}`}
              >
                <ToneTile tone={option.level} icon={option.icon} size={36} />
                <View className="flex-1">
                  <Text className="text-[15px] font-semibold text-foreground">{option.title}</Text>
                  <Text className="text-[12px] text-muted">{option.help}</Text>
                </View>
                {selected ? <Icon name="check" size={14} color="accent" /> : null}
              </Tappable>
            );
          })}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
