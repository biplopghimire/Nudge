import type { GetReportsResponse } from "@api";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { ReplyText } from "@/components/chat/reply-text";
import { EmptyState } from "@/components/ui/list";
import { Icon } from "@/components/ui/icon";
import { BackButton, Screen, SectionLabel } from "@/components/ui/screen";
import { api } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { keys, useReports } from "@/lib/queries";
import { REASON_LABELS, reportCount, reportTitle } from "@/lib/reports";

/** One reported reply: what the student asked, what Nudge said, and every report on it. */
export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useQueryClient();
  const { data, isLoading } = useReports();
  const report = data?.reports.find((r) => r.id === id);
  const unread = !!report?.unread;
  const marked = useRef(false);

  // Opening it is reading it: clear the dot and the Home badge right away, then tell the server.
  useEffect(() => {
    if (!unread || marked.current) return;
    marked.current = true; // once per visit, so a failed call doesn't loop
    client.setQueryData<GetReportsResponse>(keys.reports, (old) =>
      old
        ? {
            reports: old.reports.map((r) => (r.id === id ? { ...r, unread: false } : r)),
            unreadCount: Math.max(0, old.unreadCount - 1),
          }
        : old,
    );
    api
      .readReport(id)
      .catch(() => undefined)
      .finally(() => client.invalidateQueries({ queryKey: keys.reports }));
  }, [unread, id, client]);

  return (
    <Screen>
      <BackButton />
      {isLoading ? (
        <Skeleton className="mt-6 h-40 rounded-3xl" />
      ) : !report ? (
        <EmptyState
          art={<Icon name="checkCircle" size={48} color="muted" />}
          title="Report not found"
          body="It may have been resolved already."
        />
      ) : (
        <Animated.View entering={FadeIn} className="mt-5">
          <Text className="text-[13px] font-medium text-muted">
            {reportCount(report.flagCount)} · {relativeTime(report.createdAt)}
          </Text>
          <Text className="text-[26px] font-bold tracking-tight text-foreground" accessibilityRole="header">
            {reportTitle(report)}
          </Text>

          <SectionLabel>Student asked</SectionLabel>
          <View className="rounded-3xl bg-surface-secondary px-4 py-3" style={{ borderCurve: "continuous" }}>
            <Text className="text-[16px] leading-[23px] text-foreground">{report.question || "A photo or file"}</Text>
          </View>

          <SectionLabel>Nudge replied</SectionLabel>
          <View className="rounded-3xl border border-separator px-4 pt-3" style={{ borderCurve: "continuous" }}>
            <ReplyText text={report.reply} />
          </View>

          <SectionLabel>Why it was reported</SectionLabel>
          <View className="gap-2">
            {report.reasons.map((reason, index) => (
              <View key={`${reason.createdAt}-${index}`} className="flex-row gap-3 rounded-2xl bg-surface-secondary px-4 py-3">
                <Icon name="flagFilled" size={14} color="accent" />
                <View className="flex-1">
                  <View className="flex-row justify-between">
                    <Text className="text-[15px] font-semibold text-foreground">{REASON_LABELS[reason.reason]}</Text>
                    <Text className="text-[13px] text-muted">{relativeTime(reason.createdAt)}</Text>
                  </View>
                  {reason.note ? <Text className="mt-1 text-[15px] text-foreground">“{reason.note}”</Text> : null}
                </View>
              </View>
            ))}
          </View>
        </Animated.View>
      )}
    </Screen>
  );
}
