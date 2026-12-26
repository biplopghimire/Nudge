# Nudge

Nudge is a mobile study assistant that answers students' questions using only their course's own materials. Teachers
upload slides, notes, homework and syllabi, or import them from Canvas. Students ask questions, or snap a photo of their
work, and get replies that cite the exact file and page they came from. Teachers decide how Nudge helps, for example
giving hints only instead of final answers, and see what their students are asking about.

Built for 67-443 Mobile App Development, Fall 2026, Carnegie Mellon University.

<img width="1800" height="1080" alt="team09_poster" src="https://github.com/user-attachments/assets/dbc406a3-7835-4e0a-a8f4-f996be5c7c39" />

## Setup

Run Nudge on your iPhone with the **Expo Go** app. There is no Xcode project to build and **no Team ID or bundle ID to
change**. The app talks to our live backend on Google Cloud Run, so you don't need to run a server, database or API
key. A phone is the best way to try Nudge: snapping a photo of your work for a question needs a real camera.

### What you need

- An iPhone with **Expo Go** installed from the App Store
- A computer with **Node.js 20 or newer** (`node -v` to check)

### Run the app on your phone

On your computer:

```bash
git clone https://github.com/biplopghimire/Nudge.git
```

```bash
cd Nudge/nudge-app
```

```bash
npm install
```

```bash
npx expo start --tunnel
```

`--tunnel` lets the phone load the app over any network, including CMU-SECURE and eduroam, which block phones from
reaching a laptop directly. The first time, Expo may ask to install `@expo/ngrok`; answer yes.

When the QR code appears, scan it with the iPhone's **Camera** app and tap the banner to open it in Expo Go. The first
load takes a minute while the app bundles.

On a home network where the phone and computer share the same Wi-Fi, plain `npx expo start` also works and loads
faster.

### Try it out

Nudge has two roles: teacher and student. Data on the live backend is shared by everyone who uses it.

| Role | Email | Password |
|---|---|---|
| Teacher | `profh@andrew.cmu.edu` | `password` |
| Student | `demostudent@gmail.com` | `password` |

**Start with the demo accounts.** They come ready to use: the demo teacher has a course already set up with its
materials, and the demo student has already joined it.

1. **Sign in as the student** and open the course.
2. **Ask a question** about the course material, or attach a photo of some work taken with the camera. The reply cites
   the file and page; tap the citation to open it.
3. **Report a reply** with the button under it, and try Retry, past chats and search.
4. **Sign out** from the Profile tab and **sign in as the teacher.** See the report in the reports inbox on the Courses tab, this week's
   trending topics, and the hints-only switch on the course screen.

**Then create a course and import from Canvas.** Either add a new course to the demo teacher, or tap
**Create account** on the welcome screen to make a new teacher and a new student, which also tests signing up.
   Nudge emails a 6-digit code to finish signing up, and students need an `@andrew.cmu.edu` address.

1. **Create a course** from the Courses tab. We recommend **Import from Canvas** on the new-course screen: it brings in
   a Canvas course's syllabus, files and deadlines in one step, so Nudge has real material to answer from.
   - The first time, Nudge walks you through making a Canvas access token (Canvas › Account › Settings › New Access
     Token) and connecting it. It uses canvas.cmu.edu, and any course you're in works, as a student or a TA.
   - Pick a course, choose what to bring in on the preview, and create the course. Imported files are processed in
     the background.
2. **Or upload a file yourself:** any PDF from the Files app, or a photo of notes. A sample lecture is in the repo at
   [`nudge-api/samples/lecture-7-integration-by-parts.pdf`](nudge-api/samples/); AirDrop it to the phone to use it.
   It shows as processing, then ready, usually within a minute.
3. **Note the 6-letter join code** on the course screen, then sign out.
4. **Sign in as a student** (the demo student or your new one), join with the code, and ask about the new material.

### If something goes wrong

