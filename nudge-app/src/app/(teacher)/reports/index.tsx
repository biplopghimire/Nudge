import type { Report } from "@api";
import { router, useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { RefreshControl, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { EmptyState } from "@/components/ui/list";
import { BackButton, LargeTitle, Screen } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { relativeTime } from "@/lib/format";
import { enterRow } from "@/lib/motion";
import { useReports } from "@/lib/queries";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { reasonSummary, reportCount, reportTitle } from "@/lib/reports";

/**
 * Replies students reported, newest first. Unread ones have a dot until opened.
 * Home opens it for one course: `courseIds` (comma-separated sections) narrows the list.
 */
export default function Reports() {
  const { courseIds, course } = useLocalSearchParams<{ courseIds?: string; course?: string }>();
  const { data, isLoading, refetch } = useReports();
  const pullToRefresh = usePullToRefresh(refetch);
  const reports = forCourses(data?.reports ?? [], courseIds);
  const unread = reports.filter((r) => r.unread).length;

  return (
    <Screen refreshControl={<RefreshControl {...pullToRefresh} />}>
      <BackButton />
      <View className="h-4" />
      <LargeTitle
        title="Reports"
        caption={[course, unread > 0 ? `${unread} unread` : null].filter(Boolean).join(" · ") || undefined}
      />

      {isLoading ? (
        <Skeleton className="h-28 rounded-3xl" />
      ) : reports.length === 0 ? (
        <EmptyState
          art={<NudgeMark size={72} />}
          title="No reports"
          body="When a student reports one of Nudge's answers, it shows up here."
        />
      ) : (
        <View className="gap-3">
          {reports.map((report, index) => (
            <ReportCard key={report.id} report={report} index={index} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function forCourses(reports: Report[], courseIds?: string) {
  if (!courseIds) return reports;
  const ids = new Set(courseIds.split(","));
  return reports.filter((r) => ids.has(r.courseId));
}

function ReportCard({ report, index }: { report: Report; index: number }) {
  return (
    <Animated.View entering={enterRow(index)}>
      <Tappable
        onPress={() => router.push({ pathname: "/reports/[id]", params: { id: report.id } })}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${report.unread ? "Unread. " : ""}${reportTitle(report)}. ${reasonSummary(report)}`}
        className="rounded-3xl bg-surface-secondary px-4 py-4"
        style={{ borderCurve: "continuous" }}
      >
        <View className="flex-row items-center gap-2">
          {report.unread ? <View testID="unread-dot" className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
          <Text className={`flex-1 text-[15px] text-foreground ${report.unread ? "font-bold" : "font-semibold"}`} numberOfLines={1}>
            {reportTitle(report)}
          </Text>
          <Text className="text-[13px] text-muted">{relativeTime(report.createdAt)}</Text>
        </View>
        <Text className="mt-1 text-[13px] font-medium text-muted">
          {reasonSummary(report)} · {reportCount(report.flagCount)}
        </Text>
        <Text className="mt-2 text-[15px] leading-5 text-foreground" numberOfLines={2}>
          {report.reply}
        </Text>
      </Tappable>
    </Animated.View>
  );
}
