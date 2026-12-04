"""How much Nudge may help, by the kind of material a question is about.

    info        Course info: syllabus, schedule, policies. Answer directly.
    learning    Lectures, slides, readings, notes, pages. Explain freely.
    practice    Homework, labs, in-class activities. Guide; never give final answers.
    assessment  Quizzes and exams. Kept from the AI for students' questions (services/chat.py),
                so it helps them prepare from everything else and can't give an exam away.

Solution keys (restricted materials) aren't a level: they're never shown or mentioned,
only used to check the student's work.

A material's level is the one the teacher set, or follows from its kind. For a question,
the strictest level among the closest matching sources wins, so asking a homework or
quiz problem "in general" doesn't get around it.
"""

from typing import Literal, get_args

from app.domain import Material, MaterialKind

HelpLevel = Literal["info", "learning", "practice", "assessment"]
HELP_LEVELS: tuple[HelpLevel, ...] = get_args(HelpLevel)
STRICTNESS: dict[HelpLevel, int] = {"info": 0, "learning": 1, "practice": 2, "assessment": 3}

LEVEL_FOR_KIND: dict[MaterialKind, HelpLevel] = {
    "syllabus": "info",
    "slides": "learning",
    "notes": "learning",
    "photo": "learning",
    "other": "learning",
    "homework": "practice",
}

# How many of the best-matching sources decide the level of a question.
DECIDING_SOURCES = 3


def level_of(material: Material) -> HelpLevel:
    if material.help_level in HELP_LEVELS:
        return material.help_level  # type: ignore[return-value]
    return LEVEL_FOR_KIND.get(material.kind, "learning")


def strictest(levels: list[HelpLevel], default: HelpLevel = "learning") -> HelpLevel:
    return max(levels, key=STRICTNESS.__getitem__) if levels else default


def question_level(
    best_matches: list[HelpLevel], assignment_level: HelpLevel | None, hints_only: bool
) -> HelpLevel:
    """The level for one student question: the strictest of the closest sources and the
    assignment the chat is about. With "hints only" off, practice relaxes to learning;
    assessments always stay strict."""
    levels = list(best_matches[:DECIDING_SOURCES])
    if assignment_level:
        levels.append(assignment_level)
    level = strictest(levels)
    if level == "practice" and not hints_only:
        return "learning"
    return level
