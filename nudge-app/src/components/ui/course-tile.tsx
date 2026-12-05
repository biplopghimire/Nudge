/** A rounded square in a course's colour with its department icon, faded, in the middle. */
import { View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { courseLook } from "@/lib/course-look";

export function CourseTile({ code, size = 64 }: { code: string; size?: number }) {
  const { icon, color } = courseLook(code);
  return (
    <View
      className="items-center justify-center overflow-hidden"
      style={{ width: size, height: size, borderRadius: size * 0.25, backgroundColor: color, borderCurve: "continuous" }}
    >
      <View style={{ opacity: 0.55 }}>
        <Icon name={icon} size={Math.round(size * 0.47)} color="#FFFFFF" weight="bold" />
      </View>
    </View>
  );
}
