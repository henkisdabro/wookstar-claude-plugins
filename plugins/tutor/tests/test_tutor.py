"""Tests for the tutor skill's state script, run as a subprocess on a temp root.

Run from the repo root:
    uv run --no-project --with pytest --with pytest-xdist pytest plugins/tutor/tests -q -n 8
"""

import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

PLUGIN = Path(__file__).resolve().parents[1]
TUTOR = PLUGIN / "skills/tutor/scripts/tutor.py"


@pytest.fixture
def tutor(tmp_path):
    def run(day, *args, refused=False, at=None, terminal="t9", env_extra=None, script=TUTOR):
        env = os.environ | {"TUTOR_ROOT": str(tmp_path), "TUTOR_TODAY": day,
                            "TUTOR_PANEL_DIR": str(tmp_path / "panel"), "TUTOR_CONFIG": str(tmp_path / "config.json"),
                            "TUTOR_STATE_DIR": str(tmp_path / "state"), "HERDR_APP_HOME": str(tmp_path / "herdr"),
                            "HC_TERMINAL_ID": terminal, "TUTOR_NO_PANEL": "1",
                            "TUTOR_NOW": str(at or 1_800_000_000)} | (env_extra or {})
        done = subprocess.run([sys.executable, "-B", str(script), *args], env=env, capture_output=True,
                              encoding="utf-8")
        assert (done.returncode != 0) == refused, done.stderr
        return done.stderr if refused else done.stdout

    run("20270101", "init", "exam", "--topic", "Exam")
    run("20270101", "skill", "exam", "--gist", "g", "--name", "Pawns", "--outcome", "State the pawn numbers")
    run("20270101", "item", "exam", "--gist", "g", "--skill", "s1", "--kind", "concept", "--objective", "Pawns per side",
        "--criterion", "8", "--source", "rule book p.3")
    return run


def review(tutor, day):
    tutor(day, "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns per side?",
          "--rubric", "8")
    return tutor(day, "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "8")


def test_an_idea_is_retained_only_after_two_credited_reviews(tutor, tmp_path):
    assert "i01: recalled unaided -> box 1, next review 20270105" in review(tutor, "20270102")
    once = flat(tutor("20270102", "map", "exam"))
    assert "Pawns ◐ 0/1" in once  # one mark per tracked idea: recalled once
    assert "0 of 1 tracked ideas retained" in once and "0 of 1 skill fully retained" in once

    review(tutor, "20270105")
    # The panel gets the change as status keys, so its celebration never depends on display wording.
    assert json.loads((tmp_path / "panel" / "t9.json").read_text())["changes"] == [
        {"skill": "Pawns", "from": "learning", "to": "independent"}]
    done = flat(tutor("20270105", "map", "exam"))
    assert "Pawns ● 1/1" in done
    assert "1 of 1 tracked ideas retained" in done and "1 of 1 skill fully retained" in done

    # A miss sends the idea to recheck: no longer retained, though its box stays above zero.
    tutor("20270112", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
    tutor("20270112", "grade", "exam", "--result", "fail", "--miss", "blank", "--confidence", "sure", "--evidence", "6")
    missed = flat(tutor("20270112", "map", "exam"))
    assert "Pawns ! 0/1" in missed and "0 of 1 skill fully retained" in missed


def flat(card):
    """A card's words without its frame or line breaks, to find a sentence that wraps."""
    return " ".join(card.replace("│", " ").split())


def paper(tmp_path, keys):
    """A paper file: one three-option question per key, on skill s1, its rubric naming the key."""
    f = tmp_path / "paper.json"
    f.write_text(json.dumps([{"skill": "s1", "prompt": f"Question {n}?", "options": ["one", "two", "three"],
                              "answer": key, "rubric": f"SECRET-KEY-{n}"} for n, key in enumerate(keys, 1)]))
    return str(f)


def test_mock_is_marked_against_the_key(tutor, tmp_path):
    panel = tmp_path / "panel" / "t9.json"
    tutor("20270102", "exam", "exam", "--pass", "2/3", "--part", "Part one=s1", "--all-right", "Part one")
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "abc"))
    tutor("20270102", "sit", "exam", "1")
    shown = json.loads(panel.read_text())
    assert shown["phase"] == "mock" and "SECRET-KEY" not in panel.read_text() and '"answer"' not in panel.read_text()
    assert [q["prompt"] for q in shown["mock"]["questions"]] == ["Question 1?", "Question 2?", "Question 3?"]
    assert "no result before submission" in tutor("20270102", "mock", "exam", "1", refused=True)
    assert "2 picks for 3 questions" in tutor("20270102", "submit", "exam", "1", "--picks", "a,c", refused=True)
    assert "Question 2: 'd' is not a letter or x" in tutor("20270102", "submit", "exam", "1", "--picks", "a,d,c",
                                                          refused=True)
    assert "Question 3: '' is not" in tutor("20270102", "submit", "exam", "1", "--picks", "a,c,", refused=True)

    tutor("20270102", "progress", "exam", "1", "--flags", "3")  # question 3 marked unsure, and answered right
    result = tutor("20270102", "submit", "exam", "1", "--picks", "a,c,c")
    assert "Continue button sends" in result  # the learner reads the result before the debrief starts
    assert "MOCK 1 · 2 of 3" in result and "Missed: 2" in result and "picked c, key b" in result
    assert "Right but marked unsure: question 3" in result and "SECRET-KEY-3" in result
    assert "NOT A PASS - the rule: pass with 2 of 3, and every question right in Part one" in flat(result)
    shown = json.loads(panel.read_text())
    assert (shown["phase"], shown["result"]["right"], shown["result"]["passed"]) == ("mock-result", 2, False)
    assert shown["result"]["parts"] == [{"name": "Part one", "right": 2, "total": 3, "all_right": True}]
    assert shown["result"]["misses"][0] | {"options": None} == {
        "n": 2, "prompt": "Question 2?", "options": None, "picked": "c", "key": "b",
        "explanation": "SECRET-KEY-2", "part": "Pawns", "unsure": False, "must": True, "items": []}
    # A miss no item covers would leave its skill's status untouched: the result says to add one once taught.
    assert "No item covers this idea" in result
    # every question comes back: the unsure hit to confirm, the sure hit on request
    assert [(x["n"], x["explanation"]) for x in shown["result"]["unsure"]] == [(3, "SECRET-KEY-3")]
    assert [x["n"] for x in shown["result"]["sure"]] == [1]

    # Through the debrief the result stays one click away, above each question; not on another day.
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Why b?", "--rubric", "x")
    shown = json.loads(panel.read_text())
    assert (shown["phase"], shown["result"]["id"], shown["result"]["right"]) == ("question", "1", 2)
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "e")
    tutor("20270103", "open", "exam")
    assert "result" not in json.loads(panel.read_text())

    again = tutor("20270102", "submit", "exam", "1", "--picks", "a,b,c")  # a second try cannot improve the score
    assert "already submitted" in again and "MOCK 1 · 2 of 3" in again
    state = json.loads((tmp_path / "exam" / "state.json").read_text())
    assert sum(a["purpose"] == "mock" for a in state["attempts"]) == 3
    assert "MOCK 1 · 2 of 3" in tutor("20270102", "mock", "exam", "1")
    assert "already submitted" in tutor("20270102", "progress", "exam", "1", "--picks", "a,b,c", refused=True)


def test_an_interrupted_sitting_resumes_and_the_clock_decides_the_timed_result(tutor, tmp_path):
    t0 = 1_800_000_000
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "abc"))
    tutor("20270102", "sit", "exam", "1", at=t0)
    tutor("20270102", "progress", "exam", "1", "--start", at=t0)
    tutor("20270102", "progress", "exam", "1", "--picks", "a,c,", "--flags", "2", "--pos", "2", at=t0 + 600)
    assert "Question 3: 'q' is not a letter, or nothing" in tutor("20270102", "progress", "exam", "1", "--picks",
                                                                   "a,c,q", at=t0 + 601, refused=True)

    # The panel closed and the session ended: a new session in another terminal finds the sitting as it was.
    opened = tutor("20270102", "open", "exam", terminal="t10", at=t0 + 900)
    assert "Mock 1 is under way (2 of 3 answered, 1 marked unsure, 30:00 left)" in opened
    shown = json.loads((tmp_path / "panel" / "t10.json").read_text())
    assert (shown["phase"], shown["mock"]["picks"], shown["mock"]["flags"], shown["mock"]["pos"]) == \
        ("mock", ["a", "c", ""], [2], 2)
    assert shown["mock"]["deadline"] == t0 + 45 * 60 and not shown["mock"]["time_up"]

    # Past 45 minutes the answers saved before it are the timed result; later changes are overtime practice.
    tutor("20270102", "progress", "exam", "1", "--picks", "a,b,c", at=t0 + 46 * 60, terminal="t10")
    result = tutor("20270102", "submit", "exam", "1", "--picks", "a,b,c", at=t0 + 47 * 60, terminal="t10")
    assert "MOCK 1 · 1 of 3" in result
    assert "Overtime practice, not the result: 3 of 3 (2 answers changed after the time was up)" in flat(result)
    assert "skipped, key c" in result


def test_a_prompt_takes_the_first_answer_only(tutor, tmp_path):
    review(tutor, "20270102")  # the verdict stays on show above the menu that follows it
    asked = tutor("20270102", "prompt", "--slug", "exam", "--question", "Quick or full session?",
                  "--option", "Quick", "--option", "Full")
    rid = asked.split("(prompt ")[1].split(")")[0]
    assert f"[panel answer {rid}]" in asked
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["phase"], shown["prompt"]["question"], shown["prompt"]["options"], shown["prompt"]["answer"]) == \
        ("prompt", "Quick or full session?", ["Quick", "Full"], None)
    assert shown["last"]["prompt"] == "Pawns per side?" and shown["last"]["feedback"]["result"] == "pass"
    assert "another session" in tutor("20270102", "answer", rid, "--text", "Quick", "--via", "panel",
                                      terminal="t3", refused=True)
    assert "Recorded (panel): Quick" in tutor("20270102", "answer", rid, "--text", "Quick", "--via", "panel")
    late = tutor("20270102", "answer", rid, "--text", "Full", refused=True)
    assert 'Already answered in the panel: "Quick"' in late
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["prompt"]["answer"], shown["prompt"]["via"]) == ("Quick", "panel")
    # An open question has no buttons, only the box; one with neither is refused. The verdict stays without --slug too.
    review(tutor, "20270105")
    tutor("20270105", "prompt", "--question", "Why do you want this?")
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["prompt"]["options"], shown["prompt"]["free"]) == ([], True)
    assert shown["last"]["feedback"]["result"] == "pass"
    tutor("20270102", "prompt", "--question", "Q?", "--no-free", refused=True)
    before = sorted((tmp_path / "panel" / "requests").iterdir())
    assert "Ask it in the chat" in tutor("20270102", "prompt", "--question", "Q?", "--option", "a", "--option", "b",
                                         terminal="")  # an ordinary answer, not an error
    assert sorted((tmp_path / "panel" / "requests").iterdir()) == before