| Problem | Fix |
|---|---|
| Scanning the QR code does nothing, or Expo Go times out | Make sure you started with `--tunnel`; stop Expo and run `npx expo start --tunnel` again |
| Expo Go says the project needs a newer version | Update Expo Go from the App Store |
| The app shows old code or a red error screen after pulling | Stop Expo and run `npx expo start --tunnel --clear` |
| The app can't reach Nudge | Check that `nudge-app/.env.local` doesn't exist (it points the app at a local backend). Delete it and restart Expo |
| iOS asks to let Expo Go find devices on your local network | Tap Allow. If you tapped Don't Allow, turn it on in Settings › Expo Go › Local Network |

Shake the phone to open the developer menu, where you can reload the app. To run Nudge in the iOS simulator instead,
see the [appendix](#appendix-running-in-the-ios-simulator).

### Run the tests

App (Jest, 31 test files):

```bash
cd nudge-app && npm test
```

Backend (pytest, in-memory, no database or keys needed):

```bash
cd nudge-api && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt && pytest
```

CI runs both on every pull request, along with type checking and linting, and fails if line coverage drops under 90%.
App coverage counts the files the tests load: mostly `src/lib` and the components. Screens are checked by type checking
and by hand, not by unit tests.

### Run the backend yourself (optional)

Only needed to change backend code. This runs the API on mock data: in-memory, reset on restart, with canned AI replies
and the example accounts listed in [`nudge-api/README.md`](nudge-api/README.md#example-accounts) (any password works).

```bash
cd nudge-api && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 0.0.0.0
```

Then create `nudge-app/.env.local` with `EXPO_PUBLIC_API_URL=http://localhost:8000` and restart with
`npx expo start --clear`. On a phone, use your Mac's Wi-Fi address (`ipconfig getifaddr en0`) instead of `localhost`.
To run the real engine locally (Postgres, Gemini and real logins), see [`nudge-api/README.md`](nudge-api/README.md).

## Features

### Version 1 (November 9)

- Student and teacher sign in
- Create a course with a join code; join with a 6-character code
- Upload materials (PDFs and photos), processed into searchable chunks
- Chat grounded in course materials, with citations
- "Hints only" teacher setting
- Photos and PDFs in chat (camera, photo library and files)
- Open cited files
- Past chats and class switching
- Report a wrong answer; teachers see reports on Home
- Student home with an "Up next" card and course list
- Student profile and stats

### Version 2 (December 4)

We rebuilt the V2 list from six user tests; [Design and technical decisions](#design-and-technical-decisions) explains
what they changed.

- **Canvas sync:** import the syllabus, files and deadlines from Canvas, with a preview to pick from and auto sync
- **Report a wrong answer:** a report button under every reply, next to Retry, with a reason and an optional note
- **Teacher home:** reported answers, this week's trending topics and the teacher's own chats with Nudge
- **Hints-only switch, easy to find:** on the course screen and in course setup instead of buried in Options
- **Reports inbox:** reported answers on the teacher's home, with an unread badge
- **"View slide" button:** citations are a button with a thumbnail of the cited page

### Stretch goals we finished

- **Solution keys:** Nudge uses them to check a student's work without ever revealing the answer
- **Course sidebar:** search courses and switch between them, for teachers with many classes
- **Past chats and search:** chats grouped by Today, This week and Earlier, with search
- **Upload status:** files Nudge couldn't read are listed with a Retry button, and every file gets a short summary
  of what Nudge read
- **Help level per file:** teachers mark each file as info, learning, practice or assessment, which sets how much
  Nudge gives away
- **Retry a reply:** ask Nudge again; a reported reply stays visible next to the new one
- **Trending topic details:** student and question counts, example questions and an AI summary for each topic
- **Timeouts:** AI calls give up after 45 seconds instead of hanging

### Known limitations

- Notification switches are saved, but no notifications are sent yet.
- The app needs a connection; nothing is saved for offline use.
- Reusing a past course works in the backend (`copyFrom` on `POST /teacher/courses`), but the app has no screen for it.

### What's next

- **Agentic help for coding classes:** read a student's GitHub repo, run the tests, confirm what's causing the bug,
  then guide the student to it.
- **Ready for a real class:** a class roster for joining, password reset, usage
  limits per student and course, and separate production and development backends.
- **Notifications that are sent,** offline access, and the remaining stretch goals: shorter answers, a data-saving
  mode, answers in other languages and better scanning.

## Design and technical decisions

### Design

- **Trust features had to be visible.** In our six user tests, the features that make Nudge safe to rely on (reporting
  a wrong answer, the hints-only switch, the teacher's reports, and the citations themselves) were the slowest or
  failed tasks. V2 moved the report button next to Retry under every reply, put the hints-only switch on the course
  screen and in course setup, gave teachers a reports inbox with an unread badge, and turned citations into a "View
  slide" button with a thumbnail of the page.
- **Always cite.** We removed the teacher's cite-materials switch: every answer cites the file and page it came from,
  so students can check it against the source.
- **Keep reported answers.** Retry keeps every version of a reply with a switcher, so an answer a student reported
  doesn't disappear before the teacher sees it.
- **Students name files loosely.** Feedback showed students asking about "lecture 10" or "yesterday's lecture", and Nudge
  sometimes said it couldn't see a file or sent them to Canvas. Now each file gets a label, a short summary, its topics and any date
  printed in it when it's processed, which costs one small extra AI call per file. Nudge matches loose names and dates
  like "yesterday" against them, and never sends students to Canvas. Teachers can edit what Nudge wrote.
- **Canvas import that a teacher can trust.** Teachers see what an import would bring in and pick from it, with a
  preview of each file. Items are tagged by type, solution keys are left out unless picked, only published items come
  in, and grades never do. Auto sync is a switch, and connecting walks teachers through making a Canvas token with
  screenshots.
- **Built for courses with many files.** Materials are sorted into folders by what they are, and files still
  processing or that failed show above the folders so they aren't hidden.
- **Teachers and students get different rules.** "Hints only" and the help levels apply to student chats only; a
  teacher asking Nudge gets full answers, and teacher chats are left out of trending topics and dashboard counts.

### Technical

- **The app never talks to Gemini directly.** Every request goes through our FastAPI backend, so API keys never ship in
  the app, and the rules that protect answers (hints only, help levels, solution keys) are enforced on the server
  where a student can't get around them.
- **Answers come only from the course (RAG).** Each question searches the course's own chunks two ways, by meaning
  (pgvector) and by exact words (Postgres full-text search), and merges the results. Keyword search catches exact
  terms like "Problem 3" that a meaning search can miss. Details are in [How it works](#how-it-works).
- **Supabase Postgres instead of Firebase.** Nudge's data is relational (students in courses, courses with files and
  chats), and search needs both vectors and full-text search. Firestore has no joins and no full-text search. Google's
  own Postgres (Cloud SQL) has no free tier, while Supabase is real Postgres with pgvector for free. Moving to Cloud SQL
  later only means changing `NUDGE_DATABASE_URL`.
- **Model choice was tested, not guessed.** We ran Gemini 4 Hydrogen, Neon and Carbon against our previous model and
  3.8 Flash on the same five cases from a real lecture, with Nudge's own prompts and second check. Hydrogen gave
  noticeably better coaching at about 1.8 times the cost per reply, so it answers questions. Reading files stays on
  3.5 Flash-Lite: it read the lecture in 2.8 seconds against Hydrogen's 9.8, at about a ninth of the cost, with the
  same quality. None of the models
  gave away an answer.
- **Files are read by Gemini, not plain text extraction.** Slides, scans and handwriting become clean text with math as
  LaTeX. Long PDFs go in 8-page parts, and the app shows progress, the reason if a file fails, and Retry.
- **A second check on strict replies.** For practice and assessment files, and whenever a solution key was used, code
  checks look for mentions of an answer key and for text copied from one, then Gemini reviews the reply and rewrites
  it if it gives too much away. If the rewrite still fails, a safe guiding reply is sent instead.
- **Solution keys never leave the server.** They're stored as restricted chunks in a separate storage folder, never
  listed for students, never cited, and only searched to check a student's own work when the teacher allows it.
- **Built to survive an overloaded AI.** Gemini calls time out after 45 seconds and fall back to backup models in
  order. If every model is down, the API returns a "Nudge is busy" error without saving a half-finished chat.
- **Tests never call Gemini.** The AI is mocked in tests, so they're free and repeatable, and CI requires 90% line
  coverage on both the app and the API.
- **Interfaces with mock versions.** The database, AI, file storage and sign-in each sit behind an interface (see
  [Code structure](#code-structure)). The whole backend runs on mocks with no keys, and every API test runs against
  both the in-memory and the Postgres version.
- **One set of types for app and backend.** [`nudge-api/nudge-types.ts`](nudge-api/nudge-types.ts) defines every
  request and response, so an API change shows up as a type error in the app.
- **Libraries over hand-rolled UI.** The app builds on HeroUI Native, Gorhom bottom sheets, Skia and Lottie for its
  components and animations, and TanStack Query for loading and caching data.
- **Private by default.** Files open through 15-minute signed links, Canvas tokens are stored encrypted, and the login
  token is kept in the phone's secure storage.
- **Shipping.** CI runs type checking, linting and both test suites on every pull request; every merge to `main`
  that changes the backend migrates the live database and then deploys the API to Cloud Run.

## How it works

| Piece | Technology | Role |
|---|---|---|
| App | React Native (Expo), TypeScript | What students and teachers use. Talks only to our backend. |
| Backend | Python (FastAPI) on Google Cloud Run | Logins, courses, chats and uploads. Talks to the other services. |
| File storage | Google Cloud Storage | Original files: PDFs, slides, notes and photos. Private; opened through 15-minute signed URLs. |
| Database | Postgres + pgvector (Supabase) | Users, courses, chats and settings, plus the text chunks and embeddings the AI searches. |
| AI | Gemini API | Embeddings, reading photos and page images, and writing Nudge's replies. |

### Answering a question (RAG)

1. **On upload**, each page is converted to clean text by Gemini (math as LaTeX), split into chunks (one per slide,
   problem or section, up to ~400 words), labeled with the file title and heading, embedded with `gemini-embedding-2`
   (768 dimensions), and saved to the `chunks` table.
2. **On a question**, the backend embeds the question and runs two searches over the course's unrestricted chunks: by
   meaning (pgvector cosine distance) and by keyword (Postgres full-text search). The results are merged and the best 6
   to 8 chunks are kept.
3. **Gemini** gets the question, any attachment (photo or PDF), the chunks, the current assignment's text and the
   course settings, and is told to use only the course material, match its notation, cite file and page, admit when
   the material doesn't cover something, and give only hints when "hints only" is on. "Hints only" applies to student
   chats only; a teacher asking Nudge a question gets full answers.
4. **The app** shows the reply with tappable citations that open the cited file.

Solution keys are stored as restricted chunks. They are only searched when a student sends their own work and the
teacher has turned on "Use solution keys", and Gemini uses them to find the mistake without ever showing them.

A chat attachment (a photo or a PDF) is one-off context for that question only. It is passed to Gemini with the
question, but it is not chunked, embedded or added to the course materials.

## Code structure

**App** (`nudge-app/src`)

| Folder | What's in it |
|---|---|
| `app/` | Screens, one file per route (Expo Router): `(auth)`, `(student)`, `(teacher)`, `chat/` |
| `components/` | Reusable views, grouped by area: `chat`, `course`, `teacher`, `home`, `ui`, `brand` |
| `lib/` | Logic with no UI: the API client (`api.ts`), TanStack Query hooks (`queries.ts`), sign-in state (`auth.tsx`), formatting and validation |

The app and backend share one set of request and response types, [`nudge-api/nudge-types.ts`](nudge-api/nudge-types.ts),
so a change to the API shows up as a type error in the app.

**Backend** (`nudge-api/app`)

| Folder | What's in it |
|---|---|
| `routers/` | HTTP endpoints, kept thin: they check input and call a service |
| `services/` | The logic: chat, ingestion, Canvas, trending topics, teacher and student views |
| `repositories/` | Data access behind one interface (`Repository` in `base.py`) with an in-memory and a Postgres version |
| `integrations/` | Outside services behind interfaces: `AIClient` (Gemini or a mock), `StorageClient` (Cloud Storage, local disk or a mock), `AuthProvider` (JWT or mock) |

Each interface is an abstract base class, the Python equivalent of a Swift protocol. Services depend only on the
interfaces, so tests and local development swap in the mocks without touching the services.

**On the phone**

- **TanStack Query** caches backend responses while the app is open, so going back to a screen is instant.
- **expo-secure-store** stores the login token.
- **expo-camera**, **expo-image-picker** and **expo-document-picker** attach photos and PDFs to a question.
- **expo-file-system** reads photos and PDFs before they are uploaded.

## Secrets

API keys, Canvas tokens and service-account keys are never committed. Keep them in a local `.env` file (ignored by
git). Canvas tokens are stored encrypted.

## Team

Team 9, 67-443 Mobile App Development, Fall 2026: Biplop Ghimire, Mandi Niu and Martin Jimenez.

## API overview

The backend is a FastAPI app in [`nudge-api/`](nudge-api/), live at
**https://nudge-api-214919077406.us-east1.run.app** with interactive docs at
[`/docs`](https://nudge-api-214919077406.us-east1.run.app/docs).

Every request except the `/auth` ones sends `Authorization: Bearer {token}`. Students use `/student/...` and
teachers use `/teacher/...`; each rejects the other role's token. The chat endpoints under `/threads` accept either role
and check access inside: students can open chats in courses they're enrolled in, teachers in courses they teach.

**Sign in**

| Method | Path | Description |
|---|---|---|
| POST | `/auth/login` | Sign in as a student or teacher |
| POST | `/auth/signup` | Start a sign-up: emails a 6-digit code (students need an `@andrew.cmu.edu` address) |
| POST | `/auth/verify` | Enter the code: creates the account and signs in |
| POST | `/auth/resend` | Email a new code, at most once a minute |

**Chats** (both roles)

| Method | Path | Description |
|---|---|---|
| GET | `/threads` | Your past chats, newest first (`?q=` searches titles) |
| POST | `/threads` | Start a chat in a course, optionally tied to an assignment |
| GET | `/threads/{threadId}` | One chat and all its messages, with citations |
| POST | `/threads/{threadId}/messages` | Ask a question with an optional image or PDF (multipart) and get Nudge's reply |
| POST | `/threads/{threadId}/messages/{messageId}/retry` | Ask again for the chat's latest reply; a reported reply stays |

**Student**

| Method | Path | Description |
|---|---|---|
| GET | `/student/me` | The signed-in student, their stats and notification switches |
| PATCH | `/student/me` | Turn notification switches on or off |
| GET | `/student/courses` | The "Up next" assignment and the student's courses with due badges |
| POST | `/student/courses/join` | Join a course with a 6-character code |
| GET | `/student/courses/{courseId}` | One course and its materials (never restricted files) |
| GET | `/student/materials/{materialId}/link` | A 15-minute link to open a file |
| POST | `/student/messages/{messageId}/flag` | Report a Nudge reply |

**Teacher**

| Method | Path | Description |
|---|---|---|
| GET | `/teacher/me` | The signed-in teacher, profile counts and notification switches |
| PATCH | `/teacher/me` | Turn notification switches on or off |
| GET | `/teacher/courses` | Courses grouped by semester, newest first |
| POST | `/teacher/courses` | Create a course and get its join code (`copyFrom` reuses a past course) |
| GET | `/teacher/courses/{courseId}` | One course with its join code, settings and all materials |
| PATCH | `/teacher/courses/{courseId}/settings` | Change hints only, solution keys, citations and deadline reminders |
| POST | `/teacher/courses/{courseId}/materials` | Upload a PDF or photo (multipart); starts as `processing`, then `ready` |
| PATCH | `/teacher/materials/{materialId}` | Change a file's help level, or mark it as a solution key |
| POST | `/teacher/materials/{materialId}/summarize` | Have Nudge reread a file and rewrite its label, summary, topics and date |
| POST | `/teacher/materials/{materialId}/retry` | Process a file that failed again, without uploading it again |
| GET | `/teacher/materials/{materialId}/link` | A 15-minute link to open a course file |
| GET | `/teacher/courses/{courseId}/dashboard` | Question count, active students, report count, trending topics and answers to review |
| GET | `/teacher/trending` | This week's trending topics across current-semester courses (student chats only) |
| GET | `/teacher/courses/{courseId}/trending/{topicId}` | One topic: counts, anonymous example questions, cited files and an AI summary |
| GET | `/teacher/reports` | Reported replies across your courses, newest first, with the unread count |
| POST | `/teacher/reports/{messageId}/read` | Mark a reported reply as read |

**Canvas** (teacher)

| Method | Path | Description |
|---|---|---|
| GET / PUT / DELETE | `/teacher/canvas` | The teacher's Canvas connection (connect with an access token) |
| GET | `/teacher/canvas/courses` | The teacher's Canvas courses, newest first |
| GET | `/teacher/canvas/courses/{canvasCourseId}/preview` | Everything an import would bring in, to pick from |
| POST | `/teacher/courses/{courseId}/canvas/import` | Import the picked syllabus, files and deadlines, and link the course |
| GET / PATCH / DELETE | `/teacher/courses/{courseId}/canvas` | The course's Canvas link and its auto sync switch |
| POST | `/teacher/courses/{courseId}/canvas/sync` | Sync now: new files and deadlines, changed due dates, a changed syllabus |

A few more endpoints aren't called by the app directly and are hidden from the docs: signed links for file and
thumbnail downloads (`/materials/files/...`, `/materials/thumbnails/...`, `/canvas/previews/...`,
`/canvas/thumbnails/...`) and `POST /canvas/sync-due`, which Cloud Scheduler calls to run auto sync.

## Data model

Postgres with pgvector; the full schema is [`nudge-api/db/schema.sql`](nudge-api/db/schema.sql).

| Table | What it holds |
|---|---|
| `users` | Students and teachers: name, email, role, password hash, notification switches |
| `pending_signups` | Sign-ups waiting for their emailed code (stored as a hash). The `users` row is made once it's entered |
| `courses` | Course code, section, semester, teacher, join code, office hours and the course settings (`hints_only`, `use_solution_keys`, `cite_materials`, `deadline_reminders`) |
| `enrollments` | Which students are in which courses |
| `materials` | Uploaded files: title, kind, size, storage path, `restricted` (solution keys), processing status and progress, help level, and the AI's summary, topics, label and date |
| `assignments` | Deadlines: title, short title for badges, due date, and the assignment's file if uploaded |
| `chunks` | Searchable pieces of each file: page, heading, text, a `vector(768)` embedding (HNSW index) and a generated `tsvector` for keyword search (GIN index) |
| `threads` | Chats: owner, course, optional assignment, title, and `owner_role` (teacher chats are left out of trending topics and dashboard counts) |
| `messages` | Questions and replies: role, text, attachment (`image` or `pdf`, from `camera`, `library` or `files`), citations, and `retry_of` for retried replies |
| `flags` | Reported replies: reason (`wrong answer`, `gave away answer` or `other`), note, status, and whether the teacher has seen it |
| `trending_topics` | Topics students asked about most this week, per course |
| `canvas_connections` | Each teacher's Canvas address and encrypted access token |
| `canvas_links` | Which Canvas course a Nudge course syncs with, auto sync, last sync, and which Canvas items were imported |

Course files live in the `nudge-course-files` Cloud Storage bucket:

```
courses/{courseId}/materials/{materialId}/{fileName}    teacher materials
courses/{courseId}/restricted/{materialId}/{fileName}   solution keys
uploads/{userId}/{attachmentId}.{ext}                   photos and PDFs sent in chat
```

## Appendix: Running in the iOS simulator

Use this if you'd rather not use a phone. You need a Mac with **Xcode** and an iOS simulator; open Xcode once so it
finishes installing its components.

1. Follow [Run the app on your phone](#run-the-app-on-your-phone) up to `npm install`.
2. Run `npx expo start` (no `--tunnel` needed) and press **`i`** when the QR code appears. Expo opens the simulator,
   installs Expo Go in it the first time, and loads Nudge.
3. Follow [Try it out](#try-it-out). To get a PDF into the simulator, drag it onto the simulator window and save it to
   Files. The simulator has no camera, so attach work from the photo library or Files.

| Problem | Fix |
|---|---|
| Pressing `i` does nothing | Open the Simulator app first (Xcode › Open Developer Tool › Simulator), then press `i` again |
| Expo asks to update Expo Go in the simulator | Accept; it installs the version this project needs |
| The app shows old code or a red error screen | Stop Expo and run `npx expo start --clear` |

Press `Cmd+D` in the simulator for the developer menu.
