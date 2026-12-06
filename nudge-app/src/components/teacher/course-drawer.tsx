/**
 * The teacher's sidebar: slides in from the left over Home and lists their
 * courses (sections of one code folded into one row). Picking one switches
 * which course Home shows; it can also search, add a course, or open the profile.
 */
import { router } from "expo-router";
import { SearchField, Skeleton } from "heroui-native";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { NudgeMark } from "@/components/brand/nudge-avatar";
import { Icon } from "@/components/ui/icon";
import { type EdgeDrag, SideDrawer } from "@/components/ui/side-drawer";
import { Tappable } from "@/components/ui/tappable";
import { useAuth } from "@/lib/auth";
import { type CourseGroup, groupCourses, sectionsLabel } from "@/lib/course-groups";
import { initials } from "@/lib/format";
import { useTeacherCourses } from "@/lib/queries";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The course Home is showing, highlighted in the list. */
  selectedKey?: string;
  onSelect: (group: CourseGroup) => void;
  /** Lets a swipe in from Home's left edge pull the sidebar out. */
  edgeDrag?: EdgeDrag;
};

export function CourseDrawer({ open, onClose, selectedKey, onSelect, edgeDrag }: Props) {
  return (
    <SideDrawer open={open} onClose={onClose} edgeDrag={edgeDrag}>
      <DrawerContent onClose={onClose} selectedKey={selectedKey} onSelect={onSelect} />
    </SideDrawer>
  );
}

function DrawerContent({ onClose, selectedKey, onSelect }: Omit<Props, "open" | "edgeDrag">) {
  const { user } = useAuth();
  const { data, isLoading } = useTeacherCourses();
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupCourses(data?.semesters, query), [data, query]);
  const firstPast = groups.findIndex((g) => !g.isCurrent);

  return (
    <View className="flex-1">
      <View className="mb-5 flex-row items-center gap-3 px-5">
        <View
          className="h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-mint-soft"
          style={{ borderCurve: "continuous" }}
        >
          <NudgeMark size={36} state="still" />
        </View>
        <Text className="text-[24px] font-bold tracking-tight text-foreground">Nudge</Text>
      </View>

      <View className="px-5">
        <SearchField value={query} onChange={setQuery}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search courses" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </View>

      <View className="mb-1 mt-5 flex-row items-center justify-between px-5">
        <Text className="text-[14px] font-medium text-muted">Courses</Text>
        {data ? <Text className="text-[14px] text-muted">{groups.length}</Text> : null}
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-3 pb-4"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <View className="gap-2 px-2 pt-2">
            <Skeleton className="h-14 rounded-2xl" />
            <Skeleton className="h-14 rounded-2xl" />
          </View>
        ) : groups.length === 0 && query.trim() ? (
          <Text className="px-2 py-3 text-[15px] text-muted">
            No courses match “{query.trim()}”.
          </Text>
        ) : (
          groups.map((group, index) => {
            const active = group.key === selectedKey;
            return (
              <View key={group.key}>
                {index === firstPast ? (
                  <Text className="mb-1 mt-4 px-2 text-[13px] font-medium text-muted">
                    Past semesters
                  </Text>
                ) : null}
                <Tappable
                  onPress={() => {
                    onClose();
                    if (!active) onSelect(group);
                  }}
                  scale={0.98}
                  className={`rounded-2xl px-4 py-3 ${active ? "bg-mint-soft" : ""}`}
                  style={{ borderCurve: "continuous" }}
                  accessibilityRole="button"
                  accessibilityLabel={`${group.code} ${group.name}, ${sectionsLabel(group)}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text className="text-[18px] font-bold text-foreground">{group.code}</Text>
                  <Text className="text-[13px] text-foreground" numberOfLines={1}>
                    {group.name}
                  </Text>
                  <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
                    {group.isCurrent
                      ? sectionsLabel(group)
                      : `${sectionsLabel(group)} · ${group.semester}`}
                  </Text>
                </Tappable>
              </View>
            );
          })
        )}

        <Tappable
          onPress={() => {
            onClose();
            router.push("/course/new");
          }}
          className="mt-2 flex-row items-center gap-2.5 px-4 py-3"
          accessibilityRole="button"
        >
          <Icon name="plus" size={16} color="accent" weight="bold" />
          <Text className="text-[16px] font-semibold text-accent">New course</Text>
        </Tappable>
      </ScrollView>

      <View className="mx-5 flex-row items-center gap-3 border-t border-separator pt-4">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary">
          <Text className="text-[17px] font-semibold text-foreground">
            {initials(user?.name ?? "")}
          </Text>
        </View>
        <View className="flex-1">
          <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
            {user?.name}
          </Text>
          <Text className="text-[13px] text-muted">Teacher</Text>
        </View>
        <Tappable
          onPress={() => {
            onClose();
            router.navigate("/account");
          }}
          hitSlop={8}
          className="h-10 w-10 items-center justify-center"
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
        >
          <Icon name="sliders" size={20} color="muted" />
        </Tappable>
      </View>
    </View>
  );
}