def test_every_card_is_70_columns_wide(tutor, tmp_path):
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "A skill with a name longer than any card has room for", "--outcome", "x")
    tutor("20270101", "item", "exam", "--gist", "g", "--skill", "s2", "--kind", "concept", "--objective", "o", "--criterion", "c",
          "--source", "s")
    long = "A question long enough to wrap over several lines of the card, so the frame has to pad each one. " * 2
    cards = [
        tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--pos", "1 of 3", "--tag", "Apply",
              "--prompt", long, "--option", long, "--option", "short", "--option", "third", "--rubric", "b"),
        tutor("20270102", "followup", "exam", "--result", "partial", "--say", long, "--question", long),
        tutor("20270102", "grade", "exam", "--result", "fail", "--assist", "choice", "--miss", "blank",
              "--evidence", "a", "--feedback", long, "--feedback", "Source: rule book p.3"),
        tutor("20270102", "ask", "exam", "--purpose", "predict", "--skill", "s1", "--prompt", long, "--rubric", "b"),
        tutor("20270102", "map", "exam"),
        tutor("20270102", "grade", "exam", "--result", "void", "--evidence", "x", "--feedback", "Set aside."),
        tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i02", "--prompt", "Q?", "--rubric", "x"),
        tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "e", "--feedback",
              "Its foot holds a date, a skill and a bar."),  # the longest foot a card has
        sit_and_submit(tutor, tmp_path, "20270102", "1", "ab", "a,a"),
    ]
    tutor("20270102", "deadline", "exam", "20270501", "--label", "the citizenship test at the council office in town")
    cards[:0] = [
        tutor("20270102", "map", "exam"),
        tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s2", "--pos", "2 of 4", "--tag", "Spot the flaw",
              "--prompt", "a" + "兵は前に進み、斜めに取る。" * 9, "--rubric", "x"),
    ]
    assert "A skill with" in cards[1] and "… · Spot the flaw ─" in cards[1]
    assert "".join(cards[1].replace("│", " ").split()).count("兵は前に進み、斜めに取る。") == 9  # wrapped, and whole
    assert "─ next review 5 Jan 2027 · A skill" in cards[-2] and "─ 2 Jan 2027 ─" in cards[-1]
    for card in cards:
        fenced = card.split("```")[1].strip("\n").splitlines()
        widths = {sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in line) for line in fenced}
        assert widths == {70}, card


def test_panel_shows_the_question_and_verdict_but_never_the_rubric(tutor, tmp_path):
    panel = tmp_path / "panel" / "t9.json"
    tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns per side?",
          "--rubric", "SECRET-RUBRIC", "--option", "six", "--option", "eight", "--pos", "1 of 1")
    asked = panel.read_text()
    assert "SECRET-RUBRIC" not in asked
    shown = json.loads(asked)
    assert (shown["phase"], shown["question"]["prompt"], shown["question"]["options"]) == \
        ("question", "Pawns per side?", ["six", "eight"])

    tutor("20270102", "followup", "exam", "--result", "fail", "--say", "Six counts only the middle files.",
          "--question", "How many does Black start with?")
    nudged = json.loads(panel.read_text())
    assert (nudged["phase"], nudged["question"]["prompt"]) == ("question", "Pawns per side?")
    assert nudged["question"]["followups"] == [{"result": "fail", "verdict": "✗ NOT YET",
        "paragraphs": ["Six counts only the middle files."], "question": "How many does Black start with?"}]
    assert "SECRET-RUBRIC" not in panel.read_text()

    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "eight",
          "--feedback", "Right: 8 per side.")
    graded = json.loads(panel.read_text())
    assert graded["phase"] == "feedback"
    assert graded["feedback"]["verdict"] == "✓ RIGHT"
    assert graded["question"]["prompt"] == "Pawns per side?"
    assert graded["today"] == ["pass"]
    assert graded["feedback"]["review_on"] == "5 Jan 2027"  # box 1, 3 days: the follow-up left the schedule alone
    assert "SECRET-RUBRIC" not in panel.read_text()

    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Next?", "--rubric", "x")
    nxt = json.loads(panel.read_text())
    assert (nxt["question"]["prompt"], nxt["last"]["feedback"]["verdict"]) == ("Next?", "✓ RIGHT")
    assert nxt["question"]["followups"] == []  # a new question starts without the last one's follow-ups

    # A verdict also stays above a lesson that follows it, and above that lesson's check.
    tutor("20270102", "grade", "exam", "--result", "partial", "--miss", "mixup", "--evidence", "16",
          "--feedback", "Not 16.")
    tutor("20270102", "lesson", "exam", "--skill", "s1", "--title", "Two short-range pieces", "--part", "Side by side.",
          "--source", "rule book p.3")
    assert json.loads(panel.read_text())["last"]["feedback"]["verdict"] == "~ PARTLY"
    tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i01", "--keep-lesson",
          "--prompt", "Which piece moves straight but takes diagonally?", "--rubric", "The pawn")
    repair = json.loads(panel.read_text())
    assert (repair["lesson"]["title"], repair["last"]["feedback"]["verdict"]) == ("Two short-range pieces", "~ PARTLY")

    # Practice (asked again today, with its lesson on show) is not recall: the schedule and "held" ignore it.
    practised = tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "Pawns")
    assert "i01: practice logged" in practised
    tutor("20270102", "close", "exam", "--summary", "done", "--next", "Mock 3 first")
    closed = json.loads(panel.read_text())
    assert (closed["phase"], closed["held"], closed["practised"]) == ("closed", ["Pawns per side"], [])
    # The closing screen keeps the last verdict (graded in the same command) and says what comes next.
    assert (closed["last"]["feedback"]["verdict"], closed["next"]) == ("✓ RIGHT", ["Mock 3 first"])
    assert (closed["skills"][0]["tracked"], closed["skills"][0]["retained"]) == (1, 0)  # i01 is in box 1: not solid yet
    assert closed["skills"][0]["idea_states"] == ["once"]  # one block, recalled once


def test_lesson_shows_in_the_panel_and_leaves_the_schedule_alone(tutor, tmp_path):
    state = tmp_path / "exam" / "state.json"
    before = json.loads(state.read_text())["items"]
    printed = tutor("20270102", "lesson", "exam", "--skill", "s1", "--title", "The pawns",
                    "--part", "| Who | Pawns |\n|---|---|\n| Each side | 8 |", "--source", "rule book p.3")
    assert "| Each side | 8 |" in printed
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["phase"], shown["lesson"]) == ("lesson", {"skill": "Pawns", "title": "The pawns",
        "parts": ["| Who | Pawns |\n|---|---|\n| Each side | 8 |"], "source": "rule book p.3"})
    assert json.loads(state.read_text())["items"] == before

    # A step's check applies the step, so the step stays on show above it until the answer is graded.
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--keep-lesson",
          "--prompt", "A piece can move back a square. Is it a pawn?", "--rubric", "No: a king")
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["phase"], shown["lesson"]["title"]) == ("question", "The pawns")
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "a king")
    assert "lesson" not in json.loads((tmp_path / "panel" / "t9.json").read_text())


def test_a_prediction_is_never_counted_or_scheduled(tutor, tmp_path):
    state = tmp_path / "exam" / "state.json"
    before = json.loads(state.read_text())["items"]
    card = tutor("20270102", "ask", "exam", "--purpose", "predict", "--skill", "s1",
                 "--prompt", "White moves first. Which side gets more pawns?", "--rubric", "Neither: 8 each")
    assert "a guess is fine" in card
    graded = tutor("20270102", "grade", "exam", "--result", "fail", "--evidence", "said White")
    assert "Today:" not in graded
    assert "Pawns ○ 0/1" in flat(tutor("20270102", "map", "exam"))  # still not recalled
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["feedback"]["verdict"], shown["today"]) == ("○ NOT AS PREDICTED", [])
    assert json.loads(state.read_text())["items"] == before


@pytest.mark.parametrize("kind, flags", [("question", ["--purpose", "new"]), ("prediction", ["--purpose", "predict"]),
                                         ("step's check", ["--purpose", "new", "--keep-lesson"])])
def test_close_says_what_the_next_day_does_with_an_open_question(tutor, kind, flags):
    tutor("20270102", "lesson", "exam", "--skill", "s1", "--title", "T", "--part", "P", "--source", "S")
    tutor("20270102", "ask", "exam", *flags, "--skill", "s1", "--prompt", "Still open?", "--rubric", "x")
    closed = tutor("20270102", "close", "exam", "--summary", "s")
    same_day, next_day = (tutor(day, "open", "exam") for day in ("20270102", "20270103"))
    assert "show its card again" in same_day
    if kind == "question":
        assert "it is kept, and opens the next session" in closed and "show its card again" in next_day
    else:
        assert f"A {kind} is still open: from tomorrow it is set aside" in closed
        assert f"a {kind} left open" in next_day and "teach its step again" in next_day
        assert "show its card again" not in next_day
        refused = tutor("20270103", "rubric", "exam", refused=True)
        assert "`void`" in refused and "teach its step again" in refused
    assert "x" in tutor("20270102", "rubric", "exam").splitlines()  # the same day it is still marked


def test_each_command_takes_the_other_commands_name_for_the_same_text(tutor, tmp_path):
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--question", "Asked?", "--rubric", "x")
    assert "Say more" in tutor("20270102", "followup", "exam", "--result", "partial", "--feedback", "Say more",
                               "--prompt", "And then?")
    assert "Well done" in tutor("20270102", "grade", "exam", "--result", "pass", "--assist", "none", "--evidence", "e",
                                "--say", "Well done")
    tutor("20270102", "prompt", "--slug", "exam", "--prompt", "Which topic?")
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert (shown["prompt"]["question"], shown["last"]["prompt"]) == ("Which topic?", "Asked?")


