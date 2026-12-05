/**
 * A soft glow of the course's colour at the top of the chat, behind the header, so you can tell
 * which course you're in at a glance. It fades out before the messages start.
 */
import { useWindowDimensions, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { useChatLook } from "./chat-course";

export function CourseGlow({ height = 300 }: { height?: number }) {
  const { width } = useWindowDimensions();
  const { palette, dark } = useChatLook();
  const strength = dark ? 0.55 : 0.6;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="20%" rx="70%" ry="80%">
            <Stop offset="0" stopColor={palette.glow} stopOpacity={strength} />
            <Stop offset="0.55" stopColor={palette.glow} stopOpacity={strength * 0.35} />
            <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="accent" cx="85%" cy="10%" rx="40%" ry="45%">
            <Stop offset="0" stopColor={palette.strong} stopOpacity={dark ? 0.35 : 0.25} />
            <Stop offset="1" stopColor={palette.strong} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse
          cx={width / 2}
          cy={height * 0.2}
          rx={width * 0.85}
          ry={height * 0.8}
          fill="url(#glow)"
        />
        <Ellipse
          cx={width * 0.85}
          cy={height * 0.1}
          rx={width * 0.45}
          ry={height * 0.45}
          fill="url(#accent)"
        />
      </Svg>
    </View>
  );
}
