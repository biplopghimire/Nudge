# Nudge API

FastAPI backend for Nudge. All endpoints below are implemented. The Nudge engine (Postgres + pgvector search, Gemini, Cloud Storage, real login) is live on Cloud Run. By default it runs on mocks locally, so it also works with no accounts or keys.

## Live

**https://nudge-api-214919077406.us-east1.run.app** ([docs](https://nudge-api-214919077406.us-east1.run.app/docs))

Runs on Google Cloud Run (`us-east1`) as the `nudge-backend` service account, with Supabase Postgres + pgvector,
Gemini, the private `nudge-course-files` bucket and real login. Sign up with `POST /auth/signup`, then
`POST /auth/verify` with the emailed code.

## Run it

```bash
cd nudge-api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

That runs on mocks (in-memory data, canned AI replies). To run the real engine locally:

1. **Postgres with pgvector:** install [Postgres.app](https://postgresapp.com) (pgvector is included) and start it, then `createdb nudge`.
2. **`.env`** (copy `.env.example`):
   ```
   NUDGE_REPOSITORY=postgres
   NUDGE_DATABASE_URL=postgresql:///nudge
   NUDGE_AI=gemini
   NUDGE_GEMINI_API_KEY=your key from https://aistudio.google.com/apikey
   NUDGE_STORAGE=local
   NUDGE_AUTH=jwt
   NUDGE_JWT_SECRET=a long random string (see .env.example)
   NUDGE_SEED_PASSWORD=a password for the example accounts
   ```
3. **Tables and example data:** `python -m scripts.db setup` (embeds the example chunks with Gemini).
4. `uvicorn app.main:app --reload`, then in another terminal `python -m scripts.smoke`. It uploads `samples/lecture-7-integration-by-parts.pdf` as Prof. H, waits for processing, and asks four questions as Sam, printing each reply and its citation chips.

- Interactive docs: http://localhost:8000/docs
- From the Expo app on a phone, use your computer's LAN IP, for example `uvicorn app.main:app --reload --host 0.0.0.0`, then call `http://192.168.x.x:8000`.
- Tests: `pytest`. `pytest --cov` also reports coverage of `app/` and fails under 90%, as CI does. To also run every API test against Postgres: `createdb nudge_test`, `NUDGE_DATABASE_URL=postgresql:///nudge_test python -m scripts.db reset`, then `NUDGE_TEST_DATABASE_URL=postgresql:///nudge_test pytest`. `tests/test_examples.py` checks every endpoint returns the same shape as its example JSON file (planned endpoints are skipped).

### Example accounts

With `NUDGE_AUTH=mock` (the default) any non-empty password works and the token is `mock-{userId}`.
With `NUDGE_AUTH=jwt` they use `NUDGE_SEED_PASSWORD`, and new accounts come from `POST /auth/signup`.
With `NUDGE_EMAIL=mock` (the default) no email is sent: the sign-up code is printed in the server's console.

| Email | Role | Notes |
|---|---|---|
| `samlee@andrew.cmu.edu` | student | In 67-272 Sec 1 and 15-213, has 4 chats |
| `alexchen@andrew.cmu.edu` | student | In 67-272 Sec 1 and Sec 2 |
| `ppatel@andrew.cmu.edu` | student | In 67-272 Sec 1 |
| `profh@cmu.edu` | teacher | Teaches 67-272 (join code `K7M4QX`), has past semesters to reuse and 1 chat |
| `profk@cmu.edu` | teacher | Teaches 15-213 (join code `H2QW9D`) |

With `NUDGE_REPOSITORY=memory`, data resets when the server restarts and uploads stay "processing" for 5 seconds. With Postgres, `python -m scripts.db seed` resets the data.

## How the code is organized