def test_an_item_missed_on_two_days_is_stuck_until_it_is_repaired(tutor):
    for day in ("20270102", "20270103"):
        tutor(day, "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns per side?",
              "--rubric", "8")
        graded = tutor(day, "grade", "exam", "--result", "pass", "--assist", "hint", "--miss", "mixup",
                       "--evidence", "said 16, then 8 after a hint")
        assert "Today: 0 of 1 right without help." in graded
    opened = tutor("20270104", "open", "exam")
    assert "STUCK: missed on 2 days (mixed up with a near-twin) - repair it first" in opened

    # The repair: a lesson, then a question with it on show. Practice, so the box and the due date hold.
    tutor("20270104", "lesson", "exam", "--skill", "s1", "--title", "Two short-range pieces", "--part", "Side by side.",
          "--source", "rule book p.3")
    tutor("20270104", "ask", "exam", "--purpose", "review", "--items", "i01", "--keep-lesson",
          "--prompt", "Which piece moves straight but takes diagonally?", "--rubric", "Pawns")
    assert "practice logged" in tutor("20270104", "grade", "exam", "--result", "pass", "--confidence", "sure",
                                      "--evidence", "Pawns")
    # Anything more today is practice too, so the map points to tomorrow, not "due today".
    later = tutor("20270104", "map", "exam")
    assert "Pawns" in later and "tomorrow" in later and "no reviews due" in later
    reopened = tutor("20270105", "open", "exam")
    assert "STUCK" not in reopened
    assert "missed on 2 days (mixed up with a near-twin), repaired since: ask it plainly" in reopened
    assert "due 20270104, box 0" in reopened


def test_two_misses_in_five_ask_for_an_easier_question(tutor):
    # The middle answer is a correct pick from options: no credit towards the schedule, but not a miss either.
    for result, extra in [("partial", ["--miss", "blank"]), ("pass", ["--assist", "choice"]),
                          ("fail", ["--miss", "slip"])]:
        tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Q?", "--rubric", "x")
        graded = tutor("20270102", "grade", "exam", "--result", result, "--confidence", "think", "--evidence", "e",
                       *extra)
    assert "Today: 1 of 3 right without help. Below four in five: make the next one easier" in graded


def test_a_guess_never_earns_credit(tutor, tmp_path):
    tutor("20270102", "ask", "exam", "--purpose", "diagnostic", "--skill", "s1", "--prompt", "How many?",
          "--rubric", "8")
    placed = tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "guess", "--evidence", "8?",
                   "--feedback", "Right, though you were guessing.")
    assert "~ PARTLY THERE" in placed and "ALREADY YOURS" not in placed
    assert json.loads((tmp_path / "panel" / "t9.json").read_text())["today"] == []  # a starting question is not counted

    for day in ("20270102", "20270103"):  # no credit, but no miss either: nothing to repair
        tutor(day, "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
        tutor(day, "grade", "exam", "--result", "pass", "--confidence", "guess", "--evidence", "8?")
    opened = tutor("20270104", "open", "exam")
    assert "- i01" in opened and "STUCK" not in opened and "missed on" not in opened and "Pawns ○ 0/1" in flat(opened)

    tutor("20270102", "ask", "exam", "--purpose", "final", "--skill", "s1", "--prompt", "Final?", "--rubric", "x")
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "guess", "--evidence", "lucky")
    assert "finished" not in tutor("20270102", "list")

    tutor("20270102", "ask", "exam", "--purpose", "final", "--skill", "s1", "--prompt", "Final?", "--rubric", "x")
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "knew it")
    assert "finished" in tutor("20270102", "list")


def test_one_question_on_two_items_counts_once_today(tutor, tmp_path):
    tutor("20270101", "item", "exam", "--gist", "g", "--skill", "s1", "--kind", "concept", "--objective", "Bishops per side",
          "--criterion", "2", "--source", "rule book p.3")
    tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i01,i02", "--prompt", "Both?",
          "--rubric", "x")
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "8 and 2")
    assert json.loads((tmp_path / "panel" / "t9.json").read_text())["today"] == ["pass"]


def test_topics_lists_each_topic_with_its_numbers_and_nothing_else_in_the_folder(tutor, tmp_path):
    (tmp_path / "README.md").write_text("my notes")
    (tmp_path / "other").mkdir()
    (tmp_path / "other" / "state.json").write_text('{"serial": 3}')  # another program's
    topics = json.loads(tutor("20270102", "topics"))
    assert [(x["slug"], x["due"], x["skills"], x["at_target"]) for x in topics] == [("exam", 1, 1, 0)]
    listed = tutor("20270102", "list")
    assert "`exam`" in listed and "README" not in listed and "other" not in listed
    # A topic whose file cannot be read (a git conflict, say) is named, and stops no other topic.
    shutil.copytree(tmp_path / "exam", tmp_path / "torn")
    (tmp_path / "torn" / "state.json").write_text("<<<<<<< HEAD\n{}\n")
    assert [x["slug"] for x in json.loads(tutor("20270102", "topics"))] == ["exam"]
    assert "`exam`" in tutor("20270102", "list") and "Exam" in tutor("20270102", "open", "exam")
    tutor("20270102", "close", "exam", "--summary", "s")
    refusal = tutor("20270102", "open", "torn", refused=True)
    assert str(tmp_path / "torn" / "state.json") in refusal and "Traceback" not in refusal


def at_once(*calls):
    """Run the calls at the same time. Each gives what it printed, or None where the command was refused."""
    def outcome(call):
        try:
            return call()
        except AssertionError:
            return None
    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(outcome, calls))


def test_commands_on_one_topic_take_turns(tutor, tmp_path):
    # A big file, so that each command is a while between reading and writing, and the others get in between.
    state = tmp_path / "exam" / "state.json"
    state.write_text(json.dumps(json.loads(state.read_text()) | {"log": [{"date": "20260101", "summary": "x"}] * 40_000}))
    assert None not in at_once(*[lambda: tutor("20270102", "open", "exam")] * 8)
    assert [p.name for p in (tmp_path / "exam").iterdir() if "tmp" in p.name] == []

    # Two sessions ask at the same moment: one question is saved, and the others are told so.
    asked = at_once(*[lambda n=n: tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt",
                                        f"Question {n}?", "--rubric", "x") for n in range(8)])
    [kept] = [n for n, card in enumerate(asked) if card]
    assert json.loads(state.read_text())["pending"]["prompt"] == f"Question {kept}?"
    tutor("20270102", "grade", "exam", "--result", "void", "--evidence", "x")

    # The panel saves a pick while Finish is on its way: the result stands. Here the paper is the big file.
    state.write_text(json.dumps(json.loads(state.read_text()) | {"log": []}))
    for mid in ("1", "2"):
        rows = json.loads(Path(paper(tmp_path, "ab")).read_text())
        rows[0]["rubric"] = "x" * 3_000_000
        (tmp_path / "paper.json").write_text(json.dumps(rows))
        tutor("20270102", "queue", "exam", mid, "--paper", str(tmp_path / "paper.json"))
        tutor("20270102", "sit", "exam", mid)
        saves = [lambda mid=mid: tutor("20270102", "progress", "exam", mid, "--picks", "a,")] * 6
        at_once(*saves[:3], lambda mid=mid: tutor("20270102", "submit", "exam", mid, "--picks", "a,b"), *saves[3:])
        assert "2 of 2" in tutor("20270102", "mock", "exam", mid)
    assert sum(a["purpose"] == "mock" for a in json.loads(state.read_text())["attempts"]) == 4


def test_a_name_never_leads_out_of_the_topics_folder(tutor, tmp_path):
    outside = tmp_path / "outside"
    shutil.copytree(tmp_path / "exam", outside)
    root = {"TUTOR_ROOT": str(tmp_path / "topics")}
    (tmp_path / "topics").mkdir()
    for slug in ("../outside", str(outside), "..", ".hidden", ""):
        assert "is not a name" in tutor("20270102", "open", slug, refused=True, env_extra=root)
    assert "is not a name" in tutor("20270102", "queue", "exam", "../../outside/x", "--paper", paper(tmp_path, "ab"),
                                    refused=True)
    assert "is not a name" in tutor("20270102", "answer", "../t9", "--text", "x", refused=True)
    (tmp_path / "topics" / "linked").symlink_to(outside)  # a topic kept elsewhere, on purpose
    assert "Exam" in tutor("20270102", "open", "linked", env_extra=root)


def test_a_private_file_stays_private(tutor, tmp_path):
    state, notes = tmp_path / "exam" / "state.json", tmp_path / "exam" / "topic.md"
    umask = os.umask(0)
    os.umask(umask)
    assert state.stat().st_mode & 0o777 == notes.stat().st_mode & 0o777 == 0o666 & ~umask
    state.chmod(0o600)
    tutor("20270102", "open", "exam")
    assert state.stat().st_mode & 0o777 == 0o600


def test_a_pending_question_is_never_silently_replaced(tutor, tmp_path):
    assert "Nothing pending" in tutor("20270102", "rubric", "exam", refused=True)
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "First?", "--rubric", "SECRET-RUBRIC")
    refusal = tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Second?",
                    "--rubric", "y", refused=True)
    assert "A question is pending" in refusal
    assert json.loads((tmp_path / "exam" / "state.json").read_text())["pending"]["prompt"] == "First?"
    # Its rubric waits for the answer: `open` names the command that prints it.
    opened = tutor("20270102", "open", "exam")
    assert "SECRET-RUBRIC" not in opened and "`rubric exam`" in opened
    # Claude Code shows the learner the first lines of a command's output, and they may still get a second try.
    printed = tutor("20270102", "rubric", "exam").splitlines()
    assert printed.index("SECRET-RUBRIC") >= 12 and all(line.strip() for line in printed)
    # A mock would hide it and leave every later question blocked: it is graded or set aside first.
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "abc"))
    assert "grade` it before the mock" in tutor("20270102", "sit", "exam", "1", refused=True)
    # Whatever the panel shows, `panel` brings the pending question back.
    panel = tmp_path / "panel" / "t9.json"
    panel.write_text(json.dumps(json.loads(panel.read_text()) | {"phase": "mock-result"}))
    tutor("20270102", "panel", "exam")
    assert json.loads(panel.read_text())["question"]["prompt"] == "First?"
    assert json.loads(panel.read_text())["phase"] == "question"
    # So too when what it shows is an older question, graded since from another terminal.
    tutor("20270102", "grade", "exam", "--result", "void", "--evidence", "x", terminal="t10")
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Newer?", "--rubric", "x", terminal="t10")
    tutor("20270102", "panel", "exam")
    assert json.loads(panel.read_text())["question"]["prompt"] == "Newer?"
    # A question asked while a mock is under way is the newer of the two: it is shown first, then the mock again.
    tutor("20270102", "grade", "exam", "--result", "void", "--evidence", "x")
    tutor("20270102", "sit", "exam", "1")
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Third?", "--rubric", "x")
    tutor("20270103", "open", "exam")
    assert json.loads(panel.read_text())["phase"] == "question"
    tutor("20270103", "grade", "exam", "--result", "void", "--evidence", "x")
    tutor("20270103", "sit", "exam", "1")
    assert json.loads(panel.read_text())["phase"] == "mock"


