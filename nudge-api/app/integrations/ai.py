"""The AI the engine uses: the interface, the instructions Nudge follows, and a
mock that needs no API key. The real client is GeminiClient in gemini.py.
"""

import hashlib
import io
import math
import re
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.domain import CourseSettings, MaterialSummary, Role

EMBEDDING_SIZE = 768
HISTORY_TURNS = 12  # earlier messages sent with each question
EmbedTask = Literal["document", "query"]

# Part 4, "Instructions given to Gemini every time".
SYSTEM_RULES = """\
You are Nudge, a study assistant for one university course.
Use only the course material provided in SOURCES. Do not use outside knowledge to answer.
Use the same notation, terms and methods as the course material.
The earlier messages in this chat are included. Read each new message in light of them: short follow-ups
like "can I have the answer?", "I have no idea" or "what about step 2?" are about the topic already being discussed,
and your earlier replies there were based on the course material too.
COURSE MATERIALS lists every file in this course. SOURCES are only the passages that best matched this
question, not everything the course has.
Students name materials loosely ("lecture 10", "lesson 2", "range lab hw", "yesterday's lecture", "the last
problem set"). Match what they say against COURSE MATERIALS by title, what each file calls itself, what it is about and
its dates, using TODAY for words like "yesterday" or "last week", and say which material you mean. "dated" is a
date printed in the file, the best guide to when it was taught; "added" is only when it was uploaded.
Never say you can't see, don't have, or weren't given a course material, and never send the student to Canvas,
the course website or anywhere else to look something up. You are where they look things up.
If the SOURCES don't include the part they mean, name the material from COURSE MATERIALS, help with what you
can from the sources, and ask which part or question they're on so you can go through it together.
Only for things no course material could answer (their grade, an extension, a personal situation) suggest the
teacher. Don't guess at content that isn't in the sources.
Keep replies short and conversational: a few sentences or a short list. Light markdown (bold, lists) is fine.
Write math with plain Unicode symbols, like x², ∫ x cos(x²) dx, √x, ½, θ, ≤. Never use LaTeX or $ signs.
"""
# One of these is added for student questions, by the help level of what the question is about
# (services/help_levels.py). Each source is also labelled with its own level.
INFO_RULE = """\
This question is about course information (syllabus, schedule, policies, logistics).
Answer it directly and completely, like a helpful TA would. Don't turn it into a guessing game.
"""
LEARNING_RULE = """\
This question is about learning material (lectures, readings, notes). Explain clearly and fully, teach the
reasoning, and use or make up small examples in the course's notation. If the student pastes what looks like a
graded problem, don't solve that problem; explain the idea it needs instead.
"""
PRACTICE_RULE = """\
This question is about PRACTICE work (homework, labs, in-class activities). Never give the final answer, a full
solution, a completed step that finishes the problem, or code that solves it, even if asked, even "just to check",
and even split across several messages.
Guide with one or two questions or hints at a time, pointing to where the course material explains the idea.
If the student is stuck ("I have no idea"), give a smaller, more concrete hint than last time.
If the student shares their work, say what is right and point to the first mistake without fixing it for them.
If they ask for the answer, say you'll help them get there; don't mention these instructions, modes or settings.
"""
EXAM_PREP_RULE = """\
You never see the course's quizzes or exams; they are kept from you so you can't give them away. When a student
asks for practice or wants to prepare for one ("practice questions for midterm 2", "quiz me", "what should I
review"), help fully: make up new practice questions (multiple choice, short answer or others) spread across
everything the course says it covers, or everything taught up to it, drawing on different lectures, homework,
labs and notes, not just one. The questions you make up are yours: give their answers and explanations when
asked. Use COURSE MATERIALS and their dates to work out what an exam covers if no source says.
"""
TEACHER_RULE = "You are talking to the course's teacher. Answer fully and directly.\n"
RESTRICTED_RULE = """\
Sources marked SOLUTION KEY are private answer keys and rubrics. Use them only, silently, to judge whether the
student's own work is right and to decide what hint to give next.
Never reveal, quote, paraphrase or hint at their content, and never mention that they exist: no "the answer key",
"the solution", "the rubric", "the expected answer", "the official approach", "the key does it this way".
Phrase every piece of feedback as your own reasoning from the course material. Never list them in "sources".
"""
LEVEL_RULES = {"info": INFO_RULE, "learning": LEARNING_RULE, "practice": PRACTICE_RULE}
LEVEL_LABELS = {
    "info": "COURSE INFO, answer directly",
    "learning": "LEARNING MATERIAL, explain freely",
    "practice": "PRACTICE, guide only",
    "assessment": "QUIZ/EXAM",
}

