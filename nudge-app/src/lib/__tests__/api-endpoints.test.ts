/**
 * Every call in the API client hits the path and method the server expects
 * (nudge-api/shared, student and teacher examples), with the body it expects.
 */
import { api, setSession } from "../api";
import { API_URL } from "../config";

jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({ arrayBuffer: async () => new ArrayBuffer(3) })),
}));

const fetchMock = jest.fn();
globalThis.fetch = fetchMock;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
  setSession(null);
});

const last = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return { path: url.replace(API_URL, ""), method: init.method, body: init.body };
};

type Case = {
  name: string;
  call: () => Promise<unknown>;
  method: string;
  path: string;
  json?: unknown;
};

const cases: Case[] = [
  {
    name: "signup",
    call: () => api.signup("Sam", "s@x.edu", "pw", "student"),
    method: "POST",
    path: "/auth/signup",
    json: { name: "Sam", email: "s@x.edu", password: "pw", role: "student" },
  },
  {
    name: "verify email",
    call: () => api.verifyEmail("s@x.edu", "pw", "123456"),
    method: "POST",
    path: "/auth/verify",
    json: { email: "s@x.edu", password: "pw", code: "123456" },
  },
  {
    name: "resend the code",
    call: () => api.resendCode("s@x.edu", "pw"),
    method: "POST",
    path: "/auth/resend",
    json: { email: "s@x.edu", password: "pw" },
  },
  { name: "all threads", call: () => api.threads(), method: "GET", path: "/threads" },
  {
    name: "create a thread",
    call: () => api.createThread({ courseId: "c1", title: "Lecture 7" }),
    method: "POST",
    path: "/threads",
    json: { courseId: "c1", title: "Lecture 7" },
  },
  { name: "one thread", call: () => api.thread("t1"), method: "GET", path: "/threads/t1" },
  { name: "student me", call: () => api.studentMe(), method: "GET", path: "/student/me" },
  {
    name: "student notifications",
    call: () => api.updateStudentNotifications({ deadlineReminders: false } as never),
    method: "PATCH",
    path: "/student/me",
    json: { notifications: { deadlineReminders: false } },
  },
  {
    name: "student courses",
    call: () => api.studentCourses(),
    method: "GET",
    path: "/student/courses",
  },
  {
    name: "student course",
    call: () => api.studentCourse("c1"),
    method: "GET",
    path: "/student/courses/c1",
  },
  {
    name: "join a course",
    call: () => api.joinCourse("K7M4QX"),
    method: "POST",
    path: "/student/courses/join",
    json: { joinCode: "K7M4QX" },
  },
  { name: "teacher me", call: () => api.teacherMe(), method: "GET", path: "/teacher/me" },
  {
    name: "teacher file link at a page",
    call: () => api.teacherMaterialLink("m1", 3),
    method: "GET",
    path: "/teacher/materials/m1/link?page=3",
  },
  {
    name: "teacher file link",
    call: () => api.teacherMaterialLink("m1"),
    method: "GET",
    path: "/teacher/materials/m1/link",
  },
  {
    name: "teacher notifications",
    call: () => api.updateTeacherNotifications({ weeklySummary: true } as never),
    method: "PATCH",
    path: "/teacher/me",
    json: { notifications: { weeklySummary: true } },
  },
  {
    name: "teacher courses",
    call: () => api.teacherCourses(),
    method: "GET",
    path: "/teacher/courses",
  },
  {
    name: "teacher course",
    call: () => api.teacherCourse("c1"),
    method: "GET",
    path: "/teacher/courses/c1",
  },
  {
    name: "create a course",
    call: () =>
      api.createCourse({ code: "67-272", name: "App Dev", section: "A", semester: "Fall 2026" }),
    method: "POST",
    path: "/teacher/courses",
    json: { code: "67-272", name: "App Dev", section: "A", semester: "Fall 2026" },
  },
  {
    name: "rename a course",
    call: () => api.renameCourse("c1", "App Dev"),
    method: "PATCH",
    path: "/teacher/courses/c1",
    json: { name: "App Dev" },
  },
  {
    name: "course settings",
    call: () => api.updateSettings("c1", { hintsOnly: true }),
    method: "PATCH",
    path: "/teacher/courses/c1/settings",
    json: { hintsOnly: true },
  },
  {
    name: "Canvas connection",
    call: () => api.canvasConnection(),
    method: "GET",
    path: "/teacher/canvas",
  },
  {
    name: "connect Canvas",
    call: () => api.connectCanvas({ canvasUrl: "canvas.cmu.edu", token: "t" }),
    method: "PUT",
    path: "/teacher/canvas",
    json: { canvasUrl: "canvas.cmu.edu", token: "t" },
  },
  {
    name: "disconnect Canvas",
    call: () => api.disconnectCanvas(),
    method: "DELETE",
    path: "/teacher/canvas",
  },
  {
    name: "Canvas courses",
    call: () => api.canvasCourses(),
    method: "GET",
    path: "/teacher/canvas/courses",
  },
  {
    name: "Canvas preview",
    call: () => api.canvasPreview("1001"),
    method: "GET",
    path: "/teacher/canvas/courses/1001/preview",
  },
  {
    name: "Canvas preview against a course",
    call: () => api.canvasPreview("1001", "c1"),
    method: "GET",
    path: "/teacher/canvas/courses/1001/preview?courseId=c1",
  },
  {
    name: "Canvas import",
    call: () => api.canvasImport("c1", { canvasCourseId: "1001" } as never),
    method: "POST",
    path: "/teacher/courses/c1/canvas/import",
    json: { canvasCourseId: "1001" },
  },
  {
    name: "course Canvas link",
    call: () => api.courseCanvas("c1"),
    method: "GET",
    path: "/teacher/courses/c1/canvas",
  },
  {
    name: "Canvas auto sync",
    call: () => api.updateCourseCanvas("c1", true),
    method: "PATCH",
    path: "/teacher/courses/c1/canvas",
    json: { autoSync: true },
  },
  {
    name: "Canvas sync",
    call: () => api.syncCourseCanvas("c1"),
    method: "POST",
    path: "/teacher/courses/c1/canvas/sync",
  },
  {
    name: "unlink Canvas",
    call: () => api.unlinkCourseCanvas("c1"),
    method: "DELETE",
    path: "/teacher/courses/c1/canvas",
  },
  { name: "trending", call: () => api.trending(), method: "GET", path: "/teacher/trending" },
  {
    name: "trending topic",
    call: () => api.trendingTopic("c1", "ps4"),
    method: "GET",
    path: "/teacher/courses/c1/trending/ps4",
  },
  {
    name: "retry a file",
    call: () => api.retryMaterial("m1"),
    method: "POST",
    path: "/teacher/materials/m1/retry",
  },
];

