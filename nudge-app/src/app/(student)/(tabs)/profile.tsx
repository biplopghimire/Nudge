import type { GetStudentMeResponse, StudentNotifications } from "@api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "heroui-native";
import { View } from "react-native";

import { AppearanceRow, ProfileHeader, SignOutRow, StatTiles, SwitchRow } from "@/components/ui/profile";
import { Screen, SectionLabel } from "@/components/ui/screen";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { keys, useStudentMe } from "@/lib/queries";

export default function Profile() {
  const { user, signOut } = useAuth();
  const me = useStudentMe();
  const client = useQueryClient();

  const notify = useMutation({
    mutationFn: (changes: Partial<StudentNotifications>) => api.updateStudentNotifications(changes),
    onMutate: (changes) => {
      const previous = client.getQueryData<GetStudentMeResponse>(keys.studentMe);
      if (previous) client.setQueryData(keys.studentMe, { ...previous, notifications: { ...previous.notifications, ...changes } });
      return { previous };
    },
    onError: (_e, _c, context) => context?.previous && client.setQueryData(keys.studentMe, context.previous),
  });

  return (
    <Screen tabBar>
      <View className="h-4" />
      <ProfileHeader name={user?.name ?? ""} detail={user?.email ?? ""} />

      {me.data ? (
        <StatTiles
          stats={[
            { value: me.data.stats.questionsAsked, label: "Questions asked", singular: "Question asked", tone: "mint" },
            { value: me.data.stats.problemsSolved, label: "Problems worked on", singular: "Problem worked on", tone: "sky" },
            { value: me.data.stats.photosChecked, label: "Photos checked", singular: "Photo checked", tone: "blush" },
          ]}
        />
      ) : (
        <Skeleton className="h-[88px] rounded-2xl" />
      )}

      <SectionLabel>Notifications</SectionLabel>
      {me.data ? (
        <>
          <SwitchRow
            index={2}
            title="Deadline reminders"
            description="A day before anything is due"
            value={me.data.notifications.deadlineReminders}
            onChange={(deadlineReminders) => notify.mutate({ deadlineReminders })}
          />
          <SwitchRow
            index={3}
            title="Study nudges"
            description="A check-in if you go quiet"
            value={me.data.notifications.studyNudges}
            onChange={(studyNudges) => notify.mutate({ studyNudges })}
          />
        </>
      ) : null}

      <SectionLabel>Appearance</SectionLabel>
      <AppearanceRow index={4} />

      <SignOutRow onPress={signOut} />
    </Screen>
  );
}
