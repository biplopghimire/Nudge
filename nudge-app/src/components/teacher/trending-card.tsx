import type { TrendingTopic } from "@api";
import { router } from "expo-router";
import { Skeleton } from "heroui-native";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon } from "@/components/ui/icon";
import { Tappable } from "@/components/ui/tappable";
import { trendingSubtitle } from "@/lib/format";
import { enterRow } from "@/lib/motion";

/** What students asked Nudge about most this week, on a blush card. Tapping a topic opens a closer look at it. */
export function TrendingCard({
  topics,
  isLoading,
  isError,
  showCourse,
}: {
  topics: TrendingTopic[];
  isLoading: boolean;
  isError: boolean;
  showCourse: boolean;
}) {
  return (
    <Animated.View entering={enterRow(1)} className="mt-6">
      <View className="mb-2 flex-row items-center gap-1.5">
        <Icon name="trending" size={15} color="blush-foreground" weight="bold" />
        <Text className="text-[15px] font-semibold text-blush-foreground">
          Trending with students this week
        </Text>
      </View>

      {isLoading ? (
        <Skeleton className="h-24 rounded-3xl" />
      ) : (
        <View className="rounded-3xl bg-blush px-4" style={{ borderCurve: "continuous" }}>
          {isError || topics.length === 0 ? (
            <Text className="py-4 text-[15px] leading-5 text-muted">
              {isError
                ? "Couldn’t load trending topics. Pull down to try again."
                : "Topics show up here once two or more students ask Nudge about the same thing this week."}
            </Text>
          ) : (
            topics.map((topic, index) => (
              <Tappable
                key={`${topic.courseId}:${topic.id}`}
                onPress={() =>
                  router.push({
                    pathname: "/trending/[courseId]/[id]",
                    params: { courseId: topic.courseId, id: topic.id },
                  })
                }
                scale={0.98}
                accessibilityRole="button"
                accessibilityLabel={`${topic.title}, ${trendingSubtitle(topic, true)}`}
              >
                <View
                  className={`flex-row items-center gap-3 py-4 ${
                    index < topics.length - 1 ? "border-b border-blush-foreground/15" : ""
                  }`}
                >
                  <View className="flex-1">
                    <Text className="text-[17px] font-semibold text-foreground" numberOfLines={1}>
                      {topic.title}
                    </Text>
                    <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
                      {trendingSubtitle(topic, showCourse)}
                    </Text>
                  </View>
                  <Icon name="chevronRight" size={13} color="muted" />
                </View>
              </Tappable>
            ))
          )}
        </View>
      )}
    </Animated.View>
  );
}
