/**
 * A code block in Nudge's reply: a frosted card with the course's colour down its edge, the
 * language at the top and a copy button. Long lines scroll sideways instead of wrapping.
 */
import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { haptics } from "@/lib/haptics";

import { useChatLook } from "./chat-course";

const COPIED_MS = 1500;

export function CodeCard({ code, language }: { code: string; language?: string }) {
  const { palette, dark } = useChatLook();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <View
      style={{
        marginBottom: 10,
        borderRadius: 16,
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor: dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)",
      }}
    >
      {/* the course's colour down the edge */}
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          backgroundColor: palette.strong,
        }}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: 16,
          paddingRight: 6,
          paddingTop: 6,
          backgroundColor: dark ? "rgba(255,255,255,0.03)" : palette.haze + "55",
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "600", color: palette.inkSoft }}>
          {language || "code"}
        </Text>
        <Tappable
          onPress={async () => {
            await Clipboard.setStringAsync(code);
            haptics.soft();
            setCopied(true);
          }}
          hitSlop={8}
          className="h-8 flex-row items-center gap-1 rounded-full px-2.5"
          accessibilityRole="button"
          accessibilityLabel={copied ? "Copied" : "Copy code"}
        >
          <Icon
            name={copied ? "check" : "copy"}
            size={12}
            color={palette.inkSoft}
            weight="medium"
          />
          <Text style={{ fontSize: 12, fontWeight: "600", color: palette.inkSoft }}>
            {copied ? "Copied" : "Copy"}
          </Text>
        </Tappable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          paddingLeft: 16,
          paddingRight: 14,
          paddingTop: 4,
          paddingBottom: 12,
        }}
      >
        <Text
          selectable
          style={{
            fontFamily: "Menlo",
            fontSize: 13,
            lineHeight: 19,
            color: dark ? "#ECEFF0" : "#14201F",
          }}
        >
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}
