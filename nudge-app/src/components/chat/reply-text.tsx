/** Nudge's reply text: light markdown (bold, lists) styled to match the app, with code as cards. */
import { Fragment, type ReactNode, useMemo } from "react";
import { useColorScheme, View } from "react-native";
import { Renderer, useMarkdown } from "react-native-marked";
import { useCSSVariable } from "uniwind";

import { readableMath, splitRunOnLists } from "@/lib/format";

import { CodeCard } from "./code-card";

/**
 * Code blocks become course-coloured cards with a copy button. Text isn't selectable, so a long
 * press opens the message menu instead (Copy is there).
 */
class ReplyRenderer extends Renderer {
  constructor() {
    super({ selectable: false });
  }
  code(text: string, language?: string): ReactNode {
    return <CodeCard key={this.getKey()} code={text} language={language} />;
  }
}

const color = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);

export function ReplyText({ text }: { text: string }) {
  const scheme = useColorScheme();
  const foreground = color(useCSSVariable("--foreground"), "#0f1b1d");
  const muted = color(useCSSVariable("--muted"), "#6b7a7c");
  const accent = color(useCSSVariable("--accent"), "#1f5c60");
  const surface = color(useCSSVariable("--surface-secondary"), "#f3f6f5");

  const styles = useMemo(
    () => ({
      text: { fontSize: 16, lineHeight: 23, color: foreground },
      paragraph: { marginBottom: 8, paddingVertical: 0 },
      strong: { fontWeight: "700" as const, color: foreground },
      em: { fontStyle: "italic" as const },
      li: { fontSize: 16, lineHeight: 23, color: foreground },
      list: { marginBottom: 6 },
      link: { color: accent, textDecorationLine: "underline" as const },
      codespan: { fontFamily: "Menlo", fontSize: 14, backgroundColor: surface, color: foreground },
      blockquote: { borderLeftColor: muted, borderLeftWidth: 3, paddingLeft: 10, marginBottom: 8 },
      h1: { fontSize: 20, fontWeight: "700" as const, color: foreground, marginBottom: 6 },
      h2: { fontSize: 18, fontWeight: "700" as const, color: foreground, marginBottom: 6 },
      h3: { fontSize: 17, fontWeight: "600" as const, color: foreground, marginBottom: 4 },
    }),
    [foreground, muted, accent, surface]
  );

  const renderer = useMemo(() => new ReplyRenderer(), []);
  const elements = useMarkdown(readableMath(splitRunOnLists(text)).trim(), {
    colorScheme: scheme ?? undefined,
    styles,
    renderer,
    theme: { colors: { text: foreground, link: accent, border: muted, code: surface } },
  });

  return (
    <View style={{ marginBottom: -8 }}>
      {elements.map((element, index) => (
        <Fragment key={index}>{element}</Fragment>
      ))}
    </View>
  );
}
