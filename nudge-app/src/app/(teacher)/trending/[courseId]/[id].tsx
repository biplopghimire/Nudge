import type { TopicMaterial } from "@api";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Skeleton, Spinner, useToast } from "heroui-native";
import { type ReactNode, useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/list";
import { BackButton, Screen, SectionLabel } from "@/components/ui/screen";
import { Tappable } from "@/components/ui/tappable";
import { api, ApiError } from "@/lib/api";
import { courseLabel, hasManyClasses, topicMaterialSubtitle } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { KIND_ICON } from "@/lib/materials";
import { usePullToRefresh } from "@/lib/pull-to-refresh";
import { useTeacherCourses, useTrendingTopic } from "@/lib/queries";

/** A trending topic up close: why students are stuck, what they asked, and what the teacher could do. */
export default function TrendingTopicScreen() {
  const { courseId, id } = useLocalSearchParams<{ courseId: string; id: string }>();
  const { data, isLoading, isError, refetch } = useTrendingTopic(courseId, id);
  const pullToRefresh = usePullToRefresh(refetch);
  const manyClasses = hasManyClasses(useTeacherCourses().data);
  const openMaterial = useOpenMaterial();

  return (
    <Screen refreshControl={<RefreshControl {...pullToRefresh} />}>
      <BackButton />
      {isLoading ? (
        <View className="mt-6 gap-3">
          <Skeleton className="h-8 w-2/3 rounded-xl" />
          <Skeleton className="h-20 rounded-3xl" />
          <Skeleton className="h-32 rounded-3xl" />
          <Text className="text-center text-[13px] text-muted">
            Nudge is reading this week’s questions…
          </Text>
        </View>
      ) : isError || !data ? (
        <EmptyState
          art={<Icon name="trending" size={48} color="muted" />}
          title="Topic not found"
          body="It may have stopped trending. Pull down to try again."
        />
      ) : (
        <Animated.View entering={FadeIn} className="mt-5">
          <Text className="text-[13px] font-medium text-blush-foreground">
            {manyClasses ? `${courseLabel(data.topic)} · ` : ""}Trending this week
          </Text>
          <Text
            className="text-[26px] font-bold tracking-tight text-foreground"
            accessibilityRole="header"
          >
            {data.topic.title}
          </Text>

          <View className="mt-4 flex-row gap-3">
            <Stat
              value={data.topic.studentCount}
              label={data.topic.studentCount === 1 ? "student" : "students"}
            />
            <Stat
              value={data.questionCount}
              label={data.questionCount === 1 ? "question" : "questions"}
            />
          </View>

          <SectionLabel>Overview</SectionLabel>
          <View className="rounded-3xl bg-blush px-4 py-4" style={{ borderCurve: "continuous" }}>
            <View className="mb-2 flex-row items-center gap-1.5">
              <Icon name="sparkles" size={13} color="blush-foreground" />
              <Text className="text-[12px] font-semibold text-blush-foreground">
                Summary by Nudge
              </Text>
            </View>
            <Text className="text-[16px] leading-[23px] text-foreground">
              {data.overview ?? "Nudge couldn’t write a summary right now. Pull down to try again."}
            </Text>
          </View>

          {data.questions.length > 0 ? (
            <>
              <SectionLabel>Common questions</SectionLabel>
              <View className="gap-2">
                {data.questions.map((question, index) => (
                  <View
                    key={`${index}-${question}`}
                    className="rounded-2xl bg-surface-secondary px-4 py-3"
                    style={{ borderCurve: "continuous" }}
                  >
                    <Text className="text-[15px] leading-[21px] text-foreground">“{question}”</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {data.overview !== null ? (
            <>
              <SectionLabel>Common misconceptions</SectionLabel>
              {data.misconceptions.length > 0 ? (
                <BulletList items={data.misconceptions} icon="warning" />
              ) : (
                <Text className="text-[15px] text-muted">
                  None stood out in this week’s questions.
                </Text>
              )}
            </>
          ) : null}

          {data.materials.length > 0 ? (
            <>
              <SectionLabel>Related course materials</SectionLabel>
              <View
                className="rounded-3xl border border-separator px-4"
                style={{ borderCurve: "continuous" }}
              >
                {data.materials.map((material, index) => (
                  <MaterialRow
                    key={material.id}
                    material={material}
                    divider={index < data.materials.length - 1}
                    opening={openMaterial.opening === material.id}
                    onPress={() => openMaterial.open(material)}
                  />
                ))}
              </View>
            </>
          ) : null}
        </Animated.View>
      )}
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View
      className="flex-1 rounded-2xl bg-surface-secondary px-4 py-3"
      style={{ borderCurve: "continuous" }}
    >
      <Text className="text-[24px] font-bold text-foreground">{value}</Text>
      <Text className="text-[13px] text-muted">{label} this week</Text>
    </View>
  );
}

function BulletList({ items, icon }: { items: string[]; icon: IconName }) {
  return (
    <View className="gap-2">
      {items.map((item, index) => (
        <Row key={`${index}-${item}`} icon={icon}>
          {item}
        </Row>
      ))}
    </View>
  );
}

function Row({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View
      className="flex-row gap-3 rounded-2xl bg-surface-secondary px-4 py-3"
      style={{ borderCurve: "continuous" }}
    >
      <View className="pt-0.5">
        <Icon name={icon} size={14} color="accent" />
      </View>
      <Text className="flex-1 text-[15px] leading-[21px] text-foreground">{children}</Text>
    </View>
  );
}

function MaterialRow({
  material,
  divider,
  opening,
  onPress,
}: {
  material: TopicMaterial;
  divider: boolean;
  opening: boolean;
  onPress: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel={`Open ${material.title}`}
    >
      <View
        className={`flex-row items-center gap-3 py-3.5 ${divider ? "border-b border-separator" : ""}`}
      >
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-surface-secondary">
          <Icon name={KIND_ICON[material.kind]} size={16} color="accent" />
        </View>
        <View className="flex-1">
          <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
            {material.title}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
            {topicMaterialSubtitle(material)}
          </Text>
        </View>
        {opening ? <Spinner size="sm" /> : <Icon name="chevronRight" size={13} color="muted" />}
      </View>
    </Tappable>
  );
}

/** Opens a course file at the first page Nudge cited, like a citation in a teacher's chat. */
function useOpenMaterial() {
  const { toast } = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  async function open(material: TopicMaterial) {
    if (opening) return;
    haptics.tap();
    setOpening(material.id);
    try {
      const link = await api.teacherMaterialLink(material.id, material.pages[0] ?? null);
      await WebBrowser.openBrowserAsync(link.page ? `${link.url}#page=${link.page}` : link.url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      });
    } catch (error) {
      haptics.error();
      toast.show({
        variant: "danger",
        label: "Couldn’t open the file",
        description: error instanceof ApiError ? error.message : undefined,
      });
    } finally {
      setOpening(null);
    }
  }
  return { open, opening };
}
