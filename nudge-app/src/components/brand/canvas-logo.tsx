/** The Canvas LMS mark, for anything that brings in course content from Canvas. */
import { Image } from "expo-image";
import { View } from "react-native";

export const CANVAS_MARK = require("../../../assets/images/canvas/canvas-mark.png");
export const CANVAS_LOGO = require("../../../assets/images/canvas/canvas-logo.png");

/** The round mark on a soft tile, sized like the app's other row icons. */
export function CanvasTile({ size = 44, radius = 14 }: { size?: number; radius?: number }) {
  return (
    <View
      className="items-center justify-center border border-separator bg-white"
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <Image
        source={CANVAS_MARK}
        style={{ width: size * 0.56, height: size * 0.56 }}
        contentFit="contain"
      />
    </View>
  );
}

export function CanvasMark({ size = 24 }: { size?: number }) {
  return (
    <Image
      source={CANVAS_MARK}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityLabel="Canvas"
    />
  );
}
