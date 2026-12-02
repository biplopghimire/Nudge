/**
 * Each screen hook loads from the right API call, with the right cache key.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { api } from "../api";
import {
  keys,
  useCanvasConnection,
  useCanvasCourses,
  useCanvasPreview,
  useCourseCanvas,
  useReports,
  useStudentCourses,
  useStudentMe,
  useTeacherCourse,
  useTeacherCourses,
  useTeacherMe,
  useThread,
  useThreads,
  useTrending,
  useTrendingTopic,
} from "../queries";

jest.mock("../api", () => ({
  api: new Proxy({} as Record<string, jest.Mock>, {
    get: (target, name: string) => (target[name] ??= jest.fn(async () => ({ from: name }))),
  }),
}));

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, Wrapper };
}

async function load<T>(hook: () => { data?: T; isSuccess: boolean }) {
  const { client, Wrapper } = wrapper();
  const { result } = await renderHook(hook, { wrapper: Wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  return { data: result.current.data, client };
}

const mocked = api as unknown as Record<string, jest.Mock>;

describe("screen data hooks", () => {
  beforeEach(() => Object.values(mocked).forEach((fn) => fn.mockClear?.()));

  it.each([
    ["student courses", useStudentCourses, "studentCourses"],
    ["student profile", useStudentMe, "studentMe"],
    ["teacher courses", useTeacherCourses, "teacherCourses"],
    ["teacher profile", useTeacherMe, "teacherMe"],
    ["Canvas connection", useCanvasConnection, "canvasConnection"],
    ["reports", useReports, "reports"],
    ["trending", useTrending, "trending"],
    ["chats", useThreads, "threads"],
  ] as const)("loads %s", async (_name, hook, call) => {
    const { data } = await load(hook as () => { data?: unknown; isSuccess: boolean });
    expect(data).toEqual({ from: call });
  });

  it("loads Canvas courses only once asked", async () => {
    const { Wrapper } = wrapper();
    const { result, rerender } = await renderHook(
      ({ on }: { on: boolean }) => useCanvasCourses(on),
      {
        wrapper: Wrapper,
        initialProps: { on: false },
      }
    );
    expect(result.current.fetchStatus).toBe("idle");
    await rerender({ on: true });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocked.canvasCourses).toHaveBeenCalled();
  });

  it("loads one course's things with its ids", async () => {
    await load(() => useCanvasPreview("1001", "c1"));
    expect(mocked.canvasPreview).toHaveBeenCalledWith("1001", "c1");
    await load(() => useCourseCanvas("c1"));
    expect(mocked.courseCanvas).toHaveBeenCalledWith("c1");
    await load(() => useTrendingTopic("c1", "ps4"));
    expect(mocked.trendingTopic).toHaveBeenCalledWith("c1", "ps4");
    await load(() => useThread("t1"));
    expect(mocked.thread).toHaveBeenCalledWith("t1");
  });

  it("doesn't load a chat that isn't saved yet", async () => {
    const { Wrapper } = wrapper();
    const { result } = await renderHook(() => useThread(null), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(mocked.thread).not.toHaveBeenCalled();
  });

  it("keeps checking a course while a file is still being read", async () => {
    mocked.teacherCourse.mockResolvedValueOnce({ materials: [{ status: "processing" }] });
    const { client } = await load(() => useTeacherCourse("c1"));
    const query = client.getQueryCache().find({ queryKey: keys.teacherCourse("c1") })!;
    const interval = (query.options as { refetchInterval: (q: unknown) => unknown })
      .refetchInterval;
    expect(interval(query)).toBe(2000);
    query.setData({ materials: [{ status: "ready" }] });
    expect(interval(query)).toBe(false);
  });

  it("names each cached thing", () => {
    expect(keys.canvasPreview("1001")).toEqual(["teacher", "canvas", "preview", "1001", ""]);
    expect(keys.trendingTopic("c1", "t")).toEqual(["teacher", "trending", "c1", "t"]);
  });
});
