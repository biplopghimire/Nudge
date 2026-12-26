// Nudge API types.
//
// These are the "structs" the app fills from the backend's JSON. Every example
// response in this folder is one populated instance of the type named in its
// "types" field. Dates are ISO 8601 strings; ids are UUID strings.

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export type Role = 'student' | 'teacher';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department?: string; // teachers only
}

export interface ApiError {
  error: string; // machine-readable code, e.g. "invalid_code"
  message: string; // shown to the user
}

// A file picked on the phone and sent in a multipart/form-data body
// (React Native's FormData file shape).
export interface UploadFile {
  uri: string;
  name: string;
  type: string; // MIME type, e.g. "image/jpeg" or "application/pdf"
}

// ---------------------------------------------------------------------------
// Courses, assignments and materials
// ---------------------------------------------------------------------------

export interface Assignment {
  id: string;
  courseId: string;
  courseCode: string;
  title: string; // "Problem Set 4"
  shortTitle: string; // "PS 4", used on badges and cards
  dueAt: string;
}

// A course in the student's list (Home, Switch class).
export interface StudentCourseSummary {
  id: string;
  code: string; // "67-272"
  name: string; // "Application Design and Development"
  section: string; // "Sec 1"
  teacherName: string;
  nextDue: string | null; // preformatted badge, e.g. "PS 4 · Thu"
  currentAssignmentTitle: string | null;
}

// A course with counts. joinCode is only sent to the course's teacher.
export interface Course {
  id: string;
  code: string;
  name: string;
  section: string;
  semester: string; // "Fall 2026"
  teacherName: string;
  materialCount: number;
  studentCount: number;
  joinCode?: string;
}

export interface Semester {
  name: string;
  isCurrent: boolean;
  courses: Course[];
}

export interface CourseSettings {
  hintsOnly: boolean;
  useSolutionKeys: boolean;
  citeMaterials: boolean;
  deadlineReminders: boolean; // turns reminders on for every student in the course
}

export type HelpLevel = "info" | "learning" | "practice" | "assessment" | "solution";
export type MaterialKind = 'slides' | 'notes' | 'homework' | 'syllabus' | 'photo' | 'other';

export type MaterialStatus = 'processing' | 'ready' | 'failed';

export interface Material {
  id: string;
  courseId: string;
  title: string;
  kind: MaterialKind;
  sizeBytes: number;
  restricted: boolean; // solution keys and rubrics; never sent to students
  // How Nudge helps with it: info answers directly (syllabus), learning explains (lectures, readings),
  // practice guides without final answers (homework, activities), assessment never helps solve (quizzes,
  // exams), solution is a private key: never shown, quoted or mentioned, only used to check work.
  helpLevel: HelpLevel;
  status: MaterialStatus;
  progress: number; // 0-100 while processing, 100 when ready
  stage: string | null; // while processing, e.g. "Reading page 16 of 40"
  etaSeconds: number | null; // rough time left while processing
  error: string | null; // why it failed, when status is "failed"
  // What Nudge knows about the file: written by the AI once it's read, editable by the teacher.
  // Nudge lists every file with these, so it can find "lecture 10" even in a file named scan0042.pdf.
  label: string | null; // what the file calls itself: "Lecture 10", "Homework 3"
  summary: string | null; // 1-2 sentences on what it is and covers
  topics: string[];
  dateInFile: string | null; // "2026-11-04": a lecture or due date printed in it
  // Whether it teaches the course's subject, judged by the AI from its text: false for flyers and
  // announcements, whatever their kind. Null until judged. Starter questions only use true.
  courseContent: boolean | null;
  // Signed links that open without logging in, for a few hours. Prefix with the API URL.
  thumbnailPath: string | null; // a JPEG of the first page (PDFs and photos only)
  filePath: string | null; // the whole file
}