def test_a_miss_stays_a_recheck_until_a_credited_review(tutor):
    review(tutor, "20270102")
    review(tutor, "20270105")
    tutor("20270112", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
    tutor("20270112", "grade", "exam", "--result", "fail", "--miss", "blank", "--evidence", "6")
    tutor("20270113", "ask", "exam", "--purpose", "new", "--items", "i01", "--prompt", "Black's?", "--rubric", "8")
    assert "recall is tested on 20270114" in tutor("20270113", "grade", "exam", "--result", "pass", "--confidence",
                                                   "sure", "--evidence", "8")
    assert "Pawns ! 0/1" in flat(tutor("20270113", "map", "exam"))
    review(tutor, "20270114")
    assert "Pawns ● 1/1" in flat(tutor("20270114", "map", "exam"))
    # A partly right answer, or one that needed a hint, is a miss as well.
    for day, next_day, graded in [("20270121", "20270122", ["--result", "partial"]),
                                  ("20270129", "20270130", ["--result", "pass", "--assist", "hint"])]:
        tutor(day, "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
        tutor(day, "grade", "exam", *graded, "--miss", "model", "--evidence", "e")
        missed = flat(tutor(day, "map", "exam"))
        assert "Pawns ! 0/1" in missed and "0 of 1 skill fully retained" in missed
        review(tutor, next_day)
        assert "Pawns ● 1/1" in flat(tutor(next_day, "map", "exam"))


def test_the_closing_screen_reports_only_this_session(tutor, tmp_path):
    def shown():
        return json.loads((tmp_path / "panel" / "t9.json").read_text())
    review(tutor, "20270102")
    tutor("20270105", "open", "exam")
    tutor("20270105", "ask", "exam", "--purpose", "new", "--items", "i01", "--prompt", "Flawed?", "--rubric", "8")
    tutor("20270105", "grade", "exam", "--result", "void", "--evidence", "misread")
    review(tutor, "20270105")
    tutor("20270105", "open", "exam")  # opened again: still the same session
    tutor("20270105", "close", "exam", "--summary", "s")
    assert [c["to"] for c in shown()["changes"]] == ["independent"]
    assert (shown()["held"], shown()["practised"]) == (["Pawns per side"], [])
    # Dates to read are in words, in English whatever the computer's language; what is stored is not touched.
    assert shown()["upcoming"] == ["12 Jan 2027"]
    assert json.loads((tmp_path / "exam" / "state.json").read_text())["items"][0]["due"] == "20270112"
    assert "Next reviews: 12 Jan 2027\n" in tutor("20270105", "close", "exam", "--summary", "s",
                                                  env_extra={"LC_ALL": "de_DE.UTF-8"})
    tutor("20270105", "close", "exam", "--summary", "again")
    assert shown()["changes"] == []
    # A set-aside question is not work done, and an overdue item answered as practice comes back tomorrow, not in the past.
    tutor("20270120", "open", "exam")
    tutor("20270120", "ask", "exam", "--purpose", "new", "--items", "i01", "--prompt", "Q?", "--rubric", "8")
    tutor("20270120", "grade", "exam", "--result", "void", "--evidence", "misread")
    tutor("20270120", "close", "exam", "--summary", "s")
    assert shown()["practised"] == []
    tutor("20270120", "ask", "exam", "--purpose", "new", "--items", "i01", "--prompt", "Q?", "--rubric", "8")
    tutor("20270120", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "8")
    assert shown()["feedback"]["review_on"] == "21 Jan 2027"
    # The day counts towards the streak though it was never closed.
    assert "streak 1 day" in flat(tutor("20270121", "map", "exam"))


def test_a_hint_leaves_the_question_as_asked_and_survives_a_break(tutor, tmp_path):
    tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns per side?",
          "--option", "6", "--option", "8", "--rubric", "the key is eight")
    tutor("20270102", "followup", "exam", "--result", "partial", "--say", "No question", refused=True)
    card = tutor("20270102", "followup", "exam", "--result", "hint", "--say", "Both sides have the same number.")
    assert "─ HINT ─" in card and "NOT YET" not in card
    question = json.loads((tmp_path / "panel" / "t9.json").read_text())["question"]
    assert question["options"] == ["6", "8"] and question["followups"][0]["question"] is None
    opened = tutor("20270103", "open", "exam")
    assert "Since asked: Both sides have the same number." in opened
    assert "--assist hint" in tutor("20270103", "grade", "exam", "--result", "pass", "--assist", "choice",
                                    "--evidence", "8", refused=True)


def stand_in(tmp_path, name, body):
    """A program called `name` for the script to find: the PATH that has it."""
    program = tmp_path / "bin" / name
    program.parent.mkdir(exist_ok=True)
    program.write_text(f"#!{sys.executable}\nimport json, os, pathlib, sys\ntmp = pathlib.Path({str(tmp_path)!r})\n{body}",
                       encoding="utf-8")
    program.chmod(0o755)
    return f"{program.parent}:/usr/bin:/bin"


@pytest.fixture
def herdr(tmp_path):
    """The environment of a Herdr terminal, with a stand-in for herdr-app: one terminal on screen, a pane list in the
    file `panes`, an error for a pane that is gone, a check that fails while `broken` exists, and a first split that
    comes too soon after an install (`fresh`)."""
    path = stand_in(tmp_path, "herdr-app", """
panes = tmp / "panes"
have = panes.read_text().split() if panes.exists() else []
if sys.argv[1] == "ls":
    print(json.dumps({"spaces": [{"tabs": [{"terminals": [{"terminal": "t9", "pane": "p0"}]}]}]})); sys.exit()
if sys.argv[1] == "check":
    (tmp / "fresh").touch()
    (pathlib.Path(sys.argv[2]) / "gpui-kit.d.ts").write_text("written by the check")
    sys.exit("main.js: unexpected token" if (tmp / "broken").exists() else 0)
command, args = sys.argv[2], json.loads(sys.argv[3])
if command == "pane.split" and (tmp / "fresh").exists():
    (tmp / "fresh").unlink(); print(json.dumps({"error": 'no mod "tutor" in mods/'})); sys.exit(1)
elif command == "pane.split":
    have.append(f"p{len(have) + 1}"); panes.write_text(" ".join(have)); print(json.dumps({"pane": have[-1]}))
elif command == "pane.close" and args["pane"] in have:
    have.remove(args["pane"]); panes.write_text(" ".join(have)); print(json.dumps({"ok": True}))
elif command == "pane.rename" and args["pane"] not in have:
    print(json.dumps({"error": "no pane"})); sys.exit(1)
else:
    print(json.dumps({"ok": True}))
""")
    return {"TUTOR_NO_PANEL": "", "PATH": path}


def in_panel(tmp_path, scenario, **given):
    """Run the panel's own code in Node, with stand-ins for Herdr's modules, and return what `scenario` returns.
    `texts(element)` is every text an element holds, `sent` what reached Claude, `file` what the panel file says."""
    code = (PLUGIN / "herdr/tutor/main.js").read_text(encoding="utf-8")
    module = tmp_path / "panel.mjs"
    module.write_text("""
const given = %s;
let file = null;
const sent = [];
const element = () => {
  const held = [];
  const el = new Proxy(() => {}, { get: (_t, name) => name === "held" ? held : (...args) => {
    if (name === "child") held.push(args[0]);
    if (name === "children") held.push(...args[0]);
    if (name === "when" && args[0]) args[1](el);
    return el;
  } });
  return el;
};
const texts = (x) => typeof x === "string" ? [x] : (x?.held ?? []).flatMap(texts);
class View {}
const [div, svg, v_flex, h_flex] = Array(4).fill(element);
const Textarea = { new: element }, TextView = { markdown: (_id, source) => element().child(source) };
const TextareaState = { new: () => { let text = ""; return { value: () => text, set_value: (t) => { text = t; },
  set_auto_grow() {}, on() {}, focus() {}, blur() {}, release() {} }; } };
const localStorage = { getItem: () => null, setItem() {} };
const [theme, shared, focused, nextCommand, watchFolder, run, setShared] = Array(7).fill(() => null);
const props = () => ({ home: true }), checking = () => true, settings = () => ({}), spaces = () => [];
const home = () => "/nowhere", appHome = home, fs = {};
const terminals = () => [{ address: "t9", status: "idle" }], panes = () => [{ pane: "p1", terminal: "t9" }];
const readTextFile = async () => JSON.stringify(file);
const exec = async () => ({ code: 0, stdout: JSON.stringify(given.topics ?? []), stderr: "" });
const hc = async (args) => { sent.push(args.at(-1)); return { code: 0 }; };
const cx = { focus_handle: () => ({ focus() {} }), notify() {}, stop_propagation() {}, spawn: (f) => f(cx) };
""" % json.dumps(given) + re.sub(r"(?ms)^import .*?;$", "", code) + """
const panel = new Tutor();
panel.init(null, cx);
panel.setSession({ terminal: "t9", pane: "p1", slug: "exam" });
console.log(JSON.stringify(await (async () => {%s})()));
""" % scenario, encoding="utf-8")
    done = subprocess.run(["node", str(module)], capture_output=True, encoding="utf-8")
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


needs_node = pytest.mark.skipif(not shutil.which("node"), reason="the panel's code runs in Node here")


@needs_node
def test_the_tutor_tab_says_what_is_due_and_when_a_topic_was_last_practised(tutor, tmp_path):
    tutor("20270102", "ask", "exam", "--purpose", "final", "--skill", "s1", "--prompt", "Final?", "--rubric", "x")
    tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "e")
    tutor("20270102", "open", "exam")
    shown = in_panel(tmp_path, "await panel.loadTopics(); return texts(panel.homeView(element()));",
                     topics=json.loads(tutor("20270103", "topics")))
    assert "1 due" in shown and "finished" not in shown  # finished, with a maintenance review waiting
    assert "last practised yesterday" in shown  # by the tutor's day, not this computer's