```
app/
  main.py            creates the FastAPI app
  config.py          settings from env vars / .env (see .env.example)
  deps.py            picks mock or real implementations, gives services to routers
  errors.py          {"error", "message"} error responses
  domain.py          internal records, one per database table (snake_case)
  routers/           HTTP only: parse the request, call a service
    auth.py  threads.py  student.py  teacher.py  canvas.py
  services/          the app's logic: permissions, rules, building responses
    threads.py       chats for both roles: access checks, attachments, saving messages
    student.py  teacher.py  auth.py
    chat.py          RAG: embed, search two ways, merge, ask the AI, cite
    ingestion.py     uploaded file -> page text -> chunks -> embeddings
    canvas.py        Canvas: teachers' connections, preview, import, course links and auto sync
    views.py         domain records -> API responses
  schemas/           request/response models, camelCase JSON (same names as nudge-types.ts)
  repositories/      all database access
    base.py          the contract: every query the services need
    memory.py        in-memory version
    postgres.py      Postgres + pgvector
    seed.py          example data, same IDs as the JSON files
    pg_seed.py       loads the example data into Postgres
  integrations/      outside services, each an interface + a mock
    ai.py            the AI interface, Nudge's instructions, mock AI
    gemini.py        Gemini: embeddings, PDF transcription, replies; timeouts and model fallback
    storage.py       file storage: in-memory mock, local disk, Google Cloud Storage
    auth.py
    email.py         sign-up codes: Resend, or a mock that prints to the console
    canvas.py        Canvas LMS: courses, syllabus, files, assignments (read only), and a mock course
    secrets.py       encrypts stored Canvas tokens
db/schema.sql        Postgres tables (Part 3 plus the columns the API needs)
scripts/db.py        create the tables and load example data
scripts/smoke.py     end-to-end check against a running server
scripts/gcp_setup.sh one-time Google Cloud permissions
scripts/deploy.sh    deploy to Cloud Run (GitHub runs it on every merge to main)
scripts/setup-github-deploy.sh  one-time Google Cloud access for those GitHub deploys
Dockerfile           the Cloud Run container
samples/             a 4-page lecture PDF for testing uploads
```

A request goes **router → service → repository / integrations**. Services only use the interfaces in `repositories/base.py` and `integrations/`, so replacing a mock never touches the logic.

## How the engine works

**Upload** (`services/ingestion.py`, runs in the background after `POST /teacher/courses/{id}/materials`):
the file is saved to storage, Gemini transcribes each page to text (PDFs are sent in parts of 8 pages, math as LaTeX),
each page is split into chunks of at most 400 words labeled like "Lecture 7, page 2 (Choosing u)", the chunks are
embedded with `gemini-embedding-2` (768 numbers) and saved. The material goes from `processing` to `ready` (or `failed`).

**Question** (`services/chat.py`): the question is embedded and searched two ways in the course's chunks (pgvector
cosine distance, and Postgres full-text search on any shared word). The two rankings are merged, and the best 8 chunks
go to Gemini as numbered sources with Nudge's rules (`integrations/ai.py`: course material only, hints only when the
setting is on, never reveal solution keys). Gemini returns the reply and which sources it used; those become the
citation chips. Solution keys are only searched when a student sends their own work.

**Accounts** (`NUDGE_AUTH=jwt`): passwords are stored as salted scrypt hashes, and login returns a token signed with
`NUDGE_JWT_SECRET` that lasts 30 days. `POST /auth/signup` saves a pending sign-up and emails a 6-digit code;
the account is created when `POST /auth/verify` gets the code back. Students need an `@andrew.cmu.edu` address (no
`+` or dots, so one inbox is one account); teachers can use any address. Only a scrypt hash of the code is stored. It
lasts 10 minutes, allows 5 tries, and can be resent once a minute. Accounts made before this didn't need a code and
still work.

**Reliability:** every Gemini call has a timeout. When a model is overloaded (503) or times out, the next model in the
list is tried, then the whole list once more. If all fail, the API answers `503 nudge_busy` and nothing is saved.

## Canvas

All of it is in `services/canvas.py`; Nudge only ever reads from Canvas.

**Connecting.** Each teacher connects their own Canvas account: they make an access token in Canvas (Account >
Settings > Approved Integrations > New Access Token) and paste it in the app with their Canvas address.
`PUT /teacher/canvas` checks it with Canvas, then stores it encrypted (`integrations/secrets.py`, key from
`NUDGE_CANVAS_SECRET` or `NUDGE_JWT_SECRET`). The token is never sent back. The address must be public `https`.