export interface MaterialLink {
  url: string; // signed Cloud Storage URL, valid for 15 minutes
  page: number | null; // page to open, when the link comes from a citation
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Chats
// ---------------------------------------------------------------------------

export interface ThreadSummary {
  id: string;
  courseId: string;
  courseCode: string;
  assignmentId: string | null;
  ownerRole: Role; // teacher threads skip "hints only" and dashboard counts
  title: string;
  updatedAt: string;
}

export interface Citation {
  materialId: string;
  title: string; // "Lecture 6"
  page: number;
  kind: MaterialKind | null; // what the source is ("Slide 4" vs "Page 4"); null for answer keys
  helpLevel: Exclude<HelpLevel, "solution"> | null; // how Nudge helps with it; tints the source like its folder
  thumbnailPath: string | null; // a picture of the cited page; signed, opens without logging in for a few hours
}

export type AttachmentType = 'image' | 'pdf';

export type AttachmentSource = 'camera' | 'library' | 'files';

// One-off context for a single question. Not added to course materials.
export interface Attachment {
  url: string; // signed Cloud Storage URL, valid for 15 minutes
  type: AttachmentType;
  source: AttachmentSource;
}

export interface Message {
  id: string;
  threadId: string;
  role: Role | 'nudge'; // who wrote it
  content: string;
  attachment: Attachment | null;
  citations: Citation[];
  createdAt: string;
  flagged: boolean; // a Nudge reply someone has reported
  retryOf: string | null; // a retried reply: the id of its first version. Versions of one reply share it.
}

// ---------------------------------------------------------------------------
// Flags and the teacher dashboard
// ---------------------------------------------------------------------------

export type FlagStatus = 'open' | 'resolved';

export interface Flag {
  id: string;
  messageId: string;
  courseId: string;
  assignmentTitle: string | null;
  flagCount: number;
  status: FlagStatus;
  correction: string | null; // the teacher's fix, once resolved
  createdAt: string;
}

export interface DashboardStats {
  questionCount: number; // student questions only
  activeStudents: number;
  flaggedCount: number;
}

export interface TrendingTopic {
  id: string; // the assignment's id, or one made from the topic's key words
  courseId: string;
  courseCode: string;
  section: string; // "Sec 1": named on Home when the teacher has more than one current class or section
  title: string; // "PS 4", or a chat title like "Chain rule vs. u-sub"
  studentCount: number; // different students who chatted about it this week (at least 2)
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export interface StudentStats {
  questionsAsked: number;
  problemsSolved: number;
  photosChecked: number;
}

export interface StudentNotifications {
  deadlineReminders: boolean; // mutes reminders for this student only
  studyNudges: boolean;
}

export interface TeacherStats {
  sectionsNow: number;
  students: number;
  semesters: number;
}

// Teachers don't get deadline reminders.
export interface TeacherNotifications {
  flaggedAnswers: boolean;
  weeklyDigest: boolean;
}

// ---------------------------------------------------------------------------
// Shared endpoints
// ---------------------------------------------------------------------------

// POST /auth/login
export interface LoginRequest {
  email: string;
  password: string;
}
export interface LoginResponse {
  token: string;
  user: User;
}

// POST /auth/signup (responds 202 with a CodeSentResponse: /auth/verify creates the account)
export interface SignupRequest {
  name: string;
  email: string;
  password: string; // at least 8 characters
  role: Role; // students need an @andrew.cmu.edu email
}
export interface CodeSentResponse {
  email: string;
  resendInSeconds: number; // how long until another code can be sent
}

// POST /auth/verify (responds 201 with a LoginResponse)
export interface VerifyEmailRequest {
  email: string;
  password: string; // the one from the sign-up
  code: string; // the 6 digits from the email
}

// POST /auth/resend (responds 202 with a CodeSentResponse)
export interface ResendCodeRequest {
  email: string;
  password: string;
}

// GET /threads?q=
export interface GetThreadsResponse {
  threads: ThreadSummary[];
}

// POST /threads
export interface CreateThreadRequest {
  courseId: string;
  assignmentId?: string;
  title: string;
}
export interface CreateThreadResponse {
  thread: ThreadSummary;
}

// GET /threads/{threadId}
export interface GetThreadResponse {
  thread: ThreadSummary;
  messages: Message[];
}

// POST /threads/{threadId}/messages (multipart/form-data)
export interface SendMessageRequest {
  content: string;
  attachment?: UploadFile; // an image or a PDF
  attachmentSource?: AttachmentSource; // required when attachment is sent
}
export interface SendMessageResponse {
  sentMessage: Message;
  reply: Message;
}

// POST /threads/{threadId}/messages/{messageId}/retry (only the latest reply)
export interface RetryReplyResponse {
  reply: Message; // a new version (retryOf set); the earlier versions stay in the chat
}

// ---------------------------------------------------------------------------
// Student endpoints
// ---------------------------------------------------------------------------

// GET /student/me
export interface GetStudentMeResponse {
  user: User;
  stats: StudentStats;
  notifications: StudentNotifications;
}

// PATCH /student/me (send only the switches that changed)
export interface UpdateStudentMeRequest {
  notifications: Partial<StudentNotifications>;
}
export interface UpdateStudentMeResponse {
  notifications: StudentNotifications;
}

// GET /student/courses
export interface GetStudentCoursesResponse {
  upNext: Assignment | null;
  courses: StudentCourseSummary[];
}

// POST /student/courses/join
export interface JoinCourseRequest {
  joinCode: string; // 6 characters
}
export interface JoinCourseResponse {
  course: StudentCourseSummary;
}

// GET /student/courses/{courseId}
export interface GetStudentCourseResponse {
  course: Course;
  materials: Material[]; // never includes restricted files
}

// GET /student/materials/{materialId}/link
export type GetMaterialLinkResponse = MaterialLink;

// POST /student/messages/{messageId}/flag
export type FlagReason = 'wrong answer' | 'gave away answer' | 'other';

export interface FlagMessageRequest {
  reason: FlagReason;
  note?: string;
}
export interface FlagMessageResponse {
  flag: Flag;
  officeHours: string | null;
}

// ---------------------------------------------------------------------------
// Teacher endpoints
// ---------------------------------------------------------------------------

// GET /teacher/me
export interface GetTeacherMeResponse {
  user: User;
  stats: TeacherStats;
  notifications: TeacherNotifications;
}

// PATCH /teacher/me (send only the switches that changed)
export interface UpdateTeacherMeRequest {
  notifications: Partial<TeacherNotifications>;
}
export interface UpdateTeacherMeResponse {
  notifications: TeacherNotifications;
}

// GET /teacher/courses
export interface GetTeacherCoursesResponse {
  semesters: Semester[];
}

// POST /teacher/courses
export interface CreateCourseRequest {
  code: string;
  name: string; // required, at most 120 characters
  section: string;
  semester: string;
  copyFrom?: {
    courseId: string;
    materials: boolean;
    settings: boolean;
    shiftDeadlines: boolean;
  };
}
export interface CreateCourseResponse {
  course: Course; // includes joinCode
}

// GET /teacher/courses/{courseId}
export interface GetTeacherCourseResponse {
  course: Course; // includes joinCode
  settings: CourseSettings;
  materials: Material[]; // includes restricted files
}

// PATCH /teacher/courses/{courseId} (rename; name is required, at most 120 characters)
export interface UpdateCourseRequest {
  name: string;
}
export interface UpdateCourseResponse {
  course: Course; // includes joinCode
}

// PATCH /teacher/courses/{courseId}/settings (send only the switches that changed)
export type UpdateCourseSettingsRequest = Partial<CourseSettings>;
export interface UpdateCourseSettingsResponse {
  settings: CourseSettings;
}

// POST /teacher/courses/{courseId}/materials (multipart/form-data)
export interface UploadMaterialRequest {
  file: UploadFile;
  kind: MaterialKind;
  restricted: boolean;
}
export interface UploadMaterialResponse {
  material: Material; // starts as "processing"
}

// POST /teacher/materials/{materialId}/retry (read a failed file again)
export interface RetryMaterialResponse {
  material: Material; // back to "processing"
}

// GET /teacher/courses/{courseId}/dashboard
export interface GetDashboardResponse {
  stats: DashboardStats;
  trending: TrendingTopic[];
  needsReview: Flag[];
}

// GET /teacher/trending (Trending this week on teacher Home, current-semester courses)
export interface GetTrendingResponse {
  topics: TrendingTopic[];
}

// GET /teacher/courses/{courseId}/trending/{topicId} (a trending topic, opened from Home)
export interface TopicMaterial {
  id: string;
  title: string;
  kind: MaterialKind;
  pages: number[]; // pages Nudge cited, in order
  citationCount: number; // how many of Nudge's replies this week cited it
}
export interface GetTrendingTopicResponse {
  topic: TrendingTopic;
  questionCount: number; // student questions about it this week
  questions: string[]; // up to 5 recent ones, newest first, without who asked
  overview: string | null; // AI summary of where students get stuck; null if it couldn't be written
  misconceptions: string[];
  materials: TopicMaterial[]; // the assignment's file first, then the files Nudge cited most
}

// GET /teacher/reports (the Reports inbox on teacher Home)
export interface ReportReason {
  reason: FlagReason;
  note: string | null;
  createdAt: string;
}
export interface Report {
  id: string; // the reported reply's message id
  courseId: string;
  courseCode: string;
  topic: string | null; // the assignment, or the chat's title
  question: string | null; // what the student asked
  reply: string;
  reasons: ReportReason[]; // oldest first
  flagCount: number;
  unread: boolean; // not opened by the teacher yet
  createdAt: string; // the latest report
}
export interface GetReportsResponse {
  reports: Report[]; // newest first
  unreadCount: number;
}

// POST /teacher/reports/{messageId}/read (the teacher opened a report)
export interface ReadReportResponse {
  report: Report; // unread is now false
}

// ---- Canvas ----

// GET / PUT / DELETE /teacher/canvas (the teacher's own Canvas account)
export interface CanvasConnection {
  connected: boolean;
  canvasUrl: string | null; // "https://canvas.cmu.edu"
  userName: string | null; // the Canvas account's name
  connectedAt: string | null;
}
export interface CanvasConnectionResponse {
  connection: CanvasConnection;
}
export interface ConnectCanvasRequest {
  canvasUrl: string; // "canvas.cmu.edu" is fine
  token: string; // Canvas > Account > Settings > New access token. Never sent back.
}

// GET /teacher/canvas/courses
export interface CanvasCourse {
  id: string; // Canvas course id
  name: string;
  courseCode: string;
  term: string | null;
  role: string | null; // the teacher's role in Canvas: "teacher" | "ta" | "designer" | "student"
}
export interface GetCanvasCoursesResponse {
  courses: CanvasCourse[];
}

// GET /teacher/canvas/courses/{canvasCourseId}/preview?courseId=
// new: not in Nudge yet · imported: already in this course · skipped: left out before (sync won't add it)
// unsupported: can't be imported (see reason)
export type CanvasItemStatus = "new" | "imported" | "skipped" | "unsupported";
// What an item is; it sets how Nudge helps with it (HelpLevel):
// syllabus -> info · slides, notes, photo, other -> learning · homework, activity -> practice
// quiz -> assessment · solution -> a private answer key or rubric, hidden from students
export type CanvasItemTag =
  | "syllabus" | "slides" | "notes" | "homework" | "activity" | "quiz" | "photo" | "other" | "solution";
// Whether students can open it in Canvas now (modules count). Only published items can be imported,
// except solution keys; auto sync brings in the rest once they're published.
export type CanvasAvailability = "published" | "scheduled" | "unpublished";
export interface CanvasItem {
  key: string; // "file:123", "page:office-hours", "assignment:9": send back in itemKeys and tags
  kind: "file" | "page" | "assignment";
  name: string;
  tag: CanvasItemTag; // Nudge's guess; teachers can change it
  availability: CanvasAvailability;
  availableFrom: string | null; // when a scheduled item opens to students
  status: CanvasItemStatus;
  reason: string | null;
  folder: string | null; // files
  contentType: string | null; // files
  sizeBytes: number | null; // files
  dueAt: string | null; // assignments
  snippet: string | null; // assignments: the start of the instructions
  updatedAt: string | null;
  thumbnailPath: string | null; // files: GET API_URL + path for a JPEG of the first page (no login needed)
  previewPath: string | null; // GET API_URL + path to open the whole thing (no login needed, expires)
}
export interface CanvasModule {
  id: string;
  name: string;
  published: boolean;
  itemKeys: string[];
}
export interface CanvasPreviewResponse {
  course: CanvasCourse;
  syllabus: { status: CanvasItemStatus; reason: string | null; previewPath: string | null };
  items: CanvasItem[];
  modules: CanvasModule[]; // empty when the course doesn't use modules
  maxFiles: number; // most files one import brings in
  warnings: string[];
}

// POST /teacher/courses/{courseId}/canvas/import (202: files are read in the background)
export interface CanvasImportRequest {
  canvasCourseId: string;
  syllabus?: boolean | null; // leave out: import it if it's new
  itemKeys?: string[] | null; // leave out: every new published item that isn't a solution key
  tags?: Record<string, CanvasItemTag> | null; // the teacher's corrections, by item key
  autoSync?: boolean; // default false
}
export interface CanvasImportResponse {
  materialsImported: number;
  materialsUpdated: number; // a changed syllabus read again
  assignmentsImported: number;
  assignmentsUpdated: number; // changed due dates or titles
  skipped: number; // files that can't be imported, assignments with no due date or instructions
  warnings: string[];
}

// GET / PATCH / DELETE /teacher/courses/{courseId}/canvas, POST .../canvas/sync
export interface CanvasLink {
  canvasCourseId: string;
  canvasCourseName: string;
  autoSync: boolean;
  syncedAt: string | null;
  lastError: string | null; // why the last sync failed
}
export interface CanvasLinkResponse {
  link: CanvasLink | null; // null: not linked to Canvas
}
export interface UpdateCanvasLinkRequest {
  autoSync: boolean;
}
export interface CanvasSyncResponse {
  result: CanvasImportResponse;
  link: CanvasLink;
}

// PATCH /teacher/materials/{materialId}. Send only what changes; "" or null clears a label, summary or date.
export interface UpdateMaterialRequest {
  helpLevel?: HelpLevel;
  label?: string | null; // up to 60 characters
  summary?: string | null; // up to 600 characters
  topics?: string[]; // up to 8, each up to 60 characters
  dateInFile?: string | null; // "YYYY-MM-DD"
}
// POST /teacher/materials/{materialId}/summarize: Nudge reads the file again and rewrites the
// label, summary, topics and date (replacing edits). Returns UpdateMaterialResponse.
export interface UpdateMaterialResponse {
  material: Material;
}