describe("API client endpoints", () => {
  it.each(cases)("$name", async ({ call, method, path, json }) => {
    await call();
    expect(last().method).toBe(method);
    expect(last().path).toBe(path);
    expect(last().body).toBe(json === undefined ? undefined : JSON.stringify(json));
  });
});

describe("uploads", () => {
  // Jest's FormData turns non-Blob parts into strings, so look at what was appended instead.
  let appended: [string, unknown][];
  beforeEach(() => {
    appended = [];
    jest.spyOn(FormData.prototype, "append").mockImplementation(function (
      name: string,
      value: unknown
    ) {
      appended.push([name, value]);
    } as never);
  });
  afterEach(() => jest.restoreAllMocks());
  const part = (name: string) => appended.find(([key]) => key === name)?.[1];

  it("uploads a course file as a form with its kind and privacy", async () => {
    const pdf = { uri: "file:///x.pdf", name: "x.pdf", type: "application/pdf" };
    await api.uploadMaterial("c1", pdf, "slides", true);
    expect(last().path).toBe("/teacher/courses/c1/materials");
    expect(part("kind")).toBe("slides");
    expect(part("restricted")).toBe("true");
    expect(part("file")).toMatchObject({ name: "x.pdf", type: "application/pdf" });

    appended = [];
    await api.uploadMaterial("c1", pdf, "notes");
    expect(part("restricted")).toBe("false");
  });

  it("sends a photo with a message, readable as bytes", async () => {
    await api.sendMessage("t1", "check this", {
      file: { uri: "file:///w.jpg", name: "w.jpg", type: "image/jpeg" },
      source: "camera",
    });
    expect(part("attachmentSource")).toBe("camera");
    const photo = part("attachment") as { bytes: () => Promise<Uint8Array>; name: string };
    expect(photo.name).toBe("w.jpg");
    expect(await photo.bytes()).toHaveLength(3);
  });
});