**Previewing and importing.** `GET /teacher/canvas/courses/{id}/preview` lists everything that could come in as
items: files, Canvas Pages and assignments (with the start of their instructions), plus the course's modules. Each
item has a tag (what it is), its availability to students in Canvas (`published`, `scheduled`, `unpublished`; an
item that's only in unpublished or not-yet-open modules isn't available either), a status against the Nudge course,
and links for a first-page thumbnail (`/canvas/thumbnails/...`, drawn with pdfium and cached in storage) and a full
preview (`/canvas/previews/...`). Those links are signed and expire after three hours, so the app can load them
without a login header. `POST /teacher/courses/{id}/canvas/import` brings in the picked items: files are downloaded
and read in the background, pages are saved as HTML, and assignments become deadlines plus an HTML material with
their instructions, linked to the deadline (so chats about it know what it asks and how strict to be). Only
published items can come in, so nothing reaches students early; solution keys are the exception (they stay hidden).
At most `NUDGE_CANVAS_MAX_FILES` (100) files per import.

**Tags.** syllabus → info; slides, notes, photo, other → learning; homework, activity → practice; quiz → assessment;
solution → a restricted material. Nudge guesses from names, folders and Canvas's own quiz flag; teachers correct
it per item (`tags`). Solution keys are off unless picked and never come in by sync.

**Auto sync.** The import links the course to the Canvas course and remembers every item it saw, including the ones
the teacher left out (`canvas_links.items`). A sync brings in only items Canvas added since, updates changed due
dates and titles, and reads the syllabus again when it changed; left-out items stay out. Teachers sync by hand
(`POST .../canvas/sync`) or turn on auto sync (`PATCH .../canvas`), which runs in the background when a teacher or
student opens the course, at most every `NUDGE_CANVAS_SYNC_MINUTES` (30). For courses nobody opens, a scheduler can
call `POST /canvas/sync-due` with `X-Nudge-Cron: $NUDGE_CRON_SECRET`, for example every 30 minutes with Cloud Scheduler.
A failed sync (say, the token was deleted in Canvas) is saved as `lastError` and shown to the teacher.

Locally it uses a mock Canvas course (`1001`, any token except `invalid`). For real Canvas set `NUDGE_CANVAS=live`.

## Help levels

Each material has a help level (`services/help_levels.py`), set by the teacher (`PATCH /teacher/materials/{id}`)
or following from its kind:

| Level | For | How Nudge answers |
|---|---|---|
| `info` | syllabus, schedule, policies | Directly and completely |
| `learning` | lectures, readings, notes, pages | Explains freely, with examples |
| `practice` | homework, labs, in-class activities | Guides with hints; never final answers or full solutions |
| `assessment` | quizzes, exams | Only clarifies wording and logistics; never helps solve |
| `solution` (restricted) | answer keys, rubrics | Never shown, quoted or mentioned; only used to check work |

For a student question, the strictest level among the three closest sources (and the assignment the chat is
about) wins, so asking a quiz problem "in general" doesn't get around it. Each source is labelled with its level
in the prompt. With the course's "hints only" off, practice relaxes to learning; assessments stay strict.

Strict replies (practice, assessment, or whenever a solution key was used) get a second check before the student
sees them: code checks catch mentions of an answer key or rubric and runs of words copied from one, then Gemini
reviews the reply against the rules and rewrites it if it gives too much away. If the rewrite still fails the code
checks, a safe guiding reply is sent instead. Teachers always get full answers.

## Deploying

One-time setup (already done for `nudge-513020`):

1. Google Cloud project with billing, `gcloud auth login` and `gcloud auth application-default login`.
2. The bucket: `gcloud storage buckets create gs://nudge-course-files --location us-east1 --default-storage-class STANDARD --uniform-bucket-level-access --public-access-prevention`
3. `bash scripts/gcp_setup.sh`: the `nudge-backend` service account and its permissions (no key files).
4. Supabase project in East US with the Data API off. Put its Session pooler string in `.env` as
   `NUDGE_PROD_DATABASE_URL`, then create the tables and example data:
   `NUDGE_DATABASE_URL="$(grep ^NUDGE_PROD_DATABASE_URL= .env | cut -d= -f2-)" python -m scripts.db setup`

5. `bash scripts/setup-github-deploy.sh`: lets GitHub Actions deploy (a `github-deployer` service account that only
   pushes to `main` of this repository can use; no key files).