@needs_node
def test_a_mock_reopened_in_the_tutor_tab_shows_the_saved_picks(tutor, tmp_path):
    screen = tmp_path / "panel" / "t9.json"
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "abc"))
    tutor("20270102", "sit", "exam", "1")
    tutor("20270102", "progress", "exam", "1", "--start", "--picks", "a,,")
    before = json.loads(screen.read_text())
    tutor("20270102", "progress", "exam", "1", "--picks", "b,c,a")  # from another window, once this one has left
    picks = in_panel(tmp_path, """
        file = given.before; await panel.load(); panel.finish(cx);
        panel.setSession({ terminal: "t9", pane: "p1", slug: "exam" });
        file = given.after; await panel.load(); return panel.mock.picks;
    """, before=before, after=json.loads(screen.read_text()))
    assert picks == ["b", "c", "a"]


@needs_node
def test_a_hint_and_the_last_verdict_have_keys(tutor, tmp_path):
    review(tutor, "20270102")
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Next?", "--rubric", "x")
    seen = in_panel(tmp_path, """
        file = given.screen; await panel.load();
        const open = panel.showLast; panel.key({ key: "v" }, cx);
        const folded = panel.showLast; panel.key({ key: "?" }, cx);
        return [open, folded, sent];
    """, screen=json.loads((tmp_path / "panel" / "t9.json").read_text()))
    assert seen == [True, False, ["hint"]]


def panel_files(plugin):
    """The panel as the plugin ships it. Herdr writes two more files into a folder it runs, such as a linked checkout."""
    source = plugin / "herdr" / "tutor"
    return {str(p.relative_to(source)) for p in source.rglob("*") if p.is_file()} - {"gpui-kit.d.ts", "jsconfig.json"}


ASKED = "has not been asked about the tutor's panel"


def test_the_panel_opens_once_and_a_missing_one_is_never_claimed(tutor, tmp_path, herdr):
    assert "Opened the tutor panel" in tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    assert "is open beside" in tutor("20270102", "open", "exam", env_extra=herdr)
    assert "is open beside" in tutor("20270102", "panel", "exam", env_extra=herdr)
    assert (tmp_path / "panes").read_text() == "p1"
    (tmp_path / "panes").write_text("closed-by-the-learner")
    assert "Opened the tutor panel" in tutor("20270102", "open", "exam", env_extra=herdr)
    # Without the app, or for a terminal it does not show, the skill is sent to the chat instead.
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "abc"))
    (tmp_path / "bin" / "herdr-app").unlink()
    assert "Ask it in the chat" in tutor("20270102", "prompt", "--question", "Q?", env_extra=herdr)
    assert not list((tmp_path / "panel" / "requests").glob("*.json"))
    sat = tutor("20270102", "sit", "exam", "1", env_extra=herdr)
    assert "herdr-app is not installed" in sat and "AskUserQuestion" in sat
    # The whole paper is there to put to the learner, with what they have picked so far, and no key.
    tutor("20270102", "progress", "exam", "1", "--picks", ",c,", "--flags", "2")
    again = tutor("20270102", "sit", "exam", "1", env_extra=herdr)
    assert "1. Question 1?\n   a) one\n   b) two\n   c) three\n" in again
    assert "2. Question 2? (picked c, marked unsure)\n" in again and "SECRET-KEY" not in again


def test_the_panel_question_is_asked_once_and_no_keeps_everything_in_the_chat(tutor, tmp_path, herdr):
    for asked in (tutor("20270102", "list", env_extra=herdr), tutor("20270102", "open", "exam", env_extra=herdr),
                  tutor("20270102", "prompt", "--question", "Q?", env_extra=herdr)):
        assert ASKED in asked and "tutorctl panel-setup no" in asked
        assert all(program in asked for program in ("Python", "`hc`", "`herdr-app`", "your shell", "`claude`"))
        assert "Ask it in the chat" not in asked
    assert ASKED not in tutor("20270102", "list")  # started from the Tutor tab
    assert ASKED not in tutor("20270102", "list", terminal="", env_extra=herdr)  # not a Herdr terminal

    tutor("20270102", "panel-setup", "no", env_extra=herdr)
    assert ASKED not in tutor("20270102", "list", env_extra=herdr)
    assert "chose the chat" in tutor("20270102", "open", "exam", env_extra=herdr)
    assert "Ask it in the chat" in tutor("20270102", "prompt", "--question", "Q?", env_extra=herdr)
    assert not (tmp_path / "herdr").exists()
    # Nothing printed sends the learner to a panel they do not have.
    lesson = tutor("20270102", "lesson", "exam", "--skill", "s1", "--title", "T", "--part", "P", "--source", "S",
                   env_extra=herdr)
    assert "in the panel" not in lesson
    tutor("20270102", "queue", "exam", "1", "--paper", paper(tmp_path, "ab"))
    tutor("20270102", "sit", "exam", "1", env_extra=herdr)
    result = tutor("20270102", "submit", "exam", "1", "--picks", "a,a", env_extra=herdr)
    assert "in the panel" not in result and "Relay the result" in result

    assert "is installed" in tutor("20270102", "panel-setup", "yes", env_extra=herdr)  # the answer can change
    assert (tmp_path / "panes").read_text() == "p1"
    tutor("20270102", "panel-setup", "no", env_extra=herdr)
    assert (tmp_path / "panes").read_text() == ""  # and "no" closes the panel it opened
    from_tab = tutor("20270102", "panel-setup", "no", env_extra=herdr | {"TUTOR_NO_PANEL": "1"})
    assert "Tell the learner" in from_tab and "Tutor tab" in from_tab


def test_yes_installs_a_panel_that_runs_on_its_own(tutor, tmp_path, herdr):
    settings = tmp_path / "herdr" / "settings.json"
    settings.parent.mkdir()
    settings.write_text("{}")
    os.utime(settings, (0, 0))
    mod = tmp_path / "herdr" / "mods" / "tutor"

    (tmp_path / "broken").touch()
    failed = tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    assert "Tell the learner" in failed and "Herdr's check: main.js: unexpected token" in failed and "panel on" in failed
    assert not mod.exists()
    (tmp_path / "broken").unlink()
    again = tutor("20270102", "open", "exam", env_extra=herdr)
    assert "`panel on`" in again and "Tell the learner" not in again  # told once
    assert not mod.exists()  # not tried again until the learner asks, or the plugin is updated

    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    assert {str(p.relative_to(mod)) for p in mod.rglob("*") if p.is_file()} == panel_files(PLUGIN) | {"tutor.py"}
    assert settings.read_text() == "{}" and settings.stat().st_mtime > 0  # touched, so Herdr loads the font
    topics = json.loads(tutor("20270102", "topics", script=mod / "tutor.py"))
    assert [x["slug"] for x in topics] == ["exam"]


def test_a_link_is_used_as_it_is_and_never_written_through(tutor, tmp_path, herdr):
    mods, checkout = tmp_path / "herdr" / "mods", tmp_path / "checkout"
    shutil.copytree(PLUGIN / "herdr" / "tutor", checkout)
    before = {p: p.read_bytes() for p in checkout.rglob("*") if p.is_file()}
    mods.mkdir(parents=True)
    (mods / "tutor").symlink_to(checkout)  # how a developer runs the panel from a checkout
    assert "Opened the tutor panel" in tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    newer = plugin_at(tmp_path, "9.0.1")
    assert "is open beside" in tutor("20270102", "open", "exam", env_extra=herdr, script=newer)
    tutor("20270102", "panel-setup", "remove", env_extra=herdr)
    assert {p: p.read_bytes() for p in checkout.rglob("*") if p.is_file()} == before and (mods / "tutor").is_symlink()

    # A link inside an installed panel, to a file or a folder that matches, is an edit all the same.
    (mods / "tutor").unlink()
    for name in ("star.svg", "fonts"):  # the next version has no star.svg
        tutor("20270102", "panel-setup", "yes", env_extra=herdr)
        inside = mods / "tutor" / name
        inside.rename(tmp_path / name)
        inside.symlink_to(tmp_path / name)
        assert "was edited, so it was left alone" in tutor("20270102", "open", "exam", env_extra=herdr, script=newer)
        assert inside.is_symlink() and (mods / "tutor" / "main.js").read_text() != "// 9.0.1"
        shutil.rmtree(mods / "tutor")


def test_remove_takes_out_what_the_tutor_installed_and_nothing_else(tutor, tmp_path, herdr):
    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    tutor("20270102", "prompt", "--slug", "exam", "--question", "Q?", env_extra=herdr)
    mod, cache = tmp_path / "herdr" / "mods" / "tutor", tmp_path / "panel"
    for name in ("jsconfig.json", "gpui-kit.d.ts"):
        (mod / name).write_text("written by Herdr")
    # Herdr has another home by now, with a mod of the same name.
    other = tmp_path / "other" / "mods" / "tutor" / "main.js"
    other.parent.mkdir(parents=True)
    other.write_text("// theirs")
    removed = tutor("20270102", "panel-setup", "remove", env_extra=herdr | {"HERDR_APP_HOME": str(tmp_path / "other")})
    assert not mod.exists() and not cache.exists() and not (tmp_path / "state").exists()
    assert "Left" not in removed and (tmp_path / "panes").read_text() == "" and other.read_text() == "// theirs"
    # What comes after leaves no records of its own again, and none in the topic's folder.
    tutor("20270102", "map", "exam", env_extra=herdr)
    tutor("20270102", "open", "exam", env_extra=herdr)
    assert not (tmp_path / "state").exists()
    assert sorted(p.name for p in (tmp_path / "exam").iterdir()) == ["reference.md", "state.json", "topic.md"]

    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    (tmp_path / "state" / "locks").mkdir()
    (tmp_path / "state" / "locks" / "topic-exam.lock").touch()  # from 1.0.0
    tutor("20270102", "panel-setup", "remove", env_extra=herdr)
    assert not (tmp_path / "state").exists()

    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    (mod / "main.js").write_text("// mine")
    (mod / "notes.txt").write_text("mine")
    (cache / "papers").mkdir()
    removed = tutor("20270102", "panel-setup", "remove", env_extra=herdr)
    assert "Tell the learner" in removed and all(str(p) in removed for p in (mod / "main.js", mod / "notes.txt",
                                                                             cache / "papers"))
    assert sorted(p.name for p in mod.iterdir()) == ["main.js", "notes.txt"] and (cache / "papers").exists()


