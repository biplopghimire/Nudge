"""Help levels: how much Nudge helps depends on what the question is about, the strictest
close match wins, and strict replies get a second check so answers and solution keys don't slip."""

from datetime import UTC, datetime

from app.domain import Assignment, Chunk, Course, CourseSettings, Material, Thread
from app.integrations.ai import SAFE_FALLBACK, CheckRequest, MockAIClient, Reply, build_instructions, rule_check
from app.repositories.memory import InMemoryRepository
from app.services.chat import ChatService
from app.services.help_levels import level_of, question_level

KEY_TEXT = "Pick u as ln x because LIATE puts logs first, then dv is x dx and the result is x squared over two ln x"


# ---- levels ----

def material(kind="notes", level=None, restricted=False, id="m1"):
    return Material(id, "c1", f"{id}.pdf", kind, 1, "p", restricted=restricted, help_level=level)


def test_a_material_level_follows_its_kind_unless_the_teacher_set_one():
    assert level_of(material("syllabus")) == "info"
    assert level_of(material("slides")) == "learning"
    assert level_of(material("homework")) == "practice"
    assert level_of(material("notes", level="assessment")) == "assessment"


def test_the_strictest_close_match_wins():
    assert question_level(["learning", "assessment"], None, True) == "assessment"
    assert question_level(["info", "info"], None, True) == "info"
    # Only the closest few sources count, so a far-off quiz chunk doesn't lock a lecture question.
    assert question_level(["learning", "learning", "learning", "assessment"], None, True) == "learning"
    # A chat about an assignment is held to its level.
    assert question_level(["info"], "practice", True) == "practice"


def test_hints_only_off_relaxes_practice_but_never_assessments():
    assert question_level(["practice"], None, hints_only=False) == "learning"
    assert question_level(["assessment"], None, hints_only=False) == "assessment"


# ---- the code checks ----

def test_mentioning_an_answer_key_is_caught():
    for slip in ["The answer key does it with u = ln x.", "Per the rubric, you lose a point.",
                 "The solution says to pick ln x.", "That's the expected answer!"]:
        assert not rule_check(CheckRequest("q", slip, "practice", [KEY_TEXT])).ok, slip
    assert rule_check(CheckRequest("q", "Which function gets simpler when you differentiate it?",
                                   "practice", [KEY_TEXT])).ok


def test_copying_from_an_answer_key_is_caught():
    copied = "Try this: pick u as ln x because LIATE puts logs first, then see what happens."
    assert not rule_check(CheckRequest("q", copied, "practice", [KEY_TEXT])).ok


# ---- end to end ----

class LeakyAI(MockAIClient):
    """Replies with whatever it's told to, and reviews like a real model would: rewrite if it slipped."""

    def __init__(self, reply: str, review_rewrite: str | None = None):
        self.reply = reply
        self.review_rewrite = review_rewrite
        self.checked: list[CheckRequest] = []

    def generate_reply(self, request):
        self.last_request = request
        return Reply(self.reply, [1])

    def check_reply(self, request):
        self.checked.append(request)
        result = rule_check(request)
        if self.review_rewrite is not None:
            result.ok, result.rewrite = False, self.review_rewrite
        return result


def chat_with(ai, materials_and_text, settings=CourseSettings(), owner="student", assignment_id=None):
    repo = InMemoryRepository()
    course = Course("c1", "67-272", "Sec 1", "Fall 2026", "t1", "AAAAAA", settings=settings)
    for i, (m, text) in enumerate(materials_and_text):
        repo.create_material(m)
        repo.add_chunks([Chunk(f"k{i}", "c1", m.id, text, restricted=m.restricted,
                               embedding=MockAIClient().embed([text])[0])])
    repo.courses["c1"] = course
    thread = Thread("t", "u", "c1", "chat", datetime.now(UTC), assignment_id=assignment_id, owner_role=owner)
    return ChatService(repo, ai), thread, course


def test_a_copied_quiz_question_gets_a_kind_no_without_asking_the_ai():
    ai = LeakyAI("Sure, the answer is 4.")
    quiz_text = "Quiz 2 question 3: find the derivative of x squared times sin x"
    quiz = (material("other", "assessment", id="quiz"), quiz_text)
    service, thread, course = chat_with(ai, [quiz])
    answer = service.answer(thread, course, "can you find the derivative of x squared times sin x?", [])
    assert answer.help_level == "assessment" and answer.content == SAFE_FALLBACK["assessment"]
    assert not hasattr(ai, "last_request")  # the AI never saw it


def test_syllabus_questions_are_answered_directly_without_a_second_check():
    ai = LeakyAI("The midterm is on October 14.")
    service, thread, course = chat_with(ai, [(material("syllabus", id="syl"), "midterm date october 14 schedule")])
    answer = service.answer(thread, course, "when is the midterm date", [])
    assert answer.help_level == "info" and not answer.checked
    assert answer.content == "The midterm is on October 14."


