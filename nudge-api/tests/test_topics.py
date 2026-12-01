"""Chat titles that are about the same thing become one trending topic."""

import pytest

from app.services.topics import group_titles, key_words


def same_topic(*titles: str) -> bool:
    return len(set(group_titles(titles).values())) == 1


@pytest.mark.parametrize(
    "titles",
    [
        ("Understanding breadth first search", "Breadth first search"),
        ("Help with breadth-first search", "breadth first search?"),
        ("Breadth first search", "Breadth first search traversal order"),
        ("Recursion", "Understanding recursion", "Recursion basics"),
        ("Binary search trees", "Binary search tree"),
        ("Chain rule vs. u-sub", "chain rule  vs. U-sub"),
        ("Range lab question 3.1", "Range lab Q3.1"),
        ("Problem 3", "Prob 3"),
        ("PS4 problem 2", "PS 4 problem 2"),
    ],
)
def test_same_topic(titles):
    assert same_topic(*titles)


@pytest.mark.parametrize(
    "titles",
    [
        ("Breadth first search", "Binary search"),
        ("Search", "Breadth first search"),  # one word is too broad to take in a longer title
        ("Problem 3", "Problem 4"),
        ("Range lab Q3.1", "Range lab Q1.3"),  # sections keep their order
        ("Range lab Q3.1", "Range lab Q3.2"),
        ("Merge sort", "Quick sort"),
        ("u-sub help", "Chain rule vs. u-sub"),  # "u" isn't a word of its own, so u-sub is one key word
    ],
)
def test_different_topics(titles):
    assert not same_topic(*titles)


def test_a_broad_word_does_not_chain_topics_together():
    topics = group_titles(["Search", "Breadth first search", "Binary search", "Depth first search"])
    assert len(set(topics.values())) == 4


def test_a_specific_title_joins_the_most_specific_topic():
    topics = group_titles(["Breadth first search", "Breadth first search queue", "Breadth first search queue order"])
    assert len(set(topics.values())) == 1


def test_key_words_keep_numbers_with_their_name():
    assert key_words("Problem 3") == {"problem", "3"}
    assert key_words("Understanding Dijkstra's algorithm") == {"dijkstra", "algorithm"}
