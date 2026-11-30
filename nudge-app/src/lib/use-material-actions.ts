import type { HelpLevel } from "@api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "heroui-native";

import { api, ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { keys } from "@/lib/queries";

/** Change how Nudge helps with a course file, or retry one it couldn't read. Refreshes the course after. */
export function useMaterialActions(courseId: string) {
  const client = useQueryClient();
  const { toast } = useToast();
  const failed = (label: string) => (error: unknown) => {
    haptics.error();
    toast.show({
      variant: "danger",
      label,
      description: error instanceof ApiError ? error.message : undefined,
    });
  };
  const refresh = () => {
    haptics.success();
    client.invalidateQueries({ queryKey: keys.teacherCourse(courseId) });
  };

  const setLevel = useMutation({
    mutationFn: ({ materialId, level }: { materialId: string; level: HelpLevel }) =>
      api.updateMaterial(materialId, level),
    onSuccess: refresh,
    onError: failed("Couldn't change that"),
  });
  const retry = useMutation({
    mutationFn: (materialId: string) => api.retryMaterial(materialId),
    onSuccess: refresh,
    onError: failed("Couldn't retry"),
  });
  return { setLevel, retry };
}