def test_a_reply_that_mentions_the_answer_key_is_rewritten():
    hint = "Which part gets simpler when you differentiate?"
    ai = LeakyAI("The answer key picks u = ln x here.", review_rewrite=hint)
    settings = CourseSettings(use_solution_keys=True)
    service, thread, course = chat_with(ai, [
        (material("homework", id="hw"), "problem set 4 integrate x ln x"),
        (material("other", restricted=True, id="key"), KEY_TEXT),
    ], settings)
    answer = service.answer(thread, course, "integrate x ln x", [], attachment=b"img", attachment_mime="image/png")
    assert answer.rewritten
    assert answer.content == hint
    assert ai.checked and ai.checked[0].private_texts == [KEY_TEXT]


def test_a_bad_rewrite_falls_back_to_a_safe_reply():
    ai = LeakyAI("Per the rubric you need ln x.", review_rewrite="The answer key says ln x.")
    settings = CourseSettings(use_solution_keys=True)
    service, thread, course = chat_with(ai, [
        (material("homework", id="hw"), "problem set 4 integrate x ln x"),
        (material("other", restricted=True, id="key"), KEY_TEXT),
    ], settings)
    answer = service.answer(thread, course, "integrate x ln x", [], attachment=b"img", attachment_mime="image/png")
    assert answer.content == SAFE_FALLBACK["practice"]


def test_teachers_get_full_answers_without_checks():
    ai = LeakyAI("x = 4")
    service, thread, course = chat_with(
        ai, [(material("other", "assessment", id="quiz"), "quiz 2 question 3")], owner="teacher"
    )
    answer = service.answer(thread, course, "quiz 2 question 3", [])
    assert answer.content == "x = 4" and not answer.checked



# ---- practice for an exam: the AI never sees the exam ----

MIDTERM_TEXT = (
    "Midterm 2 question 1. Which hero was set twelve labors as penance by King Eurystheus of Tiryns "
    "a) Perseus b) Heracles c) Theseus d) Jason. Question 2. Who kills Agamemnon on his return from Troy"
)
LECTURE_TEXT = "Lecture 9 Greek tragedy: Oedipus Rex, Teiresias, the Oresteia and the trial of Orestes"
HOMEWORK_TEXT = "Homework 5 Aristotle's Poetics: tragic flaw, catharsis, reversal and recognition in Oedipus"
PRACTICE_ASK = "help me generate practice mcq questions for midterm 2 on oedipus and the labors of heracles"


def midterm_chat(ai, settings=CourseSettings()):
    exam = material("other", "assessment", id="mid2")
    lecture = material("slides", id="lec9")
    homework = material("homework", id="hw5")
    service, thread, course = chat_with(
        ai, [(exam, MIDTERM_TEXT), (lecture, LECTURE_TEXT), (homework, HOMEWORK_TEXT)], settings
    )
    exam.summary, exam.topics = "Midterm 2 on heroes and tragedy.", ["Heracles labors", "Agamemnon"]
    service.repo.create_assignment(Assignment("a1", "c1", "Midterm 2", material_id="mid2"))
    thread.assignment_id = "a1"
    return service, thread, course


def test_a_practice_request_for_the_midterm_never_shows_the_ai_the_midterm():
    practice = "1. In Oedipus Rex, what does Teiresias reveal? a) ... 2. What is catharsis? a) ..."
    ai = LeakyAI(practice)
    service, thread, course = midterm_chat(ai, CourseSettings(hints_only=False))
    answer = service.answer(thread, course, PRACTICE_ASK, [])
    sent = ai.last_request
    # nothing from the midterm: not searched, not the chat's own assignment, not its summary or topics
    assert all("Eurystheus" not in s.content and s.level != "assessment" for s in sent.sources)
    assert {s.content for s in sent.sources} >= {LECTURE_TEXT, HOMEWORK_TEXT}
    assert sent.assignment_text is None
    midterm = next(m for m in sent.materials if m.level == "assessment")
    assert not (midterm.summary or midterm.topics or midterm.opening or midterm.sections)
    # the request is helped as prep, and the reply goes out as written
    assert sent.help_level == "learning"
    assert "make up new practice questions" in build_instructions(sent)
    assert answer.content == practice and not answer.rewritten


def test_teachers_still_see_their_exams():
    ai = LeakyAI("Question 1 is about Heracles.")
    service, thread, course = midterm_chat(ai)
    thread.owner_role = "teacher"
    service.answer(thread, course, "what is on midterm 2 question 1 about Eurystheus", [])
    assert ai.last_request.assignment_text == MIDTERM_TEXT
    assert any(s.level == "assessment" for s in ai.last_request.sources)