**`main` is what's live.** Every merge to `main` that changes `nudge-api/` runs the API tests and, if they pass,
deploys (`.github/workflows/deploy.yml`). Watch it on the repo's Actions tab, or redeploy `main` by hand there with
"Run workflow". Deploys don't change the database: run `scripts.db` against production yourself before merging a
change to `db/schema.sql`.

**Sign-up emails** go through [Resend](https://resend.com) (free: 100 emails a day, 3,000 a month). One-time setup, needed
before the first deploy with `NUDGE_EMAIL=resend` (it fails, and the old version stays live, until both secrets exist):

1. In Resend, add a domain the team owns and put the DNS records it shows (SPF and DKIM) at the domain's DNS provider.
   Wait until Resend says it's verified, then make an API key with sending access only.
2. Store the key and the sender address: `printf '%s' "the key" | gcloud secrets create nudge-resend-api-key --project nudge-513020 --data-file=-`
   and `printf '%s' "Nudge <codes@your-domain>" | gcloud secrets create nudge-email-from --project nudge-513020 --data-file=-`
3. After deploying, sign up with a real `@andrew.cmu.edu` address and check the code arrives, and not in spam.

To deploy from your laptop instead: `bash scripts/deploy.sh` (stores the secrets in Secret Manager the first time,
builds the Dockerfile with Cloud Build and deploys). Check it with `python -m scripts.smoke https://nudge-api-214919077406.us-east1.run.app`.

To use Cloud Storage from your laptop, set `NUDGE_STORAGE=gcs`; it acts as `nudge-backend` through your gcloud login.

`python -m scripts.summarize_materials` fills in what the AI knows about files read before a field was added (their
summary, and whether they're course content). Until it's run, starter questions skip those files.

Real credentials go in `nudge-api/.env`, which git ignores.

## Endpoints

Each JSON file has the method, path, the screens that use it, the TypeScript types for its request and response, an example request and an example response.

The types are in [`nudge-types.ts`](nudge-types.ts). Each example response is one filled-in instance of the type named in its `types.response` field, and field names match exactly.

Every request except the `/auth` ones sends `Authorization: Bearer {token}`. After login, students use `/student/...` and teachers use `/teacher/...`; these reject the other role's token. The chat endpoints under `/threads` accept either role and check the role inside: students can use threads in courses they are enrolled in, teachers in courses they teach. Each thread records its `ownerRole`.

## Shared

| Method | Path | What it does | File |
|---|---|---|---|
| POST | `/auth/login` | Sign in as a student or teacher. | [01](shared/01-post-auth-login.json) |
| POST | `/auth/signup` | Start a student or teacher sign-up by emailing a 6-digit code. | [06](shared/06-post-auth-signup.json) |
| POST | `/auth/verify` | Finish a sign-up with the code: creates the account and signs in. | [08](shared/08-post-auth-verify.json) |
| POST | `/auth/resend` | Email a new code, at most once a minute. | [09](shared/09-post-auth-resend.json) |
| GET | `/threads` | List your past chats, newest first (`?q=` to search by title). | [02](shared/02-get-threads.json) |
| POST | `/threads` | Start a new chat in a course, optionally tied to an assignment. | [03](shared/03-post-threads.json) |
| GET | `/threads/{threadId}` | Get one chat and all its messages, including Nudge's citations. | [04](shared/04-get-thread.json) |
| POST | `/threads/{threadId}/messages` | Send a question, with an optional `attachment` (image or PDF, multipart/form-data), and get Nudge's reply. | [05](shared/05-post-thread-message.json) |

## Student

| Method | Path | What it does | File |
|---|---|---|---|
| GET | `/student/me` | Get the signed-in student, their stats and their notification switches. | [01](student/01-get-me.json) |
| PATCH | `/student/me` | Turn the student's notification switches on or off, including muting deadline reminders. | [02](student/02-patch-me.json) |
| GET | `/student/courses` | Get the student's Up next assignment and their courses with due badges. | [03](student/03-get-courses.json) |
| POST | `/student/courses/join` | Join a course with the 6-character code from the teacher. | [04](student/04-post-courses-join.json) |
| GET | `/student/courses/{courseId}` | Get one course and its materials (never restricted files). | [05](student/05-get-course.json) |
| GET | `/student/materials/{materialId}/link` | Get a temporary link (15 minutes) to open a file. | [06](student/06-get-material-link.json) |
| POST | `/student/messages/{messageId}/flag` | Report a Nudge reply. | [07](student/07-post-message-flag.json) |

## Teacher

| Method | Path | What it does | File |
|---|---|---|---|
| GET | `/teacher/me` | Get the signed-in teacher, their profile counts and their notification switches. | [01](teacher/01-get-me.json) |
| PATCH | `/teacher/me` | Turn the teacher's notification switches on or off. | [02](teacher/02-patch-me.json) |
| GET | `/teacher/courses` | List the teacher's courses grouped by semester, with material and student counts. | [03](teacher/03-get-courses.json) |
| POST | `/teacher/courses` | Create a course and get its join code (send `copyFrom` to reuse a past course). | [04](teacher/04-post-courses.json) |
| GET | `/teacher/courses/{courseId}` | Get one course with its join code, Nudge settings and all materials, including restricted ones. | [05](teacher/05-get-course.json) |
| PATCH | `/teacher/courses/{courseId}/settings` | Change how Nudge helps in this course, and turn deadline reminders on for every student. | [06](teacher/06-patch-course-settings.json) |
| POST | `/teacher/courses/{courseId}/materials` | Upload a PDF or photo (multipart/form-data). | [07](teacher/07-post-course-materials.json) |
| POST | `/teacher/materials/{materialId}/retry` | Read a file that failed again, without uploading it again. | [10](teacher/10-post-material-retry.json) |
| GET | `/teacher/materials/{materialId}/link` | Get a temporary link (15 minutes) to open one of your course files (test chat citations). | [11](teacher/11-get-material-link.json) |
| GET | `/teacher/courses/{courseId}/dashboard` | Question count, active students, flagged count, trending topics and flagged answers waiting for review (student questions only). | [08](teacher/08-get-course-dashboard.json) |
| GET | `/teacher/canvas` | Whether the teacher has connected Canvas, and as whom. | [13](teacher/13-get-canvas-connection.json) |
| PUT | `/teacher/canvas` | Connect Canvas with an access token (checked with Canvas, stored encrypted). | [14](teacher/14-put-canvas-connection.json) |
| DELETE | `/teacher/canvas` | Disconnect Canvas. | [15](teacher/15-delete-canvas-connection.json) |
| GET | `/teacher/canvas/courses` | The teacher's Canvas courses, to pick one to import. | [12](teacher/12-get-canvas-courses.json) |
| GET | `/teacher/canvas/courses/{canvasCourseId}/preview` | Everything an import would bring in, each with a status, so the teacher can pick. | [16](teacher/16-get-canvas-preview.json) |
| POST | `/teacher/courses/{courseId}/canvas/import` | Import the picked syllabus, files and deadlines, and link the course to Canvas. | [09](teacher/09-post-canvas-import.json) |
| GET | `/teacher/courses/{courseId}/canvas` | The linked Canvas course, auto sync and the last sync. | [17](teacher/17-get-course-canvas.json) |
| PATCH | `/teacher/courses/{courseId}/canvas` | Turn auto sync on or off. | [18](teacher/18-patch-course-canvas.json) |
| POST | `/teacher/courses/{courseId}/canvas/sync` | Sync with Canvas now. | [19](teacher/19-post-course-canvas-sync.json) |
| DELETE | `/teacher/courses/{courseId}/canvas` | Unlink from Canvas (imported files stay). | [20](teacher/20-delete-course-canvas.json) |
| GET | `/teacher/reports` | Replies students reported, across all your courses, newest first. Each reply appears once with every reason and note, plus `unread` and the total `unreadCount` for the Home badge. | [22](teacher/22-get-reports.json) |
| POST | `/teacher/reports/{messageId}/read` | Mark a reported reply as read when the teacher opens it. | [23](teacher/23-post-report-read.json) |
| GET | `/teacher/trending` | This week's top 5 topics across your current-semester courses: student chats from the last 7 days grouped by assignment (or by similar chat titles, ignoring filler words like "understanding"), with how many students asked. A topic needs at least 2 different students. | [24](teacher/24-get-trending.json) |
| GET | `/teacher/courses/{courseId}/trending/{topicId}` | One trending topic: student and question counts, up to 5 recent questions without who asked, the files Nudge cited, and an AI overview and common misconceptions (kept until someone asks something new). | [25](teacher/25-get-trending-topic.json) |