def plugin_at(tmp_path, number):
    """A copy of the plugin at another version, its panel changed (main.js and moon.svg differ, star.svg is gone,
    extra.svg is new): the path of its script."""
    plugin = tmp_path / "plugins" / number
    shutil.copytree(PLUGIN, plugin)
    manifest = plugin / ".claude-plugin" / "plugin.json"
    manifest.write_text(json.dumps(json.loads(manifest.read_text(encoding="utf-8")) | {"version": number}))
    (plugin / "herdr" / "tutor" / "main.js").write_text(f"// {number}")
    (plugin / "herdr" / "tutor" / "star.svg").unlink()
    for name in ("moon.svg", "extra.svg"):
        (plugin / "herdr" / "tutor" / name).write_text(f"<!-- {number} -->")
    return plugin / "skills" / "tutor" / "scripts" / "tutor.py"


def test_a_plugin_update_refreshes_only_a_panel_nobody_edited(tutor, tmp_path, herdr):
    mod = tmp_path / "herdr" / "mods" / "tutor"
    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    (mod / "jsconfig.json").write_text("written by Herdr")  # not part of the panel, so not an edit
    newer = plugin_at(tmp_path, "9.0.9")
    assert 'Tell the learner: "The tutor panel was updated to 9.0.9."' in tutor(
        "20270102", "open", "exam", env_extra=herdr | {"TUTOR_NO_PANEL": "1"}, script=newer)  # from the Tutor tab too
    assert (mod / "main.js").read_text() == "// 9.0.9" and not (mod / "star.svg").exists()
    # A session still on the older version leaves the newer panel in place.
    assert "updated" not in tutor("20270102", "open", "exam", env_extra=herdr)
    assert (mod / "main.js").read_text() == "// 9.0.9"

    (mod / "main.js").write_text("// mine")
    newest = plugin_at(tmp_path, "9.0.10")
    told = tutor("20270102", "open", "exam", env_extra=herdr, script=newest)
    assert "Tell the learner" in told and "was edited, so it was left alone" in told and "panel on" in told
    assert "is open beside" in told  # and still used
    assert "was edited" not in tutor("20270102", "open", "exam", env_extra=herdr, script=newest)
    assert (mod / "main.js").read_text() == "// mine"


def test_two_versions_installing_at_once_leave_the_newer_one_on_record(tutor, tmp_path, herdr):
    scripts = [plugin_at(tmp_path, number) for number in ("9.0.1", "9.0.2")] * 3
    assert None not in at_once(*[lambda s=s: tutor("20270102", "panel-setup", "yes", env_extra=herdr, script=s)
                                 for s in scripts])
    record = json.loads((tmp_path / "state" / "panel.json").read_text())["installed"]
    assert record["version"] == "9.0.2" and (tmp_path / "herdr" / "mods" / "tutor" / "main.js").read_text() == "// 9.0.2"


def test_a_file_the_person_added_to_the_panel_is_never_overwritten(tutor, tmp_path, herdr):
    mod = tmp_path / "herdr" / "mods" / "tutor"
    tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    (mod / "extra.svg").write_text("mine")  # a name the next version starts to use
    told = tutor("20270102", "open", "exam", env_extra=herdr, script=plugin_at(tmp_path, "9.0.1"))
    assert "was edited, so it was left alone" in told
    assert (mod / "extra.svg").read_text() == "mine" and (mod / "star.svg").exists()


@pytest.mark.parametrize("installed", [False, True])
def test_an_install_or_update_killed_partway_is_finished_by_the_next_session(tutor, tmp_path, herdr, installed):
    mod = tmp_path / "herdr" / "mods" / "tutor"
    if installed:
        tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    script = plugin_at(tmp_path, "9.0.1")
    (tmp_path / "killed.py").write_text(f"""
import os, runpy, shutil, sys
copy, last = shutil.copyfile, []  # main.js is copied last: first for Herdr's check, then for the panel itself
def copyfile(source, *args, **more):
    last.extend(["main.js"] if source.name == "main.js" else [])
    return copy(source, *args, **more) if len(last) < 2 else os._exit(9)
shutil.copyfile = copyfile
sys.argv = [{str(script)!r}, "panel-setup", "yes"]
runpy.run_path(sys.argv[0], run_name="__main__")
""")
    assert "Traceback" not in tutor("20270102", refused=True, env_extra=herdr, script=tmp_path / "killed.py")
    done = tutor("20270102", "open", "exam", env_extra=herdr, script=script)
    assert ("updated to 9.0.1" if installed else "The tutor panel is installed") in done
    assert (mod / "main.js").read_text() == "// 9.0.1" and not (mod / "star.svg").exists()


def test_a_panel_the_tutor_did_not_install_is_never_touched(tutor, tmp_path, herdr):
    theirs = tmp_path / "herdr" / "mods" / "tutor" / "main.js"
    theirs.parent.mkdir(parents=True)
    theirs.write_text("// theirs")
    told = tutor("20270102", "panel-setup", "yes", env_extra=herdr)
    assert "Tell the learner" in told and "did not install" in told and "panel on" in told
    assert "Tell the learner" not in tutor("20270102", "open", "exam", env_extra=herdr)  # told once
    assert [p.name for p in theirs.parent.iterdir()] == ["main.js"] and theirs.read_text() == "// theirs"


def started(tutor, tmp_path, *slug, program):
    """Run the command the Tutor tab is given, with a stand-in for `program` that records what reached it."""
    path = stand_in(tmp_path, program, """
(tmp / "ran").write_text(json.dumps({"args": sys.argv[1:], "cwd": os.getcwd(), "env": dict(os.environ)}))
""")
    argv = json.loads(tutor("20270102", "start", *slug, env_extra={"SHELL": "/bin/bash"}))
    env = {"PATH": path, "HOME": str(tmp_path), "HC_TERMINAL_ID": "t9"}
    done = subprocess.run(argv, env=env, stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8",
                          start_new_session=True)
    assert done.returncode == 0, done.stderr
    ran = json.loads((tmp_path / "ran").read_text(encoding="utf-8"))
    # Whatever starts: this pane is its panel, and no grey suggestion shows the answer.
    assert (ran["env"]["TUTOR_NO_PANEL"], ran["env"]["CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION"]) == ("1", "false")
    return ran


def test_the_tutor_tab_starts_claude_in_the_topics_folder(tutor, tmp_path):
    tutor("20270102", "open", "exam")
    screen = tmp_path / "panel" / "t9.json"
    assert screen.exists()
    ran = started(tutor, tmp_path, "exam", program="claude")
    assert ran["args"][-2:] == ["--", "/tutor:tutor exam"] and "Bash(tutorctl *)" in ran["args"]
    assert os.path.samefile(ran["cwd"], tmp_path)
    assert not screen.exists()  # the screen of an earlier session in this terminal
    assert started(tutor, tmp_path, program="claude")["args"][-1] == "/tutor:tutor"  # a new topic has no slug yet
    assert "No topic 'nope'" in tutor("20270102", "start", "nope", refused=True)


def test_a_launch_command_gets_the_slug_as_one_argument(tutor, tmp_path):
    slug = "a b; touch $(echo pwned)"  # a folder made by hand can have any name
    shutil.copytree(tmp_path / "exam", tmp_path / slug)
    (tmp_path / "config.json").write_text(json.dumps({"launch": "learn --quietly"}))
    ran = started(tutor, tmp_path, slug, program="learn")
    assert ran["args"] == ["--quietly", slug]
    assert not (tmp_path / "pwned").exists()


