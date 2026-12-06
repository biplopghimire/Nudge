/**
 * Server data, cached with TanStack Query. Screens read through these hooks so
 * they render instantly from cache and refresh in the background.
 */
import type { CourseSettings, GetTeacherCourseResponse } from "@api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";

export const keys = {
  studentCourses: ["student", "courses"] as const,
  studentCourse: (id: string) => ["student", "course", id] as const,
  studentMe: ["student", "me"] as const,
  teacherCourses: ["teacher", "courses"] as const,
  teacherCourse: (id: string) => ["teacher", "course", id] as const,
  teacherMe: ["teacher", "me"] as const,
  canvasConnection: ["teacher", "canvas"] as const,
  canvasCourses: ["teacher", "canvas", "courses"] as const,
  canvasPreview: (canvasCourseId: string, courseId?: string) =>
    ["teacher", "canvas", "preview", canvasCourseId, courseId ?? ""] as const,
  courseCanvas: (courseId: string) => ["teacher", "course", courseId, "canvas"] as const,
  reports: ["teacher", "reports"] as const,
  trending: ["teacher", "trending"] as const,
  trendingTopic: (courseId: string, topicId: string) => ["teacher", "trending", courseId, topicId] as const,
  threads: ["threads"] as const,
  thread: (id: string) => ["thread", id] as const,
};

export const useStudentCourses = () =>
  useQuery({ queryKey: keys.studentCourses, queryFn: api.studentCourses });

/** One of the student's courses with its files (never solution keys). */
export const useStudentCourse = (id: string | undefined) =>
  useQuery({
    queryKey: keys.studentCourse(id ?? ""),
    queryFn: () => api.studentCourse(id!),
    enabled: !!id,
  });

export const useStudentMe = () => useQuery({ queryKey: keys.studentMe, queryFn: api.studentMe });

export const useTeacherCourses = () =>
  useQuery({ queryKey: keys.teacherCourses, queryFn: api.teacherCourses });

export const useCanvasConnection = () =>
  useQuery({ queryKey: keys.canvasConnection, queryFn: api.canvasConnection });

export const useCanvasCourses = (enabled: boolean) =>
  useQuery({ queryKey: keys.canvasCourses, queryFn: api.canvasCourses, enabled, staleTime: 5 * 60_000 });

/** What an import from a Canvas course would bring in (compared with `courseId` when given). */
export const useCanvasPreview = (canvasCourseId: string, courseId?: string) =>
  useQuery({
    queryKey: keys.canvasPreview(canvasCourseId, courseId),
    queryFn: () => api.canvasPreview(canvasCourseId, courseId),
    staleTime: 0,
  });

/** The Canvas course a Nudge course is linked to (null when it isn't). */
export const useCourseCanvas = (courseId: string) =>
  useQuery({ queryKey: keys.courseCanvas(courseId), queryFn: () => api.courseCanvas(courseId) });

export const useTeacherMe = () => useQuery({ queryKey: keys.teacherMe, queryFn: api.teacherMe });

/** Reported replies across the teacher's courses, and how many are unread. */
export const useReports = () => useQuery({ queryKey: keys.reports, queryFn: api.reports });

/** This week's most-asked topics across the teacher's current-semester courses. */
export const useTrending = () => useQuery({ queryKey: keys.trending, queryFn: api.trending });

/** One trending topic: counts, example questions, cited files and an AI summary. */
export const useTrendingTopic = (courseId: string, topicId: string) =>
  useQuery({
    queryKey: keys.trendingTopic(courseId, topicId),
    queryFn: () => api.trendingTopic(courseId, topicId),
  });

export const useThreads = () => useQuery({ queryKey: keys.threads, queryFn: () => api.threads() });

/** A chat and its messages. `null` for a new chat that isn't saved yet. */
export const useThread = (id: string | null) =>
  useQuery({ queryKey: keys.thread(id ?? ""), queryFn: () => api.thread(id!), enabled: !!id });

/** A teacher's course. Polls every 2s while any upload is still processing. */
export const useTeacherCourse = (id: string) =>
  useQuery({
    queryKey: keys.teacherCourse(id),
    queryFn: () => api.teacherCourse(id),
    enabled: id !== "",
    refetchInterval: (query) =>
      query.state.data?.materials.some((m) => m.status === "processing") ? 2000 : false,
  });

/** Flip a course setting instantly, then confirm with the server (rolls back on failure). */
/** Renames a course, showing the new name at once and putting the old one back if the save fails. */
export function useRenameCourse(courseId: string) {
  const client = useQueryClient();
  const key = keys.teacherCourse(courseId);
  return useMutation({
    mutationFn: (name: string) => api.renameCourse(courseId, name),
    onMutate: async (name) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<GetTeacherCourseResponse>(key);
      if (previous) client.setQueryData(key, { ...previous, course: { ...previous.course, name } });
      return { previous };
    },
    onError: (_error, _name, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: key });
      client.invalidateQueries({ queryKey: keys.teacherCourses });
    },
  });
}

export function useUpdateSettings(courseId: string) {
  const client = useQueryClient();
  const key = keys.teacherCourse(courseId);
  return useMutation({
    mutationFn: (changes: Partial<CourseSettings>) => api.updateSettings(courseId, changes),
    onMutate: async (changes) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<GetTeacherCourseResponse>(key);
      if (previous) client.setQueryData(key, { ...previous, settings: { ...previous.settings, ...changes } });
      return { previous };
    },
    onError: (_error, _changes, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}