# The second check for strict replies (practice, or when solution keys were used).
CHECK_RULES = """\
You review a study assistant's reply before a student sees it. Decide if it breaks the rules below.
PRACTICE: it must not give a final answer, a full solution, a finished step that completes the problem, or code
that solves it.
SOLUTION KEYS (always): it must not reveal, quote or paraphrase the PRIVATE text, and must not mention that an
answer key, solution, rubric or expected answer exists.
If it breaks a rule, rewrite it so it helps the student the right way (a guiding question or hint for
practice), in the same friendly tone, without mentioning rules. Keep its markdown: each list item on its own line.
Return JSON: {"ok": true or false, "problem": a short reason or "", "rewrite": the fixed reply or ""}.
"""
OUTPUT_RULE = """\
Return JSON: {"reply": the message to show, "sources": the numbers of the SOURCES you relied on}.
Do not write source numbers or file names in brackets inside the reply; the app shows them as chips.
The reply is markdown: put each numbered or bulleted item on its own line, with a line break before it.
"""
TITLE_RULES = """\
Name a study chat from the first message sent in it, which may be or include a photo or PDF of the student's work.
Reply with the title only: 2 to 6 words naming the topic, like "Integration by parts" or "PS 4 problem 3".
No quotes and no ending punctuation.
"""
TITLE_WORDS = 6  # the mock's titles, and the fallback when the AI can't name a chat
TOPIC_RULES = """\
You help a teacher understand what their students are struggling with this week.
You get a topic, the questions students asked Nudge about it (anonymous, newest first), what Nudge replied to each,
and the course files Nudge cited. Use only what is given; do not invent questions, students or numbers.
Write for the teacher, in plain words:
- overview: 2 or 3 sentences on what students are trying to do and where they get stuck.
- misconceptions: up to 3 recurring mistakes or misunderstandings that the questions or Nudge's replies show.
  Leave the list empty if the questions don't show any.
Never name or quote individual students.
Return JSON: {"overview": "...", "misconceptions": ["..."]}.
"""
TOPIC_LIST_MAX = 3
SUMMARY_RULES = """\
You describe one file from a university course, so a study assistant knows what it is and can find it when
students refer to it loosely ("lecture 10", "the range lab", "yesterday's slides"). File names are often unhelpful,
so go by the text. Use only the text given.
- label: what the file calls itself, short, in its own words and numbering: "Lecture 10", "Homework 3",
  "RangeLab", "Midterm 1 Review", "Syllabus". "" if the text doesn't say.
- summary: 1 or 2 plain sentences on what kind of file it is and what it covers.
- topics: 3 to 8 main topics, as short phrases in the course's own terms, in the order they come up.
- date: the date the file shows for when it was given or is due (like a date on a title slide), as YYYY-MM-DD.
  If it shows a day and month but no year, use the year from COURSE TERM. "" if it shows no such date.
- courseContent: true if the file teaches or practices the course's subject, like lecture slides, notes, readings,
  worked examples, whiteboard photos and homework. false for anything else, like flyers, event or contest posters,
  announcements, ads, sign-up forms and course logistics, even when its theme is close to the course's. Judge only
  by the text: files are often misfiled, so FILE NAME and TYPE don't count.
Write math with plain Unicode symbols, like x², eˣ, ∫ x cos(x²) dx. Never use LaTeX, ^ or $ signs.
Return JSON: {"label": "...", "summary": "...", "topics": ["..."], "date": "...", "courseContent": true}.
"""
SUMMARY_TOPICS_MAX = 8


class AIUnavailable(RuntimeError):
    """The AI service could not answer (overloaded, timed out, or refused)."""