def test_settings_place_the_topics_and_a_wrong_file_is_named(tutor, tmp_path):
    config = tmp_path / "config.json"
    config.write_text(json.dumps({"root": str(tmp_path / "élan"), "timezone": "Pacific/Kiritimati"}), encoding="utf-8")
    env = {"TUTOR_ROOT": ""}
    assert str(tmp_path / "élan") in tutor("20270102", "init", "knots", "--topic", "Knots", env_extra=env)
    tutor("", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Q?", "--rubric", "x")
    assert json.loads((tmp_path / "panel" / "t9.json").read_text(encoding="utf-8"))["updated"].endswith("+14:00")

    for text, problem in [("{", "Expecting"), ("[]", "JSON object"), ('{"rot": "~/x"}', "unknown setting 'rot'"),
                          ('{"root": 3}', "root must be text"), ('{"root": "topics"}', "root must be a full path"),
                          ('{"root": "~nobody-here/x"}', "root must be a full path"),
                          (json.dumps({"root": str(config)}), "is not a folder"),
                          ('{"timezone": "Mars/Olympus"}', "no timezone 'Mars/Olympus'")]:
        config.write_text(text)
        refusal = tutor("20270102", "list", refused=True)
        assert str(config) in refusal and problem in refusal


def test_text_survives_the_shell_and_the_locale(tutor, tmp_path):
    # Claude Code stops for permission on a quoted line that starts with #, so the skill writes it as \\#.
    printed = tutor("20270102", "lesson", "exam", "--skill", "s1", "--title", "Comments — naïve ✓",
                    "--part", "\\# Heading\n\n```sh\n  \\# a comment\necho \\# kept\n```", "--source", "manual",
                    env_extra={"PYTHONIOENCODING": "ascii"})
    assert "# Heading\n\n```sh\n  # a comment\necho \\# kept\n```" in printed and "naïve ✓" in printed
    assert "naïve ✓" in (tmp_path / "exam" / "state.json").read_text(encoding="utf-8")

    # A text can look like a flag: it is still the value of the flag before it.
    tutor("20270102", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "--help", "--rubric", "-x")
    card = tutor("20270102", "grade", "exam", "--result", "pass", "--confidence", "sure", "--evidence", "--help",
                 "--feedback", "--version is the other one")
    assert "--version is the other one" in card
    assert json.loads((tmp_path / "exam" / "state.json").read_text(encoding="utf-8"))["attempts"][-1]["evidence"] == "--help"

    # One backslash comes out, so \\\\# still gives a line that starts with \\#. The --name=text form is the same.
    def recorded(text, *via):
        rid = tutor("20270102", "prompt", "--question", "Q?").split("(prompt ")[1].split(")")[0]
        return tutor("20270102", "answer", rid, f"--text={text}", *via).split(": ", 1)[1].rstrip("\n")
    assert recorded("\\# five") == "# five" and recorded("\\\\# five") == "\\# five"
    assert recorded("\\# five", "--via", "panel") == "\\# five"  # the learner's own typing, not the skill's


def test_the_help_and_the_rules_put_what_the_learner_may_not_see_last(tutor):
    # The start of a command is on the learner's screen before the question is answered.
    for command, hidden in (("path", "--step STEP"), ("note", "--text TEXT"), ("skill", "--outcome OUTCOME"),
                            ("item", "--objective OBJECTIVE"), ("item", "--criterion CRITERION")):
        usage = flat(tutor("20270102", command, "--help")).split(" options:")[0]
        assert usage.index("--gist GIST") < usage.index(hidden)
    usage = flat(tutor("20270102", "ask", "--help")).split(" options:")[0]
    assert usage.index("--rubric RUBRIC") > max(usage.index(f"--{x}") for x in ("prompt", "option", "keep-lesson", "tag"))
    assert "--rubric '...'`" in tutor("20270102", "open", "exam")


def test_tutorctl_runs_the_script(tmp_path):
    env = {name: str(tmp_path / name) for name in ("TUTOR_ROOT", "TUTOR_PANEL_DIR", "TUTOR_CONFIG", "TUTOR_STATE_DIR")}
    done = subprocess.run([str(PLUGIN / "bin" / "tutorctl"), "list"], env=os.environ | env | {"HC_TERMINAL_ID": ""},
                          capture_output=True, encoding="utf-8")
    assert done.stdout == f"No topics yet in {tmp_path / 'TUTOR_ROOT'}.\n", done.stderr


def test_a_new_topic_reads_as_new(tutor, tmp_path):
    tutor("20270101", "init", "My Topic; ls", "--topic", "X", refused=True)
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "Rooks", "--outcome", "x")
    assert "Rooks no ideas yet" in flat(tutor("20270101", "map", "exam"))
    assert "| never |" in tutor("20270101", "list")
    assert "No skill s9" in tutor("20270101", "ask", "exam", "--purpose", "new", "--skill", "s9", "--prompt", "Q?",
                                  "--rubric", "x", refused=True)
    (tmp_path / "exam" / "topic.md").write_text("## Mission\n\n- **Why**: pass it\n")
    assert "Mission: pass it" in tutor("20270101", "open", "exam")
    tutor("20270101", "deadline", "exam", "20270111", "--label", "the exam")
    refusal = tutor("20270101", "deadline", "exam", "2027-05-01", "--label", "the exam", refused=True)
    assert "YYYYMMDD" in refusal and "Traceback" not in refusal
    assert "10 days to the exam" in flat(tutor("20270101", "map", "exam"))


def test_the_learner_hears_how_to_go_on_after_a_declined_search(tutor):
    created = tutor("20270101", "init", "new", "--topic", "New")  # before the first search
    assert "Tell the learner" in created and "type 'go on'" in created


def test_a_new_topic_says_what_a_search_may_hold(tutor):
    # A search is on the learner's screen before the starting questions, so it names the topic, not its answer.
    created = tutor("20270101", "init", "tides", "--topic", "How tides work")
    assert "`How tides work <source>`" in created and "every search" in created


def test_the_starting_questions_come_before_the_first_lesson(tutor):
    starting = "Next: the starting questions"
    tutor("20270101", "init", "new", "--topic", "New")
    assert starting not in tutor("20270101", "open", "new")  # no skills to ask about yet
    assert starting in tutor("20270101", "open", "exam")
    tutor("20270101", "ask", "exam", "--purpose", "diagnostic", "--skill", "s1", "--prompt", "Q?", "--rubric", "x")
    assert starting not in tutor("20270101", "open", "exam")
    tutor("20270101", "grade", "exam", "--result", "fail", "--evidence", "e")
    assert starting not in tutor("20270101", "open", "exam")


def test_a_note_goes_into_its_section_and_only_its_gist_is_printed(tutor, tmp_path):
    topic = tmp_path / "exam" / "topic.md"
    topic.write_text(topic.read_text() + "\nWritten by hand.\n")

    def note(section, gist, *texts, more=(), refused=False):
        return tutor("20270102", "note", "exam", "--section", section, "--gist", gist,
                     *[x for text in texts for x in ("--text", text)], *more, refused=refused)
    # The labels `init` left empty are filled where they stand, with or without their dash.
    assert note("Mission", "What you are after.", "- Why: win\n  at chess", "Constraints: SECRET") == "What you are after.\n"
    note("Sources", "Where the lessons come from.", "- Rule book: SECRET pawns take sideways", "- A second book")
    note("Sources", "One more source.", "- A third book")
    note("Notes", "How you like to learn.", "| 20270102 | Sat | Rooks |\n## not a section")
    assert topic.read_text().split("# Exam\n", 1)[1] == """
## Mission

- Why: win
  at chess
- Success looks like:
- Constraints: SECRET
- Out of scope:

## Brief

## Sources

- Rule book: SECRET pawns take sideways
- A second book
- A third book

## Paths

## Notes

Written by hand.

| 20270102 | Sat | Rooks |
### not a section
"""
    opened = tutor("20270102", "open", "exam")
    assert "Mission: win at chess" in opened and "Sat · Rooks" in opened

    assert "`- Why: ...`" in note("Mission", "Changed.", "- Constraints: none", more=["--replace"], refused=True)
    note("Mission", "Changed.", "- Why: draw", more=["--replace"])
    note("Sources", "Changed.", "- One book", more=["--replace"])
    assert "## Mission\n\n- Why: draw\n\n## Brief\n\n## Sources\n\n- One book\n\n## Paths\n" in topic.read_text()
    assert "Written by hand." in topic.read_text()


def test_a_path_is_saved_without_showing_its_steps(tutor, tmp_path):
    topic = tmp_path / "exam" / "topic.md"
    by_hand = "- Pawns: 1. they move forward; 2. they take sideways"  # how a path was written before
    topic.write_text(topic.read_text().replace("## Paths\n", f"## Paths\n\n{by_hand}\n") + "\n- my own note\n")
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "Rooks", "--outcome", "x")

    def save(sid, gist, *steps):
        return tutor("20270102", "path", "exam", "--skill", sid, "--gist", gist, *[x for s in steps for x in ("--step", s)])
    printed = save("s1", "Where pawns go.", "SECRET one", "SECRET two\n## not a heading")
    assert printed.startswith("Where pawns go.\n") and "SECRET" not in printed
    save("s2", "Where rooks go.", "straight lines")
    save("s1", "Pawns, again.", r"a \1 step")  # changed after an answer: this skill's block only
    assert topic.read_text().split("## Paths\n")[1] == f"""
{by_hand}

### Pawns (s1)

Pawns, again.

1. a \\1 step

### Rooks (s2)

Where rooks go.

1. straight lines

## Notes

- my own note
"""
    topic.write_text("# Exam\n\nNo headings left.\n")
    save("s2", "Where rooks go.", "straight lines")
    assert topic.read_text().startswith("# Exam\n\nNo headings left.\n\n## Paths\n\n### Rooks (s2)\n")
    assert "No skill s9" in tutor("20270102", "path", "exam", "--skill", "s9", "--gist", "g", "--step", "x", refused=True)


def test_a_skill_and_an_item_are_saved_without_showing_what_they_hold(tutor, tmp_path):
    added = tutor("20270102", "skill", "exam", "--gist", "How rooks\nmove.", "--name", "Rooks", "--outcome", "SECRET")
    assert added == "How rooks move.\ns2: Rooks\n"
    added = tutor("20270102", "item", "exam", "--gist", "Something to keep.", "--skill", "s2", "--kind", "concept",
                  "--objective", "SECRET", "--criterion", "SECRET", "--source", "SECRET")
    assert added == "Something to keep.\ni02 added; first review 20270103.\n"
    # An id of Claude's own is no error: the script's number is the one that counts, and it is printed.
    assert "s3: Kings" in tutor("20270102", "skill", "exam", "--id", "kings", "--gist", "g", "--name", "Kings", "--outcome", "x")
    assert "s4: Queens" in tutor("20270102", "skill", "exam", "queens", "--gist", "g", "--name", "Queens", "--outcome", "x")
    skills = json.loads((tmp_path / "exam" / "state.json").read_text())["skills"]
    assert [sk["id"] for sk in skills] == ["s1", "s2", "s3", "s4"] and skills[1]["outcome"] == "SECRET"


def test_open_prints_todays_row_of_the_programme(tutor, tmp_path):
    (tmp_path / "exam" / "topic.md").write_text("## Programme\n\n| Date | Day | New work |\n|---|---|---|\n"
                                               "| 20270102 | Sat | Read pp10-22 |\n| 20270103 | Sun | Mock 2 |\n")
    assert "Today's plan (topic.md programme): Sat · Read pp10-22" in tutor("20270102", "open", "exam")
    assert "Today's plan" not in tutor("20270104", "open", "exam")


def test_open_starts_on_the_item_with_the_cleanest_record(tutor):
    tutor("20270102", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns per side?",
          "--rubric", "8")
    tutor("20270102", "grade", "exam", "--result", "fail", "--miss", "blank", "--evidence", "nothing came")
    tutor("20270102", "item", "exam", "--gist", "g", "--skill", "s1", "--kind", "concept", "--objective", "Bishops per side",
          "--criterion", "2", "--source", "rule book p.3")
    opened = tutor("20270103", "open", "exam")
    assert 0 < opened.index("- i02") < opened.index("- i01")
    # The first open in a terminal started from the Tutor tab (TUTOR_NO_PANEL) uses that tab as its panel.
    assert "Using the existing Tutor panel." in tutor("20270103", "open", "exam", terminal="t11")


