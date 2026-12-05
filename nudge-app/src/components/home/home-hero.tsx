import { Text, View } from "react-native";
import Animated, { type SharedValue } from "react-native-reanimated";

import type { AvatarAccessory, AvatarState } from "@/components/brand/nudge-avatar";
import { PetAxolotl, useAxolotlLook } from "@/components/brand/pet-axolotl";
import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import type { HomeMood } from "@/lib/axolotl-mood";
import { enterUp } from "@/lib/motion";

/**
 * The top of Home: a title, an optional subtitle under it (up to two lines, then "…"), a caption
 * line, and the axolotl beside them with one line to say. When something
 * needs you (flagged answers or no files for a teacher, work due today for a student) the line
 * turns pink; tapping it goes there. Otherwise it's a calm word on how things are.
 */
export function HomeHero({
  title,
  subtitle,
  caption,
  mood,
  state,
  accessory,
  stretch,
  swimKey,
  onBubble,
}: {
  title: string;
  /** Wraps once, then ends in "…". */
  subtitle?: string;
  caption: string;
  mood: HomeMood;
  /** The axolotl's state, when it differs from the mood's (refreshing, celebrating). */
  state?: AvatarState;
  accessory: AvatarAccessory | null;
  stretch?: SharedValue<number>;
  swimKey: string;
  onBubble?: () => void;
}) {
  const { look, handlers, anchor } = useAxolotlLook();
  const alert = mood.tone === "alert";

  return (
    <Animated.View
      entering={enterUp()}
      {...handlers}
      className="overflow-hidden bg-mint-soft px-5 pb-5 pt-3"
      style={{ borderRadius: 32, borderCurve: "continuous" }}
    >
      <View className="flex-row items-center gap-1">
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
          <Text
            className="text-[32px] font-bold tracking-tight text-mint-foreground"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              className="mt-0.5 text-[15px] font-semibold text-mint-foreground"
              numberOfLines={2}
            >
              {subtitle}
            </Text>
          ) : null}
          <Text className="mt-0.5 text-[14px] text-mint-foreground/75" numberOfLines={1}>
            {caption}
          </Text>
        </View>
        {/* The drawing keeps room above the cap for the hop and the thought cloud, which rises
            near its top edge while it thinks; the card leaves that room clear. */}
        <View style={{ flexShrink: 0 }}>
          <PetAxolotl
            size={148}
            state={state ?? mood.state}
            accessory={accessory}
            look={look}
            stretch={stretch}
            swimKey={swimKey}
            anchor={anchor}
          />
        </View>
      </View>

      <Tappable
        onPress={onBubble}
        disabled={!onBubble}
        scale={0.98}
        accessibilityRole={onBubble ? "button" : "text"}
        accessibilityLabel={mood.text}
        className={`mt-1 flex-row items-center gap-2 rounded-full px-4 py-3 ${
          alert ? "bg-blush" : "bg-background"
        }`}
        style={{ borderCurve: "continuous" }}
      >
        {/* The bubble's tail, pointing up at the axolotl. */}
        <View
          className={alert ? "bg-blush" : "bg-background"}
          style={{
            position: "absolute",
            right: 66,
            top: -6,
            width: 14,
            height: 14,
            borderRadius: 3,
            transform: [{ rotate: "45deg" }],
          }}
        />
        {alert ? (
          <Icon
            name={mood.action === "add" ? "plus" : mood.action === "start" ? "clock" : "flagFilled"}
            size={14}
            color="blush-foreground"
          />
        ) : null}
        <Text
          className={`text-[15px] font-semibold ${alert ? "text-blush-foreground" : "text-foreground"}`}
          style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}
          numberOfLines={1}
        >
          {mood.text}
        </Text>
        {onBubble ? (
          <Icon name="chevronRight" size={12} color={alert ? "blush-foreground" : "muted"} />
        ) : null}
      </Tappable>
    </Animated.View>
  );
}