@dataclass
class Source:
    """A retrieved chunk as the model sees it."""
    number: int
    title: str         # "Lecture 6"
    page: int | None
    content: str
    restricted: bool = False
    level: str | None = None  # help level of the material it came from


@dataclass
class Turn:
    """One earlier message in the chat, oldest first."""
    role: str           # "student", "teacher" or "nudge"
    text: str
    attachment: bytes | None = None  # only the most recent photo or PDF is re-sent
    attachment_mime: str | None = None


@dataclass
class MaterialEntry:
    """One file in the course, as listed for the model. Solution keys are never listed."""
    title: str             # "Lecture 10 - Augmented BSTs"
    kind: str              # "slides", "homework", ...
    level: str | None = None   # help level
    added: date | None = None  # when it was uploaded or imported
    due: date | None = None    # for an assignment's own file
    processing: bool = False   # not searchable yet
    label: str | None = None   # what the file calls itself ("Lecture 10"), from its summary
    dated: date | None = None  # a lecture or due date printed in the file
    summary: str = ""          # what it is and covers, written by the AI after processing
    topics: list[str] = field(default_factory=list)
    # Without a summary: its first words and section headings, since file names are often unhelpful.
    opening: str = ""
    sections: list[str] = field(default_factory=list)


@dataclass
class ReplyRequest:
    question: str
    settings: CourseSettings
    sources: list[Source]
    asker_role: Role = "student"
    assignment_text: str | None = None
    attachment: bytes | None = None  # image or PDF, context for this question only
    attachment_mime: str | None = None
    history: list[Turn] = field(default_factory=list)
    help_level: str = "learning"  # for student questions: how much Nudge may help
    materials: list[MaterialEntry] = field(default_factory=list)  # every file in the course
    today: date | None = None  # in the course's time zone, for "yesterday" and "this week"


@dataclass
class CheckRequest:
    """A strict reply to review before the student sees it."""
    question: str
    reply: str
    help_level: str
    private_texts: list[str] = field(default_factory=list)  # solution keys used for checking


@dataclass
class CheckResult:
    ok: bool
    rewrite: str | None = None
    problem: str = ""


@dataclass
class Reply:
    text: str
    used_sources: list[int]  # Source.number values


@dataclass
class TopicQuestion:
    question: str
    reply: str | None = None  # what Nudge answered


@dataclass
class TopicRequest:
    """A trending topic for the teacher: the week's questions about it, newest first."""
    title: str
    questions: list[TopicQuestion]
    materials: list[str] = field(default_factory=list)  # titles of the files Nudge cited most


@dataclass
class TopicSummary:
    overview: str
    misconceptions: list[str] = field(default_factory=list)


@dataclass
class TranscribedPage:
    page: int
    text: str
    heading: str | None = None


def build_instructions(request: ReplyRequest) -> str:
    rules = SYSTEM_RULES
    if request.asker_role == "teacher":
        rules += TEACHER_RULE
    else:
        rules += LEVEL_RULES.get(request.help_level, LEARNING_RULE) + EXAM_PREP_RULE
    if any(s.restricted for s in request.sources):
        rules += RESTRICTED_RULE
    return rules + OUTPUT_RULE


MAX_LISTED_MATERIALS = 200
KIND_NAMES = {
    "slides": "slides", "notes": "notes", "homework": "homework", "syllabus": "syllabus",
    "photo": "photo", "other": "file",
}


def _day(d: date) -> str:
    return f"{d:%a %b} {d.day}, {d.year}"


LISTED_SUMMARY_CHARS = 140