def test_open_mixes_skills_and_puts_misses_first_before_the_cap(tutor):
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "Rooks", "--outcome", "x")
    for n in range(6):  # six older pawn items, all due before the rook item
        tutor("20270101", "item", "exam", "--gist", "g", "--skill", "s1", "--kind", "concept", "--objective", f"Pawn {n}",
              "--criterion", "x", "--source", "p")
    tutor("20270103", "item", "exam", "--gist", "g", "--skill", "s2", "--kind", "concept", "--objective", "Castling",
          "--criterion", "x", "--source", "p")
    tutor("20270105", "ask", "exam", "--purpose", "review", "--items", "i03", "--prompt", "Q?", "--rubric", "x")
    tutor("20270105", "grade", "exam", "--result", "fail", "--miss", "blank", "--evidence", "e")
    opened = tutor("20270106", "open", "exam", "--cap", "3")
    due = [line.split()[1] for line in opened.splitlines() if line.startswith("- i")]
    # Capped after choosing: the lapsed pawn item, the rook item, then one more pawn item.
    assert len(due) == 3 and {"i03", "i08"} <= set(due)


def sit_and_submit(tutor, tmp_path, day, mid, keys, picks, items=None, timed=True):
    rows = json.loads(Path(paper(tmp_path, keys)).read_text())
    for row, linked in zip(rows, items or []):
        row["items"] = linked
    (tmp_path / "paper.json").write_text(json.dumps(rows))
    tutor(day, "queue", "exam", mid, "--paper", str(tmp_path / "paper.json"))
    tutor(day, "sit", "exam", mid)
    if timed:
        tutor(day, "progress", "exam", mid, "--start")
    return tutor(day, "submit", "exam", mid, "--picks", picks)


def test_a_mock_is_exam_evidence_not_a_lapse_or_pacing(tutor, tmp_path):
    state = tmp_path / "exam" / "state.json"
    review(tutor, "20270102")  # i01: box 1, next review 20270105
    tutor("20270102", "item", "exam", "--gist", "g", "--skill", "s1", "--kind", "concept", "--objective", "Bishops per side",
          "--criterion", "2", "--source", "rule book p.3")
    row = {"skill": "s1", "prompt": "Q?", "options": ["one", "two", "three"], "rubric": "r"}
    for wrong, problem in [({"answer": "a", "items": ["i09"]}, "no item i09"),
                           *[({"answer": key}, "the key's letter") for key in ("ab", "", "d", None)], ({}, "the key's letter")]:
        (tmp_path / "paper.json").write_text(json.dumps([row | wrong]))
        assert problem in tutor("20270103", "queue", "exam", "x", "--paper", str(tmp_path / "paper.json"), refused=True)
    result = sit_and_submit(tutor, tmp_path, "20270103", "1", "ab", "b,b", items=[["i01"], ["i02"]])
    assert "Debrief each miss" in result
    items = {i["id"]: i for i in json.loads(state.read_text())["items"]}
    # The miss on i01 is not a lapse: the box holds, and recall is tested tomorrow, after the debrief and repair.
    assert (items["i01"]["box"], items["i01"]["lapsed"], items["i01"]["due"]) == (1, False, "20270104")
    assert (items["i02"]["box"], items["i02"]["due"]) == (0, "20270103")  # a right pick moves nothing
    # Nor is its debrief, asked with the correction on show: a miss there is practice.
    tutor("20270103", "ask", "exam", "--purpose", "new", "--items", "i01", "--prompt", "Why a?", "--rubric", "x")
    assert "i01: practice logged" in tutor("20270103", "grade", "exam", "--result", "fail", "--miss", "blank", "--evidence", "e")
    i01 = json.loads(state.read_text())["items"][0]
    assert (i01["box"], i01["lapsed"], i01["due"]) == (1, False, "20270104")
    tutor("20270103", "ask", "exam", "--purpose", "new", "--skill", "s1", "--prompt", "Q?", "--rubric", "x")
    assert "Today: 1 of 2 right without help." in tutor("20270103", "grade", "exam", "--result", "pass",
                                                        "--confidence", "sure", "--evidence", "e")


def test_a_recall_the_day_after_a_miss_is_not_a_longer_gap_survived(tutor, tmp_path):
    def i01():
        item = json.loads((tmp_path / "exam" / "state.json").read_text())["items"][0]
        return item["box"], item["due"]
    # Mocks on nearby days: each pass after a mock miss is a one-day recall, so the seven-day gap stays untested.
    review(tutor, "20270102")
    sit_and_submit(tutor, tmp_path, "20270102", "1", "a", "b", items=[["i01"]])
    review(tutor, "20270103")
    sit_and_submit(tutor, tmp_path, "20270103", "2", "a", "b", items=[["i01"]])
    assert "Ready for the final check" not in review(tutor, "20270104")
    assert i01() == (2, "20270111")

    # The same after a partial at the seven-day review, and after a guess; then the gap itself is recalled.
    for day, next_day, graded, due in [
            ("20270111", "20270112", ["--result", "partial", "--miss", "slip"], "20270119"),
            ("20270119", "20270120", ["--result", "pass", "--confidence", "guess"], "20270127")]:
        tutor(day, "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
        tutor(day, "grade", "exam", *graded, "--evidence", "e")
        assert "Ready for the final check" not in review(tutor, next_day)
        assert i01() == (2, due)
    assert "Ready for the final check" in review(tutor, "20270127")
    assert i01() == (3, "20270212")
    # A miss from there leaves the box at two, and the card's bar short of full: the idea is no longer retained.
    tutor("20270212", "ask", "exam", "--purpose", "review", "--items", "i01", "--prompt", "Pawns?", "--rubric", "8")
    card = tutor("20270212", "grade", "exam", "--result", "fail", "--miss", "blank", "--evidence", "e", "--feedback", "No.")
    assert "Pawns █████░░░░░" in card and i01() == (2, "20270213")


def test_a_second_mock_waits_for_the_one_under_way(tutor, tmp_path):
    for mid in ("1", "2"):
        tutor("20270102", "queue", "exam", mid, "--paper", paper(tmp_path, "ab"))
    tutor("20270102", "sit", "exam", "1")
    refusal = tutor("20270102", "sit", "exam", "2", refused=True)
    assert "Mock 1 is still under way" in refusal and "`sit exam 1`" in refusal
    tutor("20270102", "submit", "exam", "1", "--picks", "a,x")
    assert "Mock 2 frozen" in tutor("20270102", "sit", "exam", "2")  # its paper was still queued


def test_readiness_needs_papers_at_target_on_separate_days_and_scores_the_mock_skill(tutor, tmp_path):
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "Mocks", "--outcome", "19+ on two unseen papers")
    tutor("20270101", "exam", "exam", "--pass", "2/3", "--target", "3/3", "--papers", "2", "--mock-skill", "s2",
          "--part", "Pawns=s1")
    for day in ("20270102", "20270105", "20270112"):  # i01 to box 3: s1 is at target and ready for the final check
        review(tutor, day)
    assert "Mocks" in tutor("20270112", "map", "exam") and "Ready for the final" not in tutor("20270112", "open", "exam")

    assert "Your target (3 of 3): not yet" in flat(sit_and_submit(tutor, tmp_path, "20270112", "1", "abc", "a,b,a"))
    sit_and_submit(tutor, tmp_path, "20270112", "2", "abc", "a,b,c")
    sit_and_submit(tutor, tmp_path, "20270112", "3", "abc", "a,b,c")  # the same day: still one day at target
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())
    assert shown["result"]["readiness"]["line"] == "Timed mock days at your target (3/3): 1 of 2"
    assert [p["at_target"] for p in shown["result"]["readiness"]["papers"]] == [False, True, True]
    sit_and_submit(tutor, tmp_path, "20270113", "4", "abc", "a,b,c", timed=False)  # untimed: never qualifies
    assert "Timed mock days at your target (3/3): 1 of 2" in flat(tutor("20270113", "map", "exam"))
    sit_and_submit(tutor, tmp_path, "20270114", "5", "abc", "a,b,c")
    card = tutor("20270114", "map", "exam")
    assert {len(line) for line in card.split("```")[1].strip("\n").splitlines()} == {70}  # five papers, each with its date
    mapped = flat(card)
    assert "12 Jan 2027: 3/3 ✓, 12 Jan 2027: 3/3 ✓, 13 Jan 2027: 3/3 ✓, untimed" in mapped
    papers = json.loads((tmp_path / "panel" / "t9.json").read_text())["result"]["readiness"]["papers"]
    assert [p["date"] for p in papers] == ["12 Jan 2027"] * 3 + ["13 Jan 2027", "14 Jan 2027"]
    assert "Timed mock days at your target (3/3): 2 of 2" in mapped and "Mocks mock papers" in mapped

    # The trap, explained unaided after a paper, completes the mock skill; it has no items to hold back the final.
    assert "Status: Mocks: in progress -> fully retained" in tutor("20270114", "trap", "exam", "5", "--result", "pass",
                                                                  "--evidence", "spotted that one option was true but off the point")
    assert "Ready for the final check" in tutor("20270114", "open", "exam")


def test_a_paper_without_a_part_that_must_be_all_right_is_no_pass(tutor, tmp_path):
    tutor("20270101", "skill", "exam", "--gist", "g", "--name", "Rooks", "--outcome", "x")
    tutor("20270101", "exam", "exam", "--pass", "1/2", "--target", "2/2", "--part", "Rooks=s2", "--all-right", "Rooks")
    result = flat(sit_and_submit(tutor, tmp_path, "20270102", "1", "ab", "a,b"))  # both on s1, and both right
    assert "NOT A PASS" in result and "Your target (2 of 2): not yet" in result
    shown = json.loads((tmp_path / "panel" / "t9.json").read_text())["result"]
    assert (shown["passed"], shown["target"]["met"], shown["readiness"]["papers"][0]["at_target"]) == (False, False, False)


def test_a_mock_marked_before_records_existed_is_imported_untimed(tutor, tmp_path):
    state = tmp_path / "exam" / "state.json"
    st = json.loads(state.read_text())
    st["attempts"] += [{"id": f"a{n:03d}", "date": "20270102", "item": None, "skill": "s1", "purpose": "mock",
                        "assist": "choice", "confidence": None, "result": "pass" if n < 3 else "fail",
                        "evidence": "e", "family": None, "mock": "mock1", "prompt": "Q?", "rubric": "r"}
                       for n in range(1, 4)]
    state.write_text(json.dumps(st))
    tutor("20270103", "exam", "exam", "--pass", "2/3")
    assert "Timed mock days at your target (2/3): 0 of 1 (2 Jan 2027: 2/3 ✓, untimed)" in flat(
        tutor("20270103", "map", "exam"))
    saved = json.loads(state.read_text())["mocks"]
    assert [(m["id"], m["right"], m["total"], m["timed"]) for m in saved] == [("mock1", 2, 3, False)]
