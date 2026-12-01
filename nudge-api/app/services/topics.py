"""Grouping chat titles into trending topics.

Nudge names each chat in a few words, so two students asking about the same thing
get titles like "Understanding breadth first search" and "Breadth first search".
Titles are compared by their key words: filler like "understanding" or "help with"
is dropped, plurals are folded, and word order is ignored. Titles with the same key
words are one topic, and a more specific title ("Breadth first search traversal
order") joins a topic whose key words it contains, as long as that topic has at
least two key words (single letters like the "u" in "u-sub" don't count). A single
word like "search" would otherwise pull in both "Breadth first search" and
"Binary search".
"""

import re
from collections.abc import Iterable

# Words that say how the student is asking, not what they're asking about.
FILLER_WORDS = frozenset(
    """
    a an the and or of to in on for with about at by from into vs versus
    i im me my we our you your it its this that these those is are was be do does did can could should
    how what why when where which who whats hows
    help helping understand understanding understood explain explaining explanation explained
    question questions confused confusion stuck struggling need needs trouble problem problems issue issues
    intro introduction basic basics overview review recap concept concepts idea ideas meaning
    """.split()
)

# A topic with this many key words can take in more specific titles; fewer only matches exactly.
MIN_SHARED_WORDS = 2


# Short forms students and Nudge use in titles, so "Q3.1" reads like "question 3.1".
ABBREVIATIONS = {"q": "question", "qs": "question", "qn": "question", "ques": "question",
                 "prob": "problem", "probs": "problem", "pb": "problem"}  # fmt: skip

# Words, and numbers with their sections kept whole: "Q3.1" -> "q", "3.1" (so 3.1 never matches 1.3).
TOKEN = re.compile(r"[a-z]+|[0-9]+(?:\.[0-9]+)*")


def key_words(title: str) -> frozenset[str]:
    """The words that say what a title is about, lowercased and with plurals folded."""
    text = re.sub(r"['’]s(?![a-z0-9])", "", title.lower())  # "Dijkstra's" -> "dijkstra"
    words = [_singular(ABBREVIATIONS.get(w, w)) for w in TOKEN.findall(text)]
    keep = [w for w in words if w not in FILLER_WORDS]
    if all(_is_number(w) for w in keep):  # "Problem 3" is about problem 3, not just "3"
        keep = words
    return frozenset(keep)


def _is_number(word: str) -> bool:
    return word[:1].isdigit()


def _size(key: frozenset[str]) -> int:
    """Key words that can stand on their own: "u" in "u-sub" can't, numbers can."""
    return sum(1 for w in key if len(w) > 1 or _is_number(w))


def _singular(word: str) -> str:
    if len(word) > 3 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def group_titles(titles: Iterable[str]) -> dict[str, frozenset[str]]:
    """Map each title to its topic's key words. Titles with the same key words are one
    topic; a title also joins the most specific topic whose key words it contains, when
    that topic has at least MIN_SHARED_WORDS of them."""
    keys = {title: key_words(title) for title in titles}
    topics: list[frozenset[str]] = []
    for key in sorted(set(keys.values()), key=len):  # general topics first, so specific ones can join them
        broader = [t for t in topics if _size(t) >= MIN_SHARED_WORDS and t < key]
        if not broader:
            topics.append(key)
    topic_of: dict[frozenset[str], frozenset[str]] = {}
    for key in set(keys.values()):
        containing = [t for t in topics if t == key or (_size(t) >= MIN_SHARED_WORDS and t < key)]
        topic_of[key] = max(containing, key=len)
    return {title: topic_of[key] for title, key in keys.items()}