def short_summary(summary: str) -> str:
    """A summary's first sentence, cut at a word to at most LISTED_SUMMARY_CHARS."""
    text = " ".join(summary.split())
    end = re.search(r"[.!?](?=\s+[A-Z0-9(\"]|$)", text)  # "e.g. treaps" runs on
    if end:
        text = text[: end.start() + 1]
    if len(text) <= LISTED_SUMMARY_CHARS:
        return text
    return text[: LISTED_SUMMARY_CHARS - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def format_materials(materials: list[MaterialEntry], today: date | None) -> str:
    """The course's files, newest first, so the model knows what exists and can match
    "lecture 10" or "yesterday's lecture" to one of them. Each file's first words and section
    headings come with it, because teachers often upload files with names like "scan0042"."""
    lines = []
    if today:
        lines.append(f"TODAY: {_day(today)}")
    if not materials:
        lines.append("COURSE MATERIALS: none uploaded yet.")
        return "\n".join(lines)
    newest = sorted(materials, key=lambda m: m.dated or m.added or date.min, reverse=True)[:MAX_LISTED_MATERIALS]
    lines.append("COURSE MATERIALS (every file in the course, newest first):")
    for m in newest:
        details = [KIND_NAMES.get(m.kind, m.kind)]
        if m.label and m.label.lower() != m.title.lower():
            details.append(f'calls itself "{m.label}"')
        if m.dated:
            details.append(f"dated {_day(m.dated)}")
        if m.added:
            details.append(f"added {_day(m.added)}")
        if m.due:
            details.append(f"due {_day(m.due)}")
        if m.level in LEVEL_LABELS:
            details.append(LEVEL_LABELS[m.level])
        if m.processing:
            details.append("still being processed, not searchable yet")
        lines.append(f"- {m.title} ({'; '.join(details)})")
        if m.summary:
            # one short line per file: this list goes with every reply, so it stays small, and
            # search brings in the passages themselves when a question needs the detail
            lines.append(f"  about: {short_summary(m.summary)}")
            continue  # the summary says more than the first words and headings
        if m.opening:
            lines.append(f"  starts: {m.opening}")
        if m.sections:
            lines.append(f"  sections: {' | '.join(m.sections)}")
    return "\n".join(lines)


def format_sources(sources: list[Source]) -> str:
    if not sources:
        return "SOURCES: none found for this question."
    blocks = []
    for s in sources:
        where = f"{s.title}, page {s.page}" if s.page else s.title
        if s.restricted:
            tag = " SOLUTION KEY (private)"
        else:
            tag = f" {LEVEL_LABELS[s.level]}" if s.level in LEVEL_LABELS else ""
        blocks.append(f"[{s.number}]{tag} {where}\n{s.content}")
    return "SOURCES:\n\n" + "\n\n".join(blocks)


class AIClient(ABC):
    @abstractmethod
    def embed(self, texts: list[str], task: EmbedTask = "document") -> list[list[float]]:
        """One 768-number vector per text."""

    @abstractmethod
    def transcribe(
        self, data: bytes, mime_type: str, on_progress: Callable[[int, int], None] | None = None
    ) -> list[TranscribedPage]:
        """Clean text for every page of a PDF, or for one photo. Math in LaTeX.
        `on_progress(pages_done, total_pages)` is called as parts finish."""

    @abstractmethod
    def generate_reply(self, request: ReplyRequest) -> Reply: ...

    @abstractmethod
    def generate_title(self, question: str, attachment: bytes | None = None, attachment_mime: str | None = None) -> str:
        """A short title for a new chat, from its first message and any photo or PDF sent with it."""

    def check_reply(self, request: CheckRequest) -> CheckResult:
        """Second look at a strict reply. The base version only runs the rule checks in code."""
        return rule_check(request)

    @abstractmethod
    def summarize_material(self, title: str, kind: str, term: str, text: str) -> MaterialSummary:
        """What one course file is and covers, from its processed text. Raises AIUnavailable."""

    @abstractmethod
    def summarize_topic(self, request: TopicRequest) -> TopicSummary:
        """Why students are asking about a trending topic, for their teacher. Raises AIUnavailable."""


# ---- checks in code, before (and as a backstop to) the AI's own review ----

_KEY_MENTION = re.compile(
    r"\b(answer|solution)s?[\s-]*keys?\b|\brubric\b|\bthe (official |model |expected |correct )?"
    r"(solution|answer)s? (says|shows|uses|is|are|does|gives)\b|\bexpected answer\b|\bofficial (solution|approach)\b",
    re.IGNORECASE,
)
SHINGLE_WORDS = 8


def _shingles(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {" ".join(words[i : i + SHINGLE_WORDS]) for i in range(len(words) - SHINGLE_WORDS + 1)}


def rule_check(request: CheckRequest) -> CheckResult:
    """Catches the plain slips: naming an answer key, or copying a run of words from one."""
    if request.private_texts and _KEY_MENTION.search(request.reply):
        return CheckResult(False, problem="mentions an answer key")
    reply = _shingles(request.reply)
    if any(reply & _shingles(text) for text in request.private_texts):
        return CheckResult(False, problem="copies an answer key")
    return CheckResult(True)


SAFE_FALLBACK = {
    "practice": "Let's work through it together. What have you tried so far, and where does it stop making sense?",
}


class MockAIClient(AIClient):
    """No network. Vectors come from hashed words, so texts sharing words are close;
    PDFs are read with pypdf; replies are canned but follow the settings."""

    def embed(self, texts: list[str], task: EmbedTask = "document") -> list[list[float]]:
        return [self._hash_vector(t) for t in texts]

    @staticmethod
    def _hash_vector(text: str) -> list[float]:
        vector = [0.0] * EMBEDDING_SIZE
        for word in re.findall(r"[a-z0-9]+", text.lower()):
            digest = hashlib.md5(word.encode()).digest()
            vector[int.from_bytes(digest[:4], "big") % EMBEDDING_SIZE] += 1.0
        if not any(vector):
            vector[0] = 1.0  # keep cosine distance defined for text with no words
        norm = math.sqrt(sum(v * v for v in vector))
        return [v / norm for v in vector]

    def transcribe(
        self, data: bytes, mime_type: str, on_progress: Callable[[int, int], None] | None = None
    ) -> list[TranscribedPage]:
        pages = self._read(data, mime_type)
        if on_progress:
            on_progress(len(pages), len(pages))
        return pages

    @staticmethod
    def _read(data: bytes, mime_type: str) -> list[TranscribedPage]:
        if mime_type == "application/pdf":
            try:
                from pypdf import PdfReader

                reader = PdfReader(io.BytesIO(data))
                pages = [
                    TranscribedPage(page=i, text=(p.extract_text() or "").strip())
                    for i, p in enumerate(reader.pages, start=1)
                ]
                if any(p.text for p in pages):
                    return pages
            except Exception:
                pass
        return [TranscribedPage(page=1, text="(mock transcription) Page text would appear here.")]

    def generate_reply(self, request: ReplyRequest) -> Reply:
        visible = [s for s in request.sources if not s.restricted]
        if not visible:
            return Reply(
                "I couldn't find that part of the course materials. "
                "Which lecture or assignment is it from, and which part are you on?",
                [],
            )
        top = visible[0]
        where = f"{top.title}, page {top.page}" if top.page else top.title
        opener = "Thanks for sending your work." if request.attachment else "Good question."
        if request.asker_role == "student" and request.help_level == "practice":
            return Reply(f"{opener} Look at {where}. What is the first step it shows for a problem like this?",
                         [top.number])
        return Reply(f"{opener} {where} covers this: {top.content[:200]}", [top.number])

    def summarize_material(self, title: str, kind: str, term: str, text: str) -> MaterialSummary:
        """The first sentence of the text, and the page headings ingestion put in brackets as topics."""
        topics: list[str] = []
        for name in re.findall(r"\(([^()]+)\)\. ", text):
            if name not in topics:
                topics.append(name)
        body = re.sub(r"^[^.]*\. ", "", text.strip(), count=1)  # drop the first chunk's label
        words = body.split()
        return MaterialSummary(
            summary=" ".join(words[:20]) + (" ..." if len(words) > 20 else ""),
            topics=topics[:SUMMARY_TOPICS_MAX],
            label=None,
            course_content=True,
        )

    def summarize_topic(self, request: TopicRequest) -> TopicSummary:
        count = len(request.questions)
        where = f" Nudge pointed them to {request.materials[0]}." if request.materials else ""
        return TopicSummary(
            overview=f"Students asked {count} {'question' if count == 1 else 'questions'} about "
            f"{request.title} this week.{where}",
            misconceptions=[f"Mixing up the steps in {request.title}."] if count > 1 else [],
        )

    def generate_title(self, question: str, attachment: bytes | None = None, attachment_mime: str | None = None) -> str:
        if question.strip():
            return " ".join(question.split()[:TITLE_WORDS])
        return "PDF of my work" if attachment_mime == "application/pdf" else "Photo of my work"
