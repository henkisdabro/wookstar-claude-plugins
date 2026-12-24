#!/usr/bin/env python3
"""State helper for the tutor skill.

Owns everything a model gets wrong over many sessions: dates, the review
schedule, status labels and the rendered map. Judging an answer stays with
the model; recording it, and what follows from it, happens here.

State lives in <root>/<topic>/state.json (written only by this script) next to
topic.md (mission, brief, sources, paths, notes; written by the model).

Settings, written by the person only, are in ~/.config/tutor/config.json, each one optional:
  root      the topics folder; ~/tutor if left out
  timezone  such as "Europe/Paris"; the computer's own if left out
  launch    a shell command that starts a session from the panel's Tutor tab, instead of plain `claude`

Each command that changes what the learner should see also writes a panel
file for the Herdr tutor panel (herdr/tutor in this plugin):
<TUTOR_PANEL_DIR, default ~/.cache/tutor>/<HC_TERMINAL_ID or "default">.json.
It holds what the learner may see - never a rubric, criterion or key. ~/.local/state/tutor/panel.json holds the
learner's answer to the panel question and a record of the installed panel, which runs its own copy of this script.

A mock test is frozen into <topic>/mocks/<id>.json before it starts (keys included); the learner's picks,
flags, place and start time are saved there after each change, so a closed panel or a new session resumes
it. A prompt (an ungraded question to the learner) is <panel dir>/requests/<id>.json: the first answer,
from the panel or the chat, wins.

TUTOR_ROOT, TUTOR_PANEL_DIR, TUTOR_CONFIG (the settings file) and TUTOR_STATE_DIR override where things are, and
every test sets all four. TUTOR_TODAY (YYYYMMDD) and TUTOR_NOW (epoch seconds) override the clock, for tests.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import unicodedata
import uuid
from pathlib import Path
from zoneinfo import ZoneInfo

for stream in (sys.stdout, sys.stderr):  # the cards are drawn with characters many locales cannot print
    stream.reconfigure(encoding="utf-8")

CONFIG_FILE = Path(os.environ.get("TUTOR_CONFIG", Path.home() / ".config/tutor/config.json"))


def read_config() -> dict:
    """The person's settings. No file means the defaults; a wrong one stops here, naming the file and the problem."""
    if not CONFIG_FILE.exists():
        return {}
    try:
        config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        if not isinstance(config, dict):
            raise ValueError('give a JSON object, such as {"root": "~/tutor"}')
        for key, value in config.items():
            if key not in ("root", "timezone", "launch"):
                raise ValueError(f"unknown setting '{key}': there are root, timezone and launch")
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{key} must be text")
        root = Path(os.path.expanduser(config.get("root", "~")))  # leaves the ~ of a user who does not exist
        if not root.is_absolute():
            raise ValueError("root must be a full path, or start with ~/")
        if root.exists() and not root.is_dir():
            raise ValueError(f"root is not a folder: {root}")
        if "timezone" in config:
            try:
                ZoneInfo(config["timezone"])
            except Exception:  # a bad name raises any of several kinds
                raise ValueError(f"no timezone '{config['timezone']}': give a name such as Europe/Paris") from None
    except (OSError, ValueError) as e:
        sys.exit(f"Tutor settings in {CONFIG_FILE}: {e}")
    return config


CONFIG = read_config()
ROOT = Path(os.environ.get("TUTOR_ROOT") or CONFIG.get("root", "~/tutor")).expanduser()
PANEL = Path(os.environ.get("TUTOR_PANEL_DIR", Path.home() / ".cache/tutor")) / \
    f"{os.environ.get('HC_TERMINAL_ID') or 'default'}.json"
PANEL_STATE = Path(os.environ.get("TUTOR_STATE_DIR", Path.home() / ".local/state/tutor")) / "panel.json"
MOD = Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config/herdr-app") / "mods/tutor"
TZ = ZoneInfo(CONFIG["timezone"]) if "timezone" in CONFIG else None  # None: the computer's own
INTERVALS = [1, 3, 7, 16, 35, 70]  # days until the next review, per box
INDEPENDENT_BOX = 2  # every item passed unaided on two later days
READY_BOX = 3        # every item survived a 7-day gap: ready for the final check
REVIEW_CAP = 6
MOCK_MINUTES = 45  # the timed part of a sitting; answers changed later are overtime practice
STATUSES = ["untested", "learning", "independent", "transferred"]
W = 68  # inner width of every card: 70 columns with the borders, to fit a phone
NAME_W = W - 37  # a map row's skill name; the icon, bar, status and due columns take the rest
LETTERS = "abcd"  # option letters, so four options at most
LABELS = {"diagnostic": "STARTING POINT", "predict": "PREDICT", "new": "QUESTION", "review": "REVIEW",
          "transfer": "REAL TASK", "final": "FINAL CHECK"}
VERDICTS = {"pass": "✓ RIGHT", "partial": "~ PARTLY", "fail": "✗ NOT YET", "void": "NOT COUNTED", "hint": "HINT"}
# Two kinds of question the learner cannot fail: a prediction is a guess at a step not yet taught, and a
# diagnostic question finds where teaching starts.
PREDICTED = {"pass": "✓ AS YOU PREDICTED", "partial": "~ PARTLY AS PREDICTED", "fail": "○ NOT AS PREDICTED",
             "void": "NOT COUNTED"}
PLACED = {"pass": "✓ ALREADY YOURS", "partial": "~ PARTLY THERE", "fail": "○ WE START HERE", "void": "NOT COUNTED"}
# What the learner sees for each status: "independent" and "transferred" are the tutor's terms.
SHOWN = {"untested": "no check yet", "learning": "in progress", "independent": "fully retained", "transferred": "applied"}
MISSES = {"blank": "nothing came", "mixup": "mixed up with a near-twin", "slip": "right idea, slipped in the working",
          "model": "the idea itself is wrong"}
# Echo of SKILL.md's core rules, printed after every state change so they
# survive context compaction. Keep the two in step.
RULES = """Core rules: The script owns state. `ask` before, `grade` after. One question per message, as its last line.
Relay every card the script prints exactly as printed, fence included.
Grade the reasoning. Verdict first; name the miss (`--miss`); the smallest hint that unblocks goes by `followup`; then its repair.
One turn, one command: `grade ... && ask ... --rubric '...'`, the rubric last, since the chat shows how a command starts.
Aim for four in five right without help.
Reviews: a new surface form, no skill label. Sourced: cite a read source, or say unverified."""


def local_now() -> dt.datetime:
    return dt.datetime.now().astimezone(TZ)


def today() -> dt.date:
    forced = os.environ.get("TUTOR_TODAY")
    return dt.datetime.strptime(forced, "%Y%m%d").date() if forced else local_now().date()


def now() -> float:
    forced = os.environ.get("TUTOR_NOW")
    return float(forced) if forced else time.time()


def read_text(p: Path) -> str:
    return p.read_text(encoding="utf-8")


def read_json(p: Path) -> dict:
    return json.loads(read_text(p))


@contextlib.contextmanager
def replacing(p: Path):
    """Write a file whole or not at all: yields a temp file of this process's own, which then takes `p`'s place and
    its permissions."""
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=f".{p.name}.", suffix=".tmp", dir=p.parent)
    os.close(fd)
    tmp = Path(name)
    try:
        yield tmp
        umask = os.umask(0)  # the only way to read it is to set it
        os.umask(umask)
        tmp.chmod(p.stat().st_mode & 0o777 if p.exists() else 0o666 & ~umask)
        os.replace(tmp, p)
    finally:
        tmp.unlink(missing_ok=True)


def write_text(p: Path, text: str) -> None:
    with replacing(p) as tmp:
        tmp.write_text(text, encoding="utf-8")


def write_json(p: Path, data: dict) -> None:
    write_text(p, json.dumps(data, indent=1, ensure_ascii=False) + "\n")


def ymd(d: dt.date) -> str:
    return d.strftime("%Y%m%d")


def parse(s: str) -> dt.date:
    return dt.datetime.strptime(s, "%Y%m%d").date()


def readable(day: str) -> str:
    """A stored date as the learner reads it: 26 Dec 2026. Python's month names are English unless a program asks for
    the computer's own, which this one does not. Lines for Claude keep the stored form, which sorts and matches."""
    d = parse(day)
    return f"{d.day} {d:%b %Y}"


@contextlib.contextmanager
def locked(folder: Path):
    """One command at a time on a topic's folder, or on the panel's records, whichever session or panel runs it. The
    lock is on the folder itself, so it leaves no file behind."""
    with contextlib.ExitStack() as held:
        with contextlib.suppress(OSError):  # no such folder yet, or a file system without locks: carry on without
            fd = os.open(folder, os.O_RDONLY)
            held.callback(os.close, fd)
            fcntl.flock(fd, fcntl.LOCK_EX)
        yield


def single(name: str) -> str:
    """A topic's name, or a mock's or a request's id: one folder or file, never a way to another."""
    if not name or name.startswith(".") or "/" in name:
        sys.exit(f"'{name}' is not a name the tutor uses: it cannot be empty, contain a slash or start with a dot.")
    return name


def path(slug: str) -> Path:
    return ROOT / single(slug) / "state.json"


def load(slug: str) -> dict:
    p = path(slug)
    if not p.exists():
        sys.exit(f"No topic '{slug}' at {p.parent}. `list` shows topics; `init` starts one.")
    try:
        state = read_json(p)
    except (OSError, ValueError) as e:
        sys.exit(f"Could not read {p}: {e}. Put that file right, or restore it from a backup.")
    return migrate(state)


def migrate(state: dict) -> dict:
    """A mock marked before mock records existed (its picks are attempts tagged with the mock's id) gets its
    record, untimed: kept on the next save."""
    known = {m["id"] for m in state.setdefault("mocks", [])}
    for a in state["attempts"]:
        if a.get("mock") and a["mock"] not in known:
            mine = [x for x in state["attempts"] if x.get("mock") == a["mock"]]
            state["mocks"].append(mock_record(a["mock"], mine[-1]["date"], [(x["skill"], x["result"] == "pass")
                                                                            for x in mine], timed=False))
            known.add(a["mock"])
    return state


def mock_record(mid: str, date: str, marks: list[tuple[str, bool]], timed: bool) -> dict:
    """A paper's score, kept by skill so the exam's parts and rule can judge it: [[right, total], ...]."""
    by_skill: dict[str, list[int]] = {}
    for sid, right in marks:
        g = by_skill.setdefault(sid, [0, 0])
        g[0] += right
        g[1] += 1
    return {"id": mid, "date": date, "right": sum(r for _, r in marks), "total": len(marks), "by_skill": by_skill,
            "timed": timed, "trap": None}


def judge(state: dict, m: dict) -> dict:
    """Whether a paper met the official pass and the learner's own target (None: no exam rule yet)."""
    exam = state.get("exam")
    if not exam:
        return {"pass": None, "target": None}
    def part_full(part: dict) -> bool:
        got = [m["by_skill"].get(sid, [0, 0]) for sid in part["skills"]]
        return sum(g[1] for g in got) > 0 and sum(g[0] for g in got) == sum(g[1] for g in got)
    full = all(part_full(part) for part in exam["parts"] if part["all_right"])
    def meets(mark: list[int]) -> bool:
        return full and m["right"] * mark[1] >= mark[0] * m["total"]
    return {"pass": meets(exam["pass"]), "target": meets(exam.get("target") or exam["pass"])}


def readiness(state: dict) -> dict | None:
    """Unseen mocks at the learner's target, counted once a day: the exam readiness line."""
    exam = state.get("exam")
    if not exam:
        return None
    papers = [{"id": m["id"], "date": readable(m["date"]), "score": f"{m['right']}/{m['total']}", "timed": m["timed"],
               "at_target": judge(state, m)["target"]} for m in state.get("mocks", [])]
    days = sorted({x["date"] for x in papers if x["at_target"] and x["timed"]})  # an untimed paper never qualifies
    return {"met": len(days), "need": exam.get("papers", 1), "papers": papers,
            "line": f"Timed mock days at your target ({'/'.join(map(str, exam.get('target') or exam['pass']))}): "
                    f"{min(len(days), exam.get('papers', 1))} of {exam.get('papers', 1)}"}


def mock_skill(state: dict) -> str | None:
    return (state.get("exam") or {}).get("mock_skill")


def mock_skill_score(state: dict) -> tuple[str, float]:
    """The mock skill is a performance, not a set of items: qualifying papers on separate days, plus an
    unaided explanation of a trap given after one of them."""
    r = readiness(state)
    if not r["papers"]:
        return "untested", 0.0
    trap = any((m.get("trap") or {}).get("result") == "pass" for m in state.get("mocks", []))
    got, need = min(r["met"], r["need"]) + trap, r["need"] + 1
    return (state["target"] if got == need else "learning"), max(got / need, 0.01)


def save(slug: str, state: dict) -> None:
    write_json(path(slug), state)


def item_by_id(state: dict, iid: str) -> dict:
    for i in state["items"]:
        if i["id"] == iid:
            return i
    sys.exit(f"No item {iid}.")


def skill_of(state: dict, attempt: dict) -> str | None:
    if attempt.get("item"):
        return item_by_id(state, attempt["item"])["skill"]
    return attempt.get("skill")


def items_of(state: dict, sid: str) -> list[dict]:
    return [i for i in state["items"] if i["skill"] == sid]


IDEA_MARK = {"retained": ("●", "retained"), "once": ("◐", "recalled once"), "new": ("○", "not yet"),
             "recheck": ("!", "recheck (missed)")}  # the chat map's marks; the panel draws the same four


def idea_state(i: dict) -> str:
    """Where one tracked idea stands: recheck (missed - a partial, a fail or a pass with help - with no credited
    recall since), retained (recalled without help on two separate later days), once (one credited review), new (none
    yet)."""
    return "recheck" if i.get("lapsed") else "retained" if i["box"] >= INDEPENDENT_BOX else "once" if i["box"] else "new"


def retained(items: list[dict]) -> int:
    return sum(idea_state(i) == "retained" for i in items)


def status(state: dict, sid: str) -> str:
    if sid == mock_skill(state):
        return mock_skill_score(state)[0]
    attempts = [a for a in state["attempts"] if a["result"] != "void" and a["purpose"] != "predict"
                and skill_of(state, a) == sid]
    if not attempts:
        return "untested"
    items = items_of(state, sid)
    if not items or any(idea_state(i) != "retained" for i in items):
        return "learning"
    transferred = any(a["purpose"] == "transfer" and unaided(a) for a in attempts)
    return "transferred" if transferred else "independent"


def unaided(a: dict, picks: bool = False) -> bool:
    """A pass that earns credit: no help, and not a guess. `picks`: a correct pick from options counts too,
    as it does for a session's pace - right without a hint, though it is recognition, not recall."""
    allowed = ("none", "choice") if picks else ("none",)
    return a["result"] == "pass" and a["assist"] in allowed and a.get("confidence") != "guess"


def progress(state: dict, sid: str, st: str) -> float:
    """Share of the way from status `st` to the topic's target: 1 only at target, above 0 once started."""
    if st == "untested":
        return 0.0
    if sid == mock_skill(state):
        return mock_skill_score(state)[1]
    items = items_of(state, sid)
    got = sum(min(i["box"], INDEPENDENT_BOX - bool(i.get("lapsed"))) for i in items)
    need = INDEPENDENT_BOX * len(items)
    if state["target"] == "transferred":  # the transfer task counts as one more item
        got, need = got + INDEPENDENT_BOX * (st == "transferred"), need + INDEPENDENT_BOX
    return max(got / need, 0.01) if need else 0.01  # 0.01: a started skill shows one cell


def bar(p: float, cells: int = 10) -> str:
    full = max(int(p * cells + 1e-9), 1 if p else 0)  # rounds down: a full bar means at target
    return "█" * full + "░" * (cells - full)


def due_in(state: dict, sid: str) -> int | None:
    """Days until the skill's earliest review: negative when overdue, None with no items."""
    items = items_of(state, sid)
    return (parse(min(next_due(state, i) for i in items)) - today()).days if items else None


def when(state: dict, sid: str) -> str:
    gap = due_in(state, sid)
    if gap is None:
        return ""
    return f"{-gap}d late" if gap < 0 else "today" if gap == 0 else "tomorrow" if gap == 1 else f"in {gap}d"


def streak(state: dict) -> int:
    """Days in a row with a session, closed or not, counted back from today (or yesterday, before today's)."""
    days = {parse(entry["date"]) for entry in state["log"] + state["attempts"]}
    if state.get("session"):
        days.add(parse(state["session"]["date"]))
    d = today() if today() in days else today() - dt.timedelta(days=1)
    n = 0
    while d in days:
        n, d = n + 1, d - dt.timedelta(days=1)
    return n


def asked_today(state: dict) -> list[dict]:
    """One attempt per question graded today, in order. Mock picks have a score of their own, and a prediction or a
    starting question cannot be failed: none of them counts."""
    out, seen, t = [], set(), ymd(today())
    for a in state["attempts"]:
        key = a.get("question") or a["id"]
        if a["date"] == t and a["result"] != "void" and a["purpose"] not in ("mock", "predict", "diagnostic") \
                and key not in seen:
            seen.add(key)
            out.append(a)
    return out


def pace(state: dict) -> str:
    """Today's count of questions right without help, and what the next question should do to hold four in five."""
    asked = asked_today(state)
    if not asked:
        return ""
    right = [unaided(a, picks=True) for a in asked]
    line = f"Today: {sum(right)} of {len(right)} right without help."
    recent = right[-5:]
    if recent[-2:] == [False, False]:
        return line + " Two misses in a row: once this one is repaired, ask something they can get - another skill, or a more direct cue."
    if recent.count(False) >= 2:
        return line + " Below four in five: make the next one easier (a more direct cue, a smaller step)."
    if len(recent) == 5 and all(recent):
        return line + " Five right in a row: make the next one harder (a further cue, a new case)."
    return line


def stuck(state: dict, iid: str) -> tuple[int, str | None, bool]:
    """Days in a row, up to the latest, on which the item was missed; the last kind of miss; and whether a
    repair (a practice attempt) has followed the last miss.

    Only an unaided pass at recall ends the run. Practice, a correct pick from options or a right guess does not, and
    is no miss either.
    """
    days, kind, repaired = set(), None, None
    for a in reversed(state["attempts"]):
        if a.get("item") != iid or a["result"] == "void":
            continue
        if a.get("practice"):
            repaired = True if repaired is None else repaired
            continue
        if unaided(a):
            break
        if a["result"] == "pass" and a["assist"] in ("none", "choice"):
            continue
        repaired = False if repaired is None else repaired
        days.add(a["date"])
        kind = kind or a.get("miss")
    return len(days), kind, bool(repaired)


def width(text: str) -> int:
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)


def fit(text: str, columns: int) -> str:
    """Clip to `columns` with an ellipsis, then pad to it."""
    if width(text) > columns:
        while width(text) >= columns:
            text = text[:-1]
        text += "…"
    return text + " " * (columns - width(text))


def frame(lines: list[str], top: str = "", bottom: str = "") -> str:
    """A fenced card, W columns inside its borders. A line of '---' draws a divider."""
    def edge(left: str, label: str, right: str) -> str:
        label = f" {label} " if label else ""
        return f"{left}─{label}{'─' * (W - 1 - width(label))}{right}"
    out = ["```", edge("╭", top, "╮")]
    for line in lines:
        out.append(f"├{'─' * W}┤" if line == "---" else f"│ {line}{' ' * (W - 1 - width(line))}│")
    return "\n".join(out + [edge("╰", bottom, "╯"), "```"])


def wrap(text: str, indent: int) -> list[str]:
    """textwrap counts characters, so a wide one gets a stand-in for its second column. A line that breaks between
    the two is one column over, which the card's margin has room for."""
    text = "".join("\0" * (width(c) - 1) + c for c in text)
    out = []
    for para in text.split("\n"):
        out += [" " * indent + line.replace("\0", "") for line in textwrap.wrap(para, W - 2 - 2 * indent)] or [""]
    return out


def one_line(text: str) -> str:
    return " ".join(text.split())


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def seen_today(state: dict, iid: str) -> bool:
    """Whether a further answer on this item today is practice, not recall: it was answered already, or a mock's
    result showed the answer to a question on it that was missed or marked unsure."""
    def shown(a: dict) -> bool:
        return a["purpose"] == "mock" and iid in (a.get("items") or []) \
            and (a["result"] == "fail" or a.get("confidence") == "guess")
    return any(a["date"] == ymd(today()) and a["result"] != "void" and (a.get("item") == iid or shown(a))
               for a in state["attempts"])


def next_due(state: dict, item: dict) -> str:
    """The day an item's next answer can count: one seen today waits for tomorrow."""
    if item["due"] <= ymd(today()) and seen_today(state, item["id"]):
        return ymd(today() + dt.timedelta(days=1))
    return item["due"]


def due_items(state: dict) -> list[dict]:
    t = ymd(today())
    due = [i for i in state["items"] if next_due(state, i) <= t]
    return sorted(due, key=lambda i: (i["kind"] != "misconception", i["due"]))


def review_set(state: dict, cap: int) -> list[dict]:
    """Today's reviews: the riskiest due item of each skill in turn, round after round, until `cap`.
    Risk: lapsed or missed lately first; then items never yet recalled (box 0), newest first, which takes in
    an item just added for a miss; then the rest, oldest due first. Misconceptions lead within each tier."""
    def risk(i: dict) -> tuple:
        tier = 0 if i.get("lapsed") or stuck(state, i["id"])[0] else 1 if i["box"] == 0 else 2
        return tier, i["kind"] != "misconception", -int(i["created"]) if tier == 1 else int(i["due"])
    by_skill: dict[str, list[dict]] = {}
    for i in sorted(due_items(state), key=risk):
        by_skill.setdefault(i["skill"], []).append(i)
    rounds = sorted(by_skill.values(), key=lambda q: risk(q[0]))
    out = []
    while len(out) < cap and any(rounds):
        for q in rounds:
            if q and len(out) < cap:
                out.append(q.pop(0))
    return out


def count_at_target(state: dict) -> int:
    need = STATUSES.index(state["target"])
    return sum(STATUSES.index(status(state, sk["id"])) >= need for sk in state["skills"])


def countdown(state: dict) -> dict | None:
    """The deadline's label and the days left to it: None without one, or once it has passed."""
    d = state.get("deadline")
    left = (parse(d["date"]) - today()).days if d else -1
    return {"label": d["label"], "days": left} if left >= 0 else None


def render_map(state: dict) -> str:
    t = today()
    skills = state["skills"]
    held, tracked = retained(state["items"]), len(state["items"])
    right = f"day {(t - parse(state['created'])).days + 1}"
    if run := streak(state):
        right += f" · streak {plural(run, 'day')}"
    lines = [f"{fit(state['topic'].upper(), W - 3 - width(right))} {right}",
             f"{bar(held / tracked if tracked else 0, W - 34)}  {held} of {tracked} tracked ideas retained",
             fit(f"{count_at_target(state)} of {plural(len(skills), 'skill')} {SHOWN[state['target']]}", W - 1),
             "Ideas: " + "  ".join(f"{m} {w}" for m, w in IDEA_MARK.values())]
    if ready := readiness(state):
        lines += wrap(ready["line"] + (" (" + ", ".join(f"{x['date']}: {x['score']}{' ✓' if x['at_target'] else ''}"
                                                        f"{'' if x['timed'] else ', untimed'}" for x in ready["papers"])
                                       + ")" if ready["papers"] else ""), 0)
    lines.append("---")
    for sk in skills:
        mine = items_of(state, sk["id"])
        shown = "".join(IDEA_MARK[idea_state(i)][0] for i in mine) if mine \
            else "mock papers" if sk["id"] == mock_skill(state) else "no ideas yet"
        count = f"{retained(mine)}/{len(mine)}" if mine else ""
        lines.append(f"{fit(sk['name'], NAME_W)} {fit(shown, 14)} {count:>5}  {when(state, sk['id'])}")
    if any(i.get("lapsed") for i in state["items"]):
        lines.append("! an idea to recheck after a miss: it comes first")
    due = len(due_items(state))
    foot = [f"{plural(due, 'review')} due" if due else "no reviews due"]
    if ahead := countdown(state):
        foot.append(f"{plural(ahead['days'], 'day')} to {ahead['label']}" if ahead["days"] else f"{ahead['label']} today")
    if state.get("finished"):
        foot.append("finished, maintenance reviews only")
    return frame(lines + ["---"] + wrap("TODAY  " + " · ".join(foot), 0))


def skill_name(state: dict, sid: str | None) -> str:
    return next((sk["name"] for sk in state["skills"] if sk["id"] == sid), "")


def question_card(state: dict, q: dict) -> str:
    head = LABELS[q["purpose"]] + (f" {q['pos']}" if q.get("pos") else "")
    tag = f" · {q['tag']}" if q.get("tag") and q["tag"].upper() != LABELS[q["purpose"]] else ""
    if q["purpose"] != "review" and q.get("skill"):  # a review carries no skill label
        head += f" · {fit(skill_name(state, q['skill']), max(W - 7 - width(head + tag), 1)).rstrip()}"
    head += tag
    options = q.get("options") or []
    lines = [""] + wrap(q["prompt"], 2)
    if options:
        lines.append("")
        for letter, option in zip(LETTERS, options):
            first, *rest = wrap(option, 8)
            lines += [f"    {letter}   {first.strip()}"] + rest
    if q["purpose"] == "predict":
        return frame(lines + [""], head, "a guess is fine: say what you expect, and why")
    how = "answer " + " / ".join(LETTERS[: len(options)]) if options else "answer and say why"
    return frame(lines + [""], head, f"{how}, then sure / think / guess")


def at_target(state: dict) -> bool:
    return bool(state["skills"]) and count_at_target(state) == len(state["skills"])


def ready_for_final(state: dict) -> bool:
    return (not state.get("finished") and at_target(state)  # the mock skill is judged by its own criterion
            and all(i["box"] >= READY_BOX for i in state["items"] if i["skill"] != mock_skill(state)))


def todays_plan(slug: str) -> str:
    """Today's row of a programme table in topic.md (| YYYYMMDD | ... |): the session's new work."""
    topic_md = ROOT / slug / "topic.md"
    day = ymd(today())
    for line in read_text(topic_md).splitlines() if topic_md.exists() else []:
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.lstrip().startswith("|") and cells[0] == day:
            return " · ".join(c for c in cells[1:] if c)
    return ""


WHY = re.compile(r"- (?:\*\*)?Why(?:\*\*:|:\*\*|:)\s*(\S.*)")  # the Mission's line the learner sees as their goal


def mission_line(slug: str) -> str:
    topic_md = ROOT / slug / "topic.md"
    if topic_md.exists():
        lines = read_text(topic_md).splitlines()
        for n, line in enumerate(lines):
            if (m := WHY.match(line)):
                why = [m[1].strip()]
                for more in lines[n + 1:]:  # a Why wrapped onto indented lines
                    if not more.startswith("  ") or more.lstrip().startswith("- "):
                        break
                    why.append(more.strip())
                return " ".join(why)
    return ""


def snapshot(state: dict) -> dict:
    return {s["id"]: status(state, s["id"]) for s in state["skills"]}


def status_changes(state: dict, before: dict) -> list[dict]:
    """Each skill whose status moved: {skill, from, to}, in status keys (the panel tests `to`)."""
    names = {s["id"]: s["name"] for s in state["skills"]}
    return [{"skill": names[sid], "from": before.get(sid, "untested"), "to": st}
            for sid, st in snapshot(state).items() if before.get(sid, "untested") != st]


def change_text(c: dict) -> str:
    return f"{c['skill']}: {SHOWN[c['from']]} -> {SHOWN[c['to']]}"


def publish(slug: str, state: dict, phase: str, asked: dict | None = None, **extra) -> None:
    """Write what the panel shows (`asked`: the question just graded). Never a rubric, criterion or key."""
    skills = []
    for sk in state["skills"]:
        mine = items_of(state, sk["id"])
        skills.append({"name": sk["name"], "tracked": len(mine), "retained": retained(mine),
                       "idea_states": [idea_state(i) for i in mine], "due_in": due_in(state, sk["id"]),
                       "by_mocks": sk["id"] == mock_skill(state)})
    q = asked or state.get("pending")
    question = None
    if q:
        question = {"label": LABELS[q["purpose"]], "purpose": q["purpose"], "pos": q.get("pos"),
                    "tag": q.get("tag"), "prompt": q["prompt"], "options": q.get("options") or [],
                    "skill": skill_name(state, q.get("skill")) if q["purpose"] != "review" else "",
                    "id": q.get("id")}
        if phase == "question":  # the narrowing turns since it was asked, answered in the same box
            question["followups"] = q.get("followups") or []
            if q.get("keep_lesson"):  # a step's check: the step stays on show above it
                extra["lesson"] = state.get("lesson")
    data = {"slug": slug, "topic": state["topic"], "mission": mission_line(slug),
            "phase": phase, "updated": local_now().isoformat(timespec="microseconds"),
            "streak": streak(state), "at_target": count_at_target(state), "target_word": SHOWN[state["target"]], "skills": skills,
            "tracked": len(state["items"]), "retained": retained(state["items"]),
            "due": len(due_items(state)), "deadline": countdown(state),
            "today": [a["result"] for a in asked_today(state)], "question": question, "readiness": readiness(state),
            "topics": topics_overview() if phase in ("open", "closed", "map") else None} | extra
    if "result" not in data and (r := todays_result(slug, state)):
        data["result"] = r  # today's mock result stays one click away through the debrief
    try:
        write_json(PANEL, data)
    except OSError:
        pass  # the panel is a view; a failed write never blocks the session


def resume(slug: str, st: dict, sitting: dict | None, idle: str) -> None:
    """Show what waits for the learner: the pending question, else the mock under way, else `idle`. The question is
    the newer of the two, since `sit` refuses while one is pending."""
    if sitting and not st["pending"]:
        publish(slug, st, "mock", mock=sitting_view(sitting))
    else:
        publish(slug, st, "question" if st["pending"] else idle)


def shown_panel() -> dict:
    """What the panel shows now, or {}."""
    try:
        shown = read_json(PANEL)
    except (OSError, ValueError):
        return {}
    return shown if isinstance(shown, dict) else {}


def todays_result(slug: str, state: dict) -> dict | None:
    """The result of the last mock submitted today, for the panel to reopen during the debrief."""
    for m in reversed(state.get("mocks") or []):
        if m.get("date") != ymd(today()):
            return None
        p = mock_path(slug, m["id"])
        if p.exists() and (s := read_json(p)).get("result"):
            return mock_result(state, s)
    return None


def last_verdict(slug: str, through_lesson: bool = False) -> dict | None:
    """The verdict the panel is showing, to keep above what comes next. `through_lesson`: a lesson has come
    between that verdict and this question. A prediction's verdict is left out: the step after it resolves it."""
    shown = shown_panel()
    if shown.get("slug") != slug:
        return None
    if shown.get("phase") == "lesson" and through_lesson or shown.get("phase") == "prompt":
        return shown.get("last")  # a prompt in between keeps the verdict it was showing
    asked = shown.get("question") or {}
    if shown.get("phase") != "feedback" or not shown.get("feedback") or asked.get("purpose") == "predict":
        return None
    return {"feedback": shown["feedback"], "prompt": asked.get("prompt"), "purpose": asked.get("purpose")}


def next_review(state: dict, asked: dict, result: str) -> str | None:
    """When the items this question tested come back (not the skill's earliest due item)."""
    ids = set(asked.get("items") or [])
    return None if result == "void" else min((next_due(state, i) for i in state["items"] if i["id"] in ids), default=None)


def topics() -> list[tuple[str, dict]]:
    """Every topic: its slug and its state. Whatever else the person keeps in the folder is none of the tutor's. A
    topic whose file cannot be read is named and left out, so that the others carry on."""
    found = []
    for p in sorted(ROOT.glob("*/state.json")):
        try:
            st = read_json(p)
        except (OSError, ValueError) as e:
            if (p.parent / "topic.md").exists():
                print(f"Left out, because it could not be read: {p}: {e}", file=sys.stderr)
            continue
        if isinstance(st, dict) and "skills" in st:
            found.append((p.parent.name, st))
    return found


def topics_overview() -> list[dict]:
    """Every topic's headline numbers, for the panel's Topics view."""
    out = []
    for slug, st in topics():
        last = st.get("last_session")
        out.append({"slug": slug, "topic": st["topic"], "due": len(due_items(st)), "target_word": SHOWN[st["target"]],
                    "retained": retained(st["items"]), "tracked": len(st["items"]),
                    "at_target": count_at_target(st), "skills": len(st["skills"]),
                    "days_since": (today() - parse(last)).days if last else None,
                    "finished": bool(st.get("finished")), "deadline": countdown(st)})
    return out


def herdr(command: str, **args) -> dict:
    """Run one herdr-app command; an error it reports (no such pane, no such mod) is raised with its own words."""
    done = herdr_app("do", command, json.dumps(args))
    out = json.loads(done.stdout or "{}")
    if done.returncode or "error" in out:
        raise ValueError(out.get("error") or done.stderr.strip() or f"{command} failed")
    return out


def herdr_app(*args: str, timeout: int = 10) -> subprocess.CompletedProcess:
    return subprocess.run(["herdr-app", *args], capture_output=True, encoding="utf-8", timeout=timeout)


PANEL_QUESTION = f"""This is Herdr, and the learner has not been asked about the tutor's panel. Ask now, before anything else, with
AskUserQuestion:
  Question: "Show lessons and questions in a panel beside Claude? You read and answer there. It is a Herdr mod, copied
  to {MOD}. It runs Python for the tutor's script, `hc` to send your answers to Claude, `herdr-app` to open panes, and
  your shell, which starts `claude` (or your own `launch` command) from its Tutor tab."
  Options: "Yes, add the panel" and "No, stay in the chat"
Record the answer with `tutorctl panel-setup yes` or `tutorctl panel-setup no`, run your last tutorctl command again, then
carry on. It is asked only once."""
GENERATED = ("gpui-kit.d.ts", "jsconfig.json")  # Herdr writes these two into every mod folder
PANE = PANEL.with_suffix(".pane")  # names the pane this terminal's panel is open in


def panel_state() -> dict:
    return read_json(PANEL_STATE) if PANEL_STATE.exists() else {}


def herdr_here() -> bool:
    return bool(os.environ.get("HC_TERMINAL_ID") and shutil.which("herdr-app"))


def from_tab() -> bool:
    """Started from the Tutor tab, which is this session's panel."""
    return bool(os.environ.get("HC_TERMINAL_ID") and os.environ.get("TUTOR_NO_PANEL"))


def panel_unasked() -> bool:
    return herdr_here() and not from_tab() and "answer" not in panel_state()


def panel_on() -> bool:
    """Whether this session's learner reads a panel, rather than the chat."""
    return from_tab() or panel_state().get("answer") == "yes" and PANE.exists()


def tell(message: str) -> str:
    """The script's output is Claude's to read: this marks what the learner has to hear."""
    return f'Tell the learner: "{message}"'


def installed_panel(state: dict) -> dict:
    """The record of the panel this script installed, while it is there. A folder with no record is somebody else's."""
    had = state.get("installed", {})
    return had if had.get("folder") == str(MOD) and MOD.exists() else {}


def digest(p: Path) -> str | None:
    return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None


def on_disk(folder: Path, name: str) -> str | None:
    """The hash of a file in an installed panel. A link on the way to it matches no hash: it is somebody's edit."""
    p = folder / name
    return "a link" if any(x.is_symlink() for x in [p, *p.parents][:len(Path(name).parts)]) else digest(p)


def close_panels() -> None:
    """Close every panel this script opened beside a session."""
    for opened in PANEL.parent.glob("*.pane"):
        with contextlib.suppress(OSError, ValueError, subprocess.SubprocessError):  # closed already, or no Herdr
            herdr("pane.close", pane=read_text(opened).strip())
        opened.unlink(missing_ok=True)


def remove_panel() -> list[Path]:
    """Take out the panel this script installed, wherever that was, and the script's own state and cache. Returns what
    is left there: files that were edited, and whatever the script did not make."""
    record, state, cache = panel_state().get("installed", {}), PANEL_STATE.parent, PANEL.parent
    made = [PANEL_STATE, *(state / "locks").glob("*.lock"), *cache.glob("*.json"),  # 1.0.0 kept lock files
            *(cache / "requests").glob("*.json"), *(cache / "requests").glob("*.answered")]
    folders = [state / "locks", state, cache / "requests", cache]  # each goes once it is empty
    tops = [state, cache]
    if record and not (folder := Path(record["folder"])).is_symlink():
        made += [folder / name for name, was in record["files"].items() if on_disk(folder, name) == was]
        made += [folder / name for name in GENERATED]
        folders += sorted({(folder / name).parent for name in record["files"]}, reverse=True)
        tops.append(folder)
    for p in made:
        p.unlink(missing_ok=True)
    for p in folders:
        with contextlib.suppress(OSError):  # not empty, or not there
            p.rmdir()
    return [p for top in tops for p in sorted(top.rglob("*")) if p.is_symlink() or not (p.is_dir() and any(p.iterdir()))]


def version_number(version: str) -> tuple[int, ...]:
    return tuple(map(int, re.findall(r"\d+", version)))


def copy_mod(files: dict[str, Path], folder: Path) -> None:
    for name in sorted(files, key=lambda n: n == "main.js"):  # last, so Herdr reloads a complete panel
        with replacing(folder / name) as tmp:
            shutil.copyfile(files[name], tmp)


def mod_problem(files: dict[str, Path]) -> str:
    """What Herdr's own check says is wrong with the panel, or "". It checks a copy, so that a panel that fails
    never reaches Herdr, and neither do the files the check writes."""
    with tempfile.TemporaryDirectory() as tmp:
        copy_mod(files, Path(tmp) / "tutor")
        try:
            done = herdr_app("check", str(Path(tmp) / "tutor"), timeout=60)
        except (OSError, subprocess.SubprocessError) as e:
            return str(e)
    return " ".join((done.stderr or done.stdout).split()) or "no reason given" if done.returncode else ""


def sync_panel() -> tuple[bool, str]:
    """Install the panel, or bring the installed one up to this plugin's version. A folder this script did not
    install is left alone, and so is one edited since. Returns whether there is a panel, and what to report."""
    if MOD.is_symlink():  # a panel run from a checkout: used as it is, and never written to
        return MOD.exists(), "" if MOD.exists() else f"No Herdr panel: {MOD} links to a folder that is not there."
    plugin = Path(__file__).resolve().parents[3]
    version = read_json(plugin / ".claude-plugin/plugin.json")["version"]
    state = panel_state()
    record = installed_panel(state)
    had, there = record.get("files", {}), bool(record)
    if there and version_number(record["version"]) >= version_number(version):  # a session may still run an older plugin
        return True, ""
    if state.get("skipped") == version:  # the learner was told when it happened
        return there, "" if there else "No Herdr panel: it could not be installed. The learner can say `panel on` to try again."
    source = plugin / "herdr/tutor"
    files = {str(p.relative_to(source)): p for p in source.rglob("*") if p.is_file() and not p.name.startswith(".")
             and p.name not in GENERATED}
    files["tutor.py"] = Path(__file__).resolve()
    hashes = {name: digest(p) for name, p in files.items()}
    problem = ""
    # Unedited: as it was installed, or already as this version has it, which is what an update cut short leaves.
    if MOD.exists() and not there:
        problem = (f"There is a mod in {MOD} that the tutor did not install, so it was left alone and the tutor's panel "
                   "is off. To use the panel, move that folder away and say 'panel on'.")
    elif there and any(on_disk(MOD, name) not in (had.get(name), hashes.get(name)) for name in had.keys() | hashes.keys()):
        problem = (f"Tutor {version} has a newer panel, but yours was edited, so it was left alone. To take the new "
                   f"one, delete {MOD} and say 'panel on'.")
    elif wrong := mod_problem(files):
        problem = (f"The tutor panel {version} was not installed, because it did not pass Herdr's check: {wrong}. To "
                   "try again, say 'panel on'.")
    if problem:
        write_json(PANEL_STATE, state | {"skipped": version})
        return there, tell(problem)
    installed = state | {"installed": {"folder": str(MOD), "version": version, "files": hashes}}
    try:
        if there:
            copy_mod(files, MOD)
            for name in had.keys() - files.keys():  # files this version no longer has
                (MOD / name).unlink(missing_ok=True)
            write_json(PANEL_STATE, installed)
        else:
            MOD.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix=".tutor-", dir=MOD.parent) as tmp:
                copy_mod(files, Path(tmp) / "tutor")
                write_json(PANEL_STATE, installed)  # first: a folder with no record would read as somebody else's
                os.rename(Path(tmp) / "tutor", MOD)
    except OSError as e:
        return there, tell(f"The tutor panel could not be installed: {e}.")
    settings = MOD.parents[1] / "settings.json"
    with contextlib.suppress(OSError):  # not the person's to touch: the font loads when Herdr next starts
        if settings.exists():
            settings.touch()  # Herdr re-reads its look, which is when it loads the panel's font
    return True, tell(f"The tutor panel was updated to {version}.") if there else f"The tutor panel is installed in {MOD}."


@locked(PANEL_STATE.parent)
def open_panel() -> tuple[bool, str]:
    """Show the Herdr tutor panel beside this Claude terminal, once: a panel already open is left as it is.
    Returns whether the learner has a panel, and what happened, for the transcript."""
    answer = panel_state().get("answer")
    if from_tab():
        news = sync_panel()[1] if answer == "yes" else ""
        return True, f"{news} Using the existing Tutor panel.".strip()
    if not os.environ.get("HC_TERMINAL_ID"):
        return False, "No Herdr panel: not running in a Herdr terminal."
    if not herdr_here():
        return False, "No Herdr panel: herdr-app is not installed."
    if not answer:
        return False, PANEL_QUESTION
    if answer == "no":
        return False, "No Herdr panel: the learner chose the chat. `tutorctl panel-setup yes` turns it on."
    ready, news = sync_panel()
    if not ready:
        return False, news
    up, note = split_panel(os.environ["HC_TERMINAL_ID"])
    return up, f"{news} {note}".strip()


def split_panel(term: str) -> tuple[bool, str]:
    try:
        if PANE.exists():
            try:
                herdr("pane.rename", pane=read_text(PANE).strip(), name="Tutor")  # fails once the pane is closed
                return True, "The tutor panel is open beside this session."
            except ValueError:
                PANE.unlink(missing_ok=True)
        ls = json.loads(herdr_app("ls").stdout)
        pane = next((x["pane"] for sp in ls["spaces"] for tab in sp["tabs"] for x in tab["terminals"]
                     if x["terminal"] == term), None)
        if not pane:
            return False, "No Herdr panel: this terminal is not on screen in Herdr."
        for pause in (0.3, 0.6, 1.2, 2.4, 0):  # Herdr takes a moment to notice a panel just installed
            try:
                made = herdr("pane.split", direction="right", pane=pane, mod="tutor",
                             props={"terminal": term, "file": str(PANEL)})
                break
            except ValueError as e:
                if not pause or "no mod" not in str(e):
                    raise
                time.sleep(pause)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as e:
        return False, f"Could not open the tutor panel: {e}."
    try:
        write_text(PANE, made["pane"])
        herdr("pane.rename", pane=made["pane"], name="Tutor")
        herdr("pane.focus", terminal=term)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass  # the panel is open all the same
    return True, "Opened the tutor panel beside this session."


# --- commands ---------------------------------------------------------------

def cmd_list(_args) -> None:
    if panel_unasked():
        print(PANEL_QUESTION + "\n")
    rows = []
    for slug, st in topics():
        last = st.get("last_session")
        gap = (today() - parse(last)).days if last else None
        at = count_at_target(st)
        miscon = sum(i["kind"] == "misconception" and i["box"] < INDEPENDENT_BOX for i in st["items"])
        rows.append((len(due_items(st)), -1 if gap is None else gap, slug, st["topic"], at, len(st["skills"]), miscon,
                     "finished" if st.get("finished") else ""))
    if not rows:
        print(f"No topics yet in {ROOT}.")
        return
    print("| Topic | Skills at target | Due | Open misconceptions | Last session |")
    print("|---|---|---|---|---|")
    for due, gap, slug, topic, at, total, miscon, fin in sorted(rows, reverse=True):
        print(f"| {topic} (`{slug}`) {fin} | {at}/{total} | {due} | {miscon} | {'never' if gap < 0 else f'{gap}d ago'} |")
    top = max(rows)
    if top[0]:
        print(f"\nMost overdue: `{top[2]}` ({top[0]} due).")


def cmd_init(args) -> None:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.slug):
        sys.exit("A slug is lower-case letters, digits and hyphens, such as `sql-joins`.")
    p = path(args.slug)
    if p.exists():
        sys.exit(f"Topic '{args.slug}' exists. Use `open`.")
    p.parent.mkdir(parents=True, exist_ok=True)
    t = ymd(today())
    save(args.slug, {"schema": 1, "topic": args.topic, "target": args.target, "created": t,
                     "last_session": None, "finished": None, "skills": [], "items": [],
                     "attempts": [], "pending": None, "log": [], "session": None})
    topic_md = p.parent / "topic.md"
    if not topic_md.exists():
        write_text(topic_md, f"---\ntopic: {args.topic}\nstarted: {t}\n---\n\n# {args.topic}\n\n"
                             "## Mission\n\n- Why:\n- Success looks like:\n- Constraints:\n- Out of scope:\n\n"
                             "## Brief\n\n## Sources\n\n## Paths\n\n## Notes\n")
    reference = p.parent / "reference.md"
    if not reference.exists():
        write_text(reference, f"# {args.topic} - reference\n")
    print(f"Created {p.parent}. Fill in topic.md with `note` (Mission, Brief, Sources), then add skills.")
    # Claude Code ends Claude's turn when a request is declined, so the learner has to say something.
    print(tell("I read a few pages first. If Claude Code asks about a search or a page and you say no, type 'go on': "
               "I carry on without it."))
    print(f"The learner sees every search, and every agent's description, as you type it, before they are asked anything. Use "
          f"only the topic's own words and the name of a source: `{one_line(args.topic)} <source>`. For more, follow the "
          "links on the pages you read.")


def cmd_skill(args) -> None:
    st = load(args.slug)
    sid = f"s{len(st['skills']) + 1}"
    st["skills"].append({"id": sid, "name": args.name, "outcome": args.outcome})
    save(args.slug, st)
    print(f"{one_line(args.gist)}\n{sid}: {args.name}")


def cmd_item(args) -> None:
    st = load(args.slug)
    if args.skill not in {s["id"] for s in st["skills"]}:
        sys.exit(f"No skill {args.skill}.")
    iid = f"i{len(st['items']) + 1:02d}"
    t = today()
    st["items"].append({"id": iid, "skill": args.skill, "kind": args.kind, "objective": args.objective,
                        "criterion": args.criterion, "source": args.source, "created": ymd(t),
                        "box": 0, "due": ymd(t + dt.timedelta(days=INTERVALS[0])), "lapsed": False})
    save(args.slug, st)
    print(f"{one_line(args.gist)}\n{iid} added; first review {st['items'][-1]['due']}.")


def set_aside(p: dict) -> str:
    """What a question is called if it is not kept for another day: its step is taught again instead."""
    return "prediction" if p["purpose"] == "predict" else "step's check" if p.get("keep_lesson") else ""


def cmd_open(args) -> None:
    st = load(args.slug)
    t = today()
    last = st.get("last_session")
    gap = f"last session {plural((t - parse(last)).days, 'day')} ago" if last else "first session"
    if (st.get("session") or {}).get("date") != ymd(t):  # opened again today: the session goes on
        st["session"] = {"date": ymd(t), "start": snapshot(st)}
    st["last_session"] = ymd(t)
    save(args.slug, st)
    sitting = active_sitting(args.slug)
    resume(args.slug, st, sitting, "open")
    panel_note = open_panel()[1]

    due = sorted(review_set(st, args.cap), key=lambda i: stuck(st, i["id"])[0])  # the cleanest record first
    print(f"**{st['topic']}** - {gap}")
    print(f"Folder: {ROOT / args.slug}")
    if m := mission_line(args.slug):
        print(f"Mission: {m}")
    if plan := todays_plan(args.slug):
        print(f"Today's plan (topic.md programme): {plan}")
    print()
    print(render_map(st))
    if due:
        print(f"\nDue now ({plural(len(due), 'review')}: ask in this order, mixed, unlabelled):")
        for i in due:
            days, kind, repaired = stuck(st, i["id"])
            why = f" ({MISSES[kind]})" if kind else ""
            flag = "" if not days \
                else f" | missed on {plural(days, 'day')}{why}, repaired since: ask it plainly; a miss needs a different repair" \
                if repaired else f" | STUCK: missed on {days} days{why} - repair it first, then ask" if days >= 2 \
                else f" | last miss{why or ': unnamed'}"
            print(f"- {i['id']} [{i['kind']}] {i['objective']} | criterion: {i['criterion']} | due {i['due']}, "
                  f"box {i['box']}{flag}")
    p = st["pending"]
    if p and set_aside(p) and p["asked"] != ymd(t):
        print(f"\nOn {p['asked']} a {set_aside(p)} left open: \"{p['prompt']}\" Grade it `void`, and teach its step "
              "again before the reviews.")
    elif p:
        print(f"\nPending question (asked {p['asked']}) - show its card again first, before the reviews:")
        print(question_card(st, p))
        if ups := p.get("followups"):
            print("Since asked: " + " / ".join(" ".join(filter(None, [*u["paragraphs"], u["question"]])) for u in ups))
            print("The learner answers the last question asked; help already given still counts in `--assist`.")
        print(f"Once the learner has answered, `rubric {args.slug}` prints what a right answer holds.")
    if sitting:
        print(f"\nMock {sitting['id']} is under way ({sitting_status(sitting)}): "
              + (f"once the pending question is graded, `sit {args.slug} {sitting['id']}` shows it where the learner left off."
                 if st["pending"] else "the panel shows it where the learner left off." if panel_on()
                 else f"`sit {args.slug} {sitting['id']}` takes it up where the learner left off.")
              + " Let them finish it before the reviews (references/mock.md).")
    elif st.get("queue"):
        print(f"\n{plural(len(st['queue']), 'mock question')} queued, not yet sat: `sit` freezes the paper "
              "(references/mock.md).")
    if ready_for_final(st):
        print("\nReady for the final check: read references/finish.md.")
    if st["skills"] and not st["attempts"] and not p:
        print("\nNext: the starting questions (references/new-topic.md, Diagnostic), each saved with `ask --purpose "
              "diagnostic`, before any lesson. A learner who declines the web still gets them.")
    print("\n" + panel_note)
    print("\n" + RULES)


def cmd_rubric(args) -> None:
    p = load(args.slug)["pending"]
    if not p:
        sys.exit("Nothing pending: there is no question to grade.")
    if set_aside(p) and p["asked"] != ymd(today()):
        sys.exit(f"A {set_aside(p)} from an earlier day is not marked: grade it `void`, and teach its step again.")
    # Claude Code puts the first lines of a command's output on the learner's screen, and folds the rest away. They may
    # get a second try at this question, so a dozen lines that say nothing come first.
    print("\n".join(["The rubric is further down.", *["."] * 11, p["rubric"]]))


def rewrite_section(slug: str, title: str, change) -> None:
    """Put `change` of what stands under a heading of topic.md in its place, and leave the rest of the file alone.
    Claude writes the file only this way: the learner sees a file edit in full, and what the file holds answers the
    questions to come. Of a command they see the start, which is the gist."""
    topic_md, heading = ROOT / slug / "topic.md", f"## {title}"
    lines = read_text(topic_md).splitlines() if topic_md.exists() else []
    if heading not in lines:
        lines += ["", heading]
    start = lines.index(heading) + 1
    end = next((n for n in range(start, len(lines)) if lines[n].startswith("## ")), len(lines))
    lines[start:end] = ["", change("\n".join(lines[start:end]).strip()).strip(), ""]
    write_text(topic_md, "\n".join(lines).rstrip() + "\n")


def cmd_note(args) -> None:
    load(args.slug)
    texts = [re.sub(r"(?m)^##? ", "### ", text).strip() for text in args.text]  # no sections of their own
    if args.section == "Mission" and args.replace and not any(WHY.match(x) for text in texts for x in text.splitlines()):
        sys.exit("Keep a `- Why: ...` line in the Mission: the learner sees it as their goal.")

    def change(body: str) -> str:
        entries = [] if args.replace else body.splitlines()
        for text in texts:
            bare = text[2:] if text.startswith("- ") else text
            label = f"- {bare.partition(':')[0].replace('*', '').strip()}:"
            if label in entries:  # one `init` left to fill in
                entries[entries.index(label)] = f"- {bare}"
                continue
            if entries and not (text.startswith("- ") and entries[-1].startswith(("- ", "  "))):
                entries.append("")
            entries.append(text)
        return "\n".join(entries)
    rewrite_section(args.slug, args.section, change)
    print(one_line(args.gist))


def cmd_path(args) -> None:
    name = skill_name(load(args.slug), args.skill)
    if not name:
        sys.exit(f"No skill {args.skill}.")
    gist, *steps = [one_line(text) for text in [args.gist, *args.step]]  # one line each: no headings of their own
    block = "\n".join([f"### {name} ({args.skill})", "", gist, "", *[f"{n}. {s}" for n, s in enumerate(steps, 1)]])

    def change(paths: str) -> str:
        paths, replaced = re.subn(rf"(?ms)^### [^\n]*\({args.skill}\)$.*?(?=^### |\Z)", lambda _: block + "\n\n", paths)
        return paths if replaced else f"{paths}\n\n{block}"
    rewrite_section(args.slug, "Paths", change)
    print(f"{gist}\n\nSaved. Show the learner the line above; the steps are in topic.md.")


def cmd_panel(args) -> None:
    st = load(args.slug)
    shown = shown_panel()
    sitting = active_sitting(args.slug)
    if shown.get("phase") == "question":  # a question graded since, from another terminal, is out of date
        stale = (shown.get("question") or {}).get("id") != (st["pending"] or {}).get("id")
    else:
        stale = st["pending"] or sitting
    if shown.get("slug") != args.slug or stale:
        resume(args.slug, st, sitting, "open" if st.get("session") else "map")
    # otherwise the panel keeps what it shows, a verdict included
    print(open_panel()[1])


def cmd_panel_setup(args) -> None:
    if args.answer == "remove":
        with locked(PANEL_STATE.parent):
            close_panels()
            left = remove_panel()
        print(tell("The tutor's panel, its own records and its cache are removed. Your topics and settings are untouched."
                   + (" Left in place, because the tutor did not make these or you edited them: "
                      + ", ".join(map(str, left)) + "." if left else "")
                   + (" Close the Tutor tab as well." if from_tab() else "")))
        return
    if args.answer == "yes" and not herdr_here():
        sys.exit("No Herdr here: the panel needs a Herdr terminal, with herdr-app on the PATH.")
    PANEL_STATE.parent.mkdir(parents=True, exist_ok=True)
    with locked(PANEL_STATE.parent):
        state = panel_state() | {"answer": args.answer}
        state.pop("skipped", None)  # asked again: try again
        write_json(PANEL_STATE, state)
        if args.answer == "no":
            close_panels()
    if args.answer == "no":
        print("Recorded: lessons and questions stay in the chat. `panel-setup remove` takes the panel's files out too.")
        if from_tab():
            print(tell("This session was started from the Tutor tab, so its panel stays. Sessions you start elsewhere "
                       "use the chat from now on."))
        return
    up, note = open_panel()
    print(note if up else f"{note} Carry on in the chat.")


def cmd_start(args) -> None:
    """How the Tutor tab starts a session: the user's own shell, for its PATH, aliases and functions, runs `launch`
    or claude in the topics folder. The slug is an argument to it, never part of the shell's text."""
    if args.slug:
        load(args.slug)  # a slug that is no topic stops here
    ROOT.mkdir(parents=True, exist_ok=True)
    shell = os.environ.get("SHELL", "")
    run, given = CONFIG.get("launch"), [args.slug] if args.slug else []
    if not run:
        run = "claude"  # allowed what a normal turn does, so that it runs without a permission prompt
        given = ["--allowedTools", "Bash(tutorctl *)", "Read(./**)", "Edit(./**)",
                 "Read(~/.claude/plugins/cache/wookstar-claude-plugins/tutor/**)", "--",
                 " ".join(["/tutor:tutor", *given])]
    # A terminal's name can come back after a restart: the screen left from its last session goes first. Prompt
    # suggestions are off, because the grey text can show the answer.
    text = ('cd "$1" && rm -f "$2/$HC_TERMINAL_ID.json" && shift 2 && '
            f'export TUTOR_NO_PANEL=1 CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=false && {run} "$@"')
    print(json.dumps([shell if Path(shell).name in ("bash", "zsh") else "bash", "-ic", text, "tutor",
                      str(ROOT), str(PANEL.parent), *given]))


def cmd_lesson(args) -> None:
    st = load(args.slug)
    name = skill_name(st, args.skill)
    if not name:
        sys.exit(f"No skill {args.skill}.")
    st["lesson"] = {"skill": name, "title": args.title, "parts": args.part, "source": args.source}
    save(args.slug, st)  # kept for `ask --keep-lesson`; the schedule is untouched
    publish(args.slug, st, "lesson", lesson=st["lesson"], last=last_verdict(args.slug))
    print("\n\n".join([f"**Lesson - {args.title}**", *args.part, f"Source: {args.source}"]))
    print("\n" + ("Shown in the panel. " if panel_on() else "") + "Relay the lesson as printed. On its own it ends the message: the learner says "
          "when they are ready for questions. A step's check (`ask --keep-lesson`) follows it in the same message.")


def cmd_ask(args) -> None:
    st = load(args.slug)
    items = [x for x in (args.items or "").split(",") if x]
    for iid in items:
        item_by_id(st, iid)
    if not items and not args.skill and args.purpose != "final":
        sys.exit("Give --items or --skill.")
    if args.skill and not skill_name(st, args.skill):
        sys.exit(f"No skill {args.skill}.")
    if args.purpose == "review" and not items:
        sys.exit("A review needs --items.")
    if args.purpose == "predict" and items:
        sys.exit("A prediction is about a step not yet taught: give --skill, not --items.")
    if st["pending"]:
        sys.exit(f"A question is pending (asked {st['pending']['asked']}): `grade` it first. "
                 "`--result void` sets it aside.")
    options = args.option or []
    if len(options) > len(LETTERS):
        sys.exit(f"{len(LETTERS)} options at most.")
    st["pending"] = {"purpose": args.purpose, "items": items, "skill": args.skill, "prompt": args.prompt,
                     "rubric": args.rubric, "asked": ymd(today()), "options": options,
                     "pos": args.pos, "tag": args.tag, "id": uuid.uuid4().hex[:12]}
    if args.keep_lesson:
        if not st.get("lesson"):
            sys.exit("--keep-lesson: no lesson yet. Run `lesson` first, in the same command.")
        st["pending"]["keep_lesson"] = True
    save(args.slug, st)
    publish(args.slug, st, "question", last=last_verdict(args.slug, through_lesson=args.keep_lesson))
    print(question_card(st, st["pending"]))
    print("\nSaved. Relay the card as printed, as the last thing in your message, then stop.")


def cmd_grade(args) -> None:
    st = load(args.slug)
    p = st["pending"]
    if not p:
        sys.exit("Nothing pending: `ask` before every question.")
    if args.result == "pass" and args.assist in ("none", "choice") and any(
            u["result"] == "hint" for u in p.get("followups") or []):
        sys.exit("A hint was given on this question: --assist hint, or taught.")
    predict = p["purpose"] == "predict"
    missed = args.result in ("partial", "fail") or (args.result == "pass" and args.assist in ("hint", "taught"))
    if missed and p["purpose"] not in ("predict", "diagnostic") and not args.miss:
        sys.exit("Name the miss: --miss " + " | ".join(f"{k} ({v})" for k, v in MISSES.items()))
    miss = args.miss if missed and not predict else None
    unaided_pass = unaided(vars(args))
    # The verdict shown: a diagnostic answer that was guessed or helped is only partly there.
    shown = "partial" if p["purpose"] == "diagnostic" and args.result == "pass" and not unaided_pass else args.result
    verdict = {"predict": PREDICTED, "diagnostic": PLACED}.get(p["purpose"], VERDICTS)[shown]
    t = today()
    before = snapshot(st)
    out = []
    targets = p["items"] or [None]
    for iid in targets:
        practice = bool(iid) and (bool(p.get("keep_lesson")) or seen_today(st, iid))
        st["attempts"].append({"id": f"a{len(st['attempts']) + 1:03d}", "date": ymd(t), "item": iid,
                               "skill": None if iid else p["skill"], "purpose": p["purpose"],
                               "assist": args.assist, "confidence": args.confidence,
                               "result": args.result, "evidence": args.evidence,
                               "question": p.get("id"), "miss": miss, "practice": practice})
        if not iid or args.result == "void":
            continue
        if practice:  # recall is tested on a later day
            out.append(f"{iid}: practice logged; the schedule holds, and recall is tested at its next review")
            continue
        i = item_by_id(st, iid)
        tomorrow = ymd(t + dt.timedelta(days=1))
        if unaided_pass:
            if i["due"] <= ymd(t) and p["purpose"] != "new":
                i["lapsed"] = False  # only a credited recall clears a miss
                # After a review brought forward, the gap this box tests is still to come. Below INDEPENDENT_BOX the
                # gap does not matter: two recalls on separate days do.
                if not i.pop("early", False) or i["box"] < INDEPENDENT_BOX:
                    i["box"] = min(i["box"] + 1, len(INTERVALS) - 1)
                i["due"] = ymd(t + dt.timedelta(days=INTERVALS[i["box"]]))
                out.append(f"{iid}: recalled unaided -> box {i['box']}, next review {i['due']}")
            else:
                out.append(f"{iid}: pass logged, not a review; recall is tested on {next_due(st, i)}")
        elif args.result == "fail":
            i["box"] = max(0, i["box"] - 1)
            i["due"] = tomorrow
            i["lapsed"] = True
            i.pop("early", None)  # the box it dropped to is the one the next recall restores
            out.append(f"{iid}: lapse -> box {i['box']}, review again {tomorrow}")
        else:
            i["due"], i["early"] = tomorrow, True
            i["lapsed"] = i.get("lapsed", False) or missed
            why = "guess" if args.confidence == "guess" else args.assist if args.assist != "none" else "partial"
            out.append(f"{iid}: {why}, no credit -> review again {i['due']}")
    if p["purpose"] == "diagnostic" and unaided_pass:
        out.append("Diagnostic pass: add an `item` for each idea shown, so tomorrow's review confirms it.")
    if miss == "model":
        out.append("A wrong idea: once it is repaired, add or reopen a misconception item (`item --kind misconception`).")
    if p["purpose"] == "final" and unaided_pass:
        st["finished"] = ymd(t)
        out.append("Final check passed: topic finished; reviews continue as maintenance.")
    st["pending"] = None
    changes = status_changes(st, before)
    out += [f"Status: {change_text(c)}" for c in changes]
    save(args.slug, st)
    print("\n".join(out) if out else "Recorded.")
    sid = skill_of(st, st["attempts"][-1])
    due = next_review(st, p, args.result)
    review_on = readable(due) if due else None
    foot = [f"next review {review_on}"] if due else []
    publish(args.slug, st, "feedback", asked=p, changes=changes, feedback={
        "result": args.result, "as": shown, "verdict": verdict, "paragraphs": args.feedback or [],
        "review_on": review_on, "confidence": args.confidence, "assist": args.assist, "miss": miss})
    if args.feedback:
        if sid:
            foot.append(f"{fit(skill_name(st, sid), NAME_W - 3).rstrip()} {bar(progress(st, sid, status(st, sid)))}")
        lines = [""]
        for para in args.feedback:
            lines += wrap(para, 2) + [""]
        print("\n" + frame(lines, verdict, " · ".join(foot)))
    if ready_for_final(st):
        print("Ready for the final check: read references/finish.md.")
    if line := pace(st):
        print("\n" + line)
    print("\n" + RULES)


def cmd_followup(args) -> None:
    st = load(args.slug)
    p = st["pending"]
    if not p:
        sys.exit("Nothing pending: a follow-up belongs to the question `ask` saved.")
    if not args.question and args.result != "hint":
        sys.exit("Give --question: what the learner answers now.")
    if not args.question and not args.say:
        sys.exit("Give the hint with --say.")
    p.setdefault("followups", []).append({"result": args.result, "verdict": VERDICTS[args.result],
                                          "paragraphs": args.say or [], "question": args.question})
    save(args.slug, st)
    publish(args.slug, st, "question")
    lines = [""]
    for para in args.say or []:
        lines += wrap(para, 2) + [""]
    if args.say and args.question:
        lines += ["---", ""]
    if args.question:
        lines += wrap(args.question, 2) + [""]
    print(frame(lines, VERDICTS[args.result]))
    print("\nSaved; the schedule is unchanged. Relay the card as printed, as the last thing in your message, then stop.")


def cmd_topics(_args) -> None:
    print(json.dumps(topics_overview(), ensure_ascii=False))


def cmd_map(args) -> None:
    print(render_map(load(args.slug)))


def cmd_deadline(args) -> None:
    st = load(args.slug)
    try:
        st["deadline"] = {"date": ymd(parse(args.date)), "label": args.label}
    except ValueError:
        sys.exit(f"'{args.date}' is not a date the tutor reads: give it as YYYYMMDD, such as 20270501.")
    save(args.slug, st)
    print(f"The map now counts down to {args.label} on {args.date}.")


def cmd_exam(args) -> None:
    st = load(args.slug)
    skills = {sk["id"] for sk in st["skills"]}
    parts = []
    for spec in args.part or []:
        name, _, ids = spec.rpartition("=")
        ids = [x for x in ids.split(",") if x]
        if not name or not ids or set(ids) - skills:
            sys.exit(f"--part '{spec}': give 'Part name=s1,s2' with skill ids from this topic.")
        parts.append({"name": name, "skills": ids, "all_right": name in (args.all_right or [])})
    if missing := set(args.all_right or []) - {p["name"] for p in parts}:
        sys.exit(f"--all-right names no --part: {', '.join(sorted(missing))}.")
    marks = {}
    for flag, text in (("--pass", args.pass_mark), ("--target", args.target or args.pass_mark)):
        got, _, of = text.partition("/")
        if not (got.isdigit() and of.isdigit() and 0 < int(got) <= int(of)):
            sys.exit(f"{flag} takes right/total, such as 30/50.")
        marks[flag] = [int(got), int(of)]
    if args.mock_skill and args.mock_skill not in skills:
        sys.exit(f"No skill {args.mock_skill}.")
    st["exam"] = {"pass": marks["--pass"], "parts": parts, "target": marks["--target"], "papers": args.papers,
                  "mock_skill": args.mock_skill}
    save(args.slug, st)
    print(f"Mocks are now judged as: {exam_rule(st)}. Ready when {plural(args.papers, 'unseen paper')} on separate "
          f"days reach {'/'.join(map(str, st['exam']['target']))}" + (f"; {skill_name(st, args.mock_skill)} is "
          "scored from those papers and an explained trap" if args.mock_skill else "") + ".")
    if ready := readiness(st):
        print(ready["line"])


def exam_rule(st: dict) -> str:
    exam = st.get("exam")
    if not exam:
        return ""
    right, total = exam["pass"]
    rule = f"pass with {right} of {total}"
    musts = [p["name"] for p in exam["parts"] if p["all_right"]]
    return rule + (f", and every question right in {' and '.join(musts)}" if musts else "")


def cmd_queue(args) -> None:
    st = load(args.slug)
    if mock_path(args.slug, args.id).exists():
        sys.exit(f"Mock {args.id} is already frozen: queue a new paper under another id.")
    try:
        rows = read_json(Path(args.paper))
    except (OSError, ValueError) as e:
        sys.exit(f"Could not read the paper: {e}")
    if not isinstance(rows, list) or not rows:
        sys.exit("The paper is a JSON list of questions: "
                 '[{"skill": "s1", "prompt": "...", "options": ["..."], "answer": "b", "rubric": "..."}]')
    skills = {sk["id"] for sk in st["skills"]}
    for n, q in enumerate(rows, 1):
        options = q.get("options") if isinstance(q, dict) else None
        if not isinstance(options, list) or not 2 <= len(options) <= len(LETTERS):
            sys.exit(f"Question {n}: give two to {len(LETTERS)} options.")
        if q.get("skill") not in skills:
            sys.exit(f"Question {n}: no skill {q.get('skill')}.")
        if q.get("answer") not in list(LETTERS[: len(options)]) or not q.get("prompt") or not q.get("rubric"):
            sys.exit(f"Question {n}: needs a prompt, a rubric and the key's letter as answer.")
        if bad := set(q.get("items") or []) - {i["id"] for i in st["items"]}:
            sys.exit(f"Question {n}: no item {', '.join(sorted(bad))}.")
    st["queue"] = [q for q in st.get("queue", []) if q["mock"] != args.id]  # queueing a paper again replaces it
    st["queue"].extend({"mock": args.id, "skill": q["skill"], "prompt": q["prompt"], "options": q["options"],
                        "answer": q["answer"], "rubric": q["rubric"], "items": q.get("items") or []} for q in rows)
    save(args.slug, st)
    print(f"Queued for mock {args.id}: {len(rows)} waiting. `sit {args.slug} {args.id}` freezes the paper.")


# --- mock sittings ------------------------------------------------------------

def mock_path(slug: str, mid: str) -> Path:
    return ROOT / single(slug) / "mocks" / f"{single(mid)}.json"


def load_sitting(slug: str, mid: str) -> dict:
    p = mock_path(slug, mid)
    if not p.exists():
        sys.exit(f"No mock {mid} sat for '{slug}': `queue` the paper, then `sit` it.")
    return read_json(p)


def active_sitting(slug: str) -> dict | None:
    """The mock under way for this topic: frozen and not yet submitted."""
    folder = ROOT / slug / "mocks"
    for p in sorted(folder.glob("*.json")) if folder.exists() else []:
        s = read_json(p)
        if not s.get("result"):
            return s
    return None


def freeze_timed(s: dict) -> None:
    """Once the time is up, the answers saved before it are the timed result. Called before every change."""
    if s.get("started") and s.get("timed") is None and now() >= s["started"] + 60 * s["minutes"]:
        s["timed"] = list(s["picks"])


def clock(s: dict) -> str:
    if not s.get("started"):
        return "not started"
    left = s["started"] + 60 * s["minutes"] - now()
    m, sec = divmod(int(abs(left)), 60)
    return f"{m:02d}:{sec:02d} left" if left > 0 else f"time up, {m:02d}:{sec:02d} over"


def sitting_status(s: dict) -> str:
    answered = sum(bool(p) for p in s["picks"])
    return f"{answered} of {len(s['questions'])} answered, {len(s['flags'])} marked unsure, {clock(s)}"


def sitting_view(s: dict) -> dict:
    """What the panel shows of a sitting: prompts and options, never a key or rubric."""
    deadline = s["started"] + 60 * s["minutes"] if s.get("started") else None
    return {"id": s["id"], "minutes": s["minutes"], "picks": s["picks"], "flags": s["flags"], "pos": s["pos"],
            "started": s.get("started"), "deadline": deadline, "time_up": s.get("timed") is not None,
            "questions": [{"prompt": q["prompt"], "options": q["options"]} for q in s["questions"]]}


def save_sitting(slug: str, st: dict, s: dict) -> None:
    write_json(mock_path(slug, s["id"]), s)
    publish(slug, st, "mock", mock=sitting_view(s))


def cmd_sit(args) -> None:
    st = load(args.slug)
    if st["pending"]:
        sys.exit(f"A question is pending (asked {st['pending']['asked']}): `grade` it before the mock, or "
                 "`--result void` to set it aside. Otherwise it blocks every question after the mock.")
    p = mock_path(args.slug, args.id)
    if p.exists():
        s = read_json(p)
        if s.get("result"):
            sys.exit(f"Mock {args.id} was submitted on {s['result']['date']}: `mock {args.slug} {args.id}` prints it.")
        print(f"Mock {args.id} resumed where the learner left off: {sitting_status(s)}.")
    else:
        questions = [q for q in st.get("queue", []) if q["mock"] == args.id]
        if not questions:
            sys.exit(f"Nothing queued for mock {args.id}: `queue` the whole paper first.")
        if other := active_sitting(args.slug):
            sys.exit(f"Mock {other['id']} is still under way ({sitting_status(other)}). `sit {args.slug} {other['id']}` "
                     f"takes it up again; `submit {args.slug} {other['id']} --picks ...`, with x for each unanswered "
                     "question, ends it.")
        st["queue"] = [q for q in st["queue"] if q["mock"] != args.id]
        s = {"id": args.id, "frozen": local_now().isoformat(timespec="seconds"), "minutes": args.minutes,
             "questions": questions, "picks": [""] * len(questions), "flags": [], "pos": 0, "started": None,
             "timed": None, "result": None}
        save(args.slug, st)
        print(f"Mock {args.id} frozen: {plural(len(questions), 'question')}, {args.minutes} minutes once started.")
    save_sitting(args.slug, st, s)
    up, note = open_panel()
    if up:
        print("The panel shows it now. Say one line in the chat (the mock is in the panel), then stop: the panel "
              "submits the picks and tells you when it is done.")
    elif note == PANEL_QUESTION:
        print(note)
    else:
        print(f"{note} Sit it through AskUserQuestion (references/mock.md):")
        for n, (q, pick) in enumerate(zip(s["questions"], s["picks"]), 1):
            marks = ", ".join(filter(None, [pick and f"picked {pick}", "marked unsure" if n in s["flags"] else ""]))
            print(f"\n{n}. {q['prompt']}" + (f" ({marks})" if marks else ""))
            for letter, option in zip(LETTERS, q["options"]):
                print(f"   {letter}) {option}")


def parse_picks(s: dict, text: str, final: bool) -> list[str]:
    """One entry per question: a letter of its options, or (final) x to skip / (not final) empty for unanswered."""
    picks = [x.strip().lower() for x in text.split(",")]
    n = len(s["questions"])
    if len(picks) != n:
        sys.exit(f"{len(picks)} picks for {n} questions: give one per question, in order"
                 + (", with x for a skipped one." if final else ", empty for an unanswered one."))
    for i, (pick, q) in enumerate(zip(picks, s["questions"]), 1):
        allowed = set(LETTERS[: len(q["options"])]) | ({"x"} if final else {""})
        if pick not in allowed:
            what = "a letter or x (skipped)" if final else "a letter, or nothing"
            sys.exit(f"Question {i}: '{pick}' is not {what}; it has options "
                     f"{', '.join(LETTERS[: len(q['options'])])}.")
    return picks


def cmd_progress(args) -> None:
    st = load(args.slug)
    s = load_sitting(args.slug, args.id)
    if s.get("result"):
        sys.exit(f"Mock {args.id} is already submitted: answers no longer change.")
    if args.start and not s.get("started"):
        s["started"] = now()
    freeze_timed(s)
    if args.picks is not None:
        s["picks"] = parse_picks(s, args.picks, final=False)
    if args.flags is not None:
        flags = sorted({int(x) for x in args.flags.split(",") if x.strip()})
        if any(not 1 <= f <= len(s["questions"]) for f in flags):
            sys.exit(f"Flags are question numbers, 1 to {len(s['questions'])}.")
        s["flags"] = flags
    if args.pos is not None:
        s["pos"] = min(max(args.pos, 0), len(s["questions"]) - 1)
    save_sitting(args.slug, st, s)
    print(f"Saved: {sitting_status(s)}.")


def sitting_record(s: dict) -> dict:
    """A submitted sitting's score, for the topic's list of papers and for the result card."""
    marks = [(q["skill"], pick == q["answer"]) for q, pick in zip(s["questions"], s["result"]["timed"])]
    return mock_record(s["id"], s["result"]["date"], marks, timed=bool(s.get("started")))


def mock_result(st: dict, s: dict) -> dict:
    """The result of a submitted sitting, rubrics included: shown only after submission."""
    res = s["result"]
    timed = res["timed"]
    names = {sk["id"]: sk["name"] for sk in st["skills"]}
    parts = (st.get("exam") or {}).get("parts") or []
    groups: dict[str, dict] = {}
    for q, pick in zip(s["questions"], timed):
        part = next((p for p in parts if q["skill"] in p["skills"]), None)
        name = part["name"] if part else names.get(q["skill"], q["skill"])
        g = groups.setdefault(name, {"name": name, "right": 0, "total": 0, "all_right": bool(part and part["all_right"])})
        g["total"] += 1
        g["right"] += pick == q["answer"]
    record = sitting_record(s)
    verdict = judge(st, record)
    # Every question comes back after submission: a miss to correct, a right answer marked unsure to confirm (a
    # lucky guess is soon forgotten without feedback), and the rest on request. A miss in a part that must be all
    # right comes first, since it alone costs the pass.
    flags = set(s.get("flags") or [])
    review = [{"n": n, "prompt": q["prompt"], "options": q["options"], "picked": pick, "key": q["answer"],
               "explanation": q["rubric"], "part": names.get(q["skill"], q["skill"]), "unsure": n in flags,
               "must": any(q["skill"] in p["skills"] and p["all_right"] for p in parts), "items": q.get("items") or []}
              for n, (q, pick) in enumerate(zip(s["questions"], timed), 1)]
    misses = sorted((x for x in review if x["picked"] != x["key"]), key=lambda x: not x["must"])
    unsure = [x for x in review if x["picked"] == x["key"] and x["unsure"]]
    sure = [x for x in review if x["picked"] == x["key"] and not x["unsure"]]
    overtime = None
    if res.get("overtime"):
        overtime = {"right": sum(p == q["answer"] for p, q in zip(res["overtime"], s["questions"])),
                    "changed": sum(a != b for a, b in zip(res["overtime"], timed))}
    exam, target = st.get("exam"), None
    if exam and exam.get("target") and exam["target"] != exam["pass"]:
        target = {"mark": "{} of {}".format(*exam["target"]), "met": verdict["target"]}
    return {"id": s["id"], "date": readable(res["date"]), "right": record["right"], "total": record["total"], "passed": verdict["pass"],
            "target": target, "readiness": readiness(st),
            "rule": exam_rule(st), "parts": list(groups.values()), "misses": misses, "unsure": unsure, "sure": sure, "overtime": overtime}


def print_result(r: dict) -> None:
    lines = [""]
    for g in r["parts"]:
        lines.append(f"  {fit(g['name'], NAME_W)}  {g['right']} of {g['total']}  {bar(g['right'] / g['total'])}")
    lines += [""] + wrap("Missed: " + (", ".join(str(m["n"]) for m in r["misses"]) or "none"), 2)
    if r["rule"]:
        lines += wrap(("PASS" if r["passed"] else "NOT A PASS") + f" - the rule: {r['rule']}", 2)
    if r["target"]:
        lines += wrap(f"Your target ({r['target']['mark']}): {'reached' if r['target']['met'] else 'not yet'}", 2)
    if r["readiness"]:
        lines += wrap(r["readiness"]["line"], 2)
    if r["overtime"]:
        lines += wrap(f"Overtime practice, not the result: {r['overtime']['right']} of {r['total']} "
                      f"({plural(r['overtime']['changed'], 'answer')} changed after the time was up)", 2)
    print(frame(lines + [""], f"MOCK {r['id']} · {r['right']} of {r['total']}", r["date"]))
    for m in r["misses"]:
        picked = "skipped" if m["picked"] == "x" else f"picked {m['picked']}"
        print(f"\nQuestion {m['n']} [{m['part']}] {m['prompt']}\n  {picked}, key {m['key']}. {m['explanation']}")
        if not m.get("items"):
            print("  No item covers this idea: once the debrief has taught it, add one (`item`), or its skill's "
                  "status and schedule carry on as if nothing was missed.")
    for m in r["unsure"]:
        print(f"\nRight but marked unsure: question {m['n']} [{m['part']}] {m['prompt']}\n  key {m['key']}. {m['explanation']}")


def cmd_submit(args) -> None:
    st = load(args.slug)
    s = load_sitting(args.slug, args.id)
    if s.get("result"):  # a repeat changes nothing: the first submission stands
        r = mock_result(st, s)
        publish(args.slug, st, "mock-result", result=r)
        print(f"Mock {args.id} was already submitted on {s['result']['date']}; this repeat changes nothing.")
        print_result(r)
        return
    picks = parse_picks(s, args.picks, final=True)
    freeze_timed(s)
    if s.get("timed") is not None:  # submitted after the time was up: the picks are overtime practice
        timed = [p or "x" for p in s["timed"]]
        overtime = picks if picks != timed else None
    else:
        timed, overtime = picks, None
    t = ymd(today())
    s["picks"] = [p if p != "x" else "" for p in picks]
    s["result"] = {"date": t, "submitted": local_now().isoformat(timespec="seconds"), "timed": timed,
                   "overtime": overtime}
    tomorrow = ymd(today() + dt.timedelta(days=1))
    for n, (q, pick) in enumerate(zip(s["questions"], timed), 1):  # exam evidence: no item's box moves either way
        st["attempts"].append({"id": f"a{len(st['attempts']) + 1:03d}", "date": t, "item": None,
                               "skill": q["skill"], "purpose": "mock", "assist": "choice",
                               "confidence": "guess" if n in (s.get("flags") or []) else None,
                               "result": "pass" if pick == q["answer"] else "fail",
                               "evidence": f"picked {pick}, key {q['answer']}",
                               "mock": args.id, "prompt": q["prompt"], "rubric": q["rubric"],
                               "items": q.get("items") or []})
        if pick != q["answer"] or n in (s.get("flags") or []):  # a miss or an unsure hit is no lapse: recall tomorrow
            for iid in q.get("items") or []:
                i = item_by_id(st, iid)
                i["due"], i["early"] = min(i["due"], tomorrow), True
    st["mocks"].append(sitting_record(s))
    write_json(mock_path(args.slug, args.id), s)
    save(args.slug, st)
    r = mock_result(st, s)
    publish(args.slug, st, "mock-result", result=r)
    print_result(r)
    print("\n" + wait() + "\n" + DEBRIEF)


def wait() -> str:
    """The learner reads a mock's result before anything else is asked."""
    if panel_on():
        return ("The learner reads the result in the panel first: say one line in the chat, then stop. The panel's "
                "Continue button sends \"continue\"; start the debrief then, with its first question through `ask`.")
    return ("Relay the result and every question printed with it, then stop. When the learner says to continue, start "
            "the debrief, with its first question through `ask`.")


DEBRIEF = ("Debrief each miss, then each right answer marked unsure (references/mock.md): with the correction on "
           "show, ask which part of the rule decides the case (`ask --purpose new` on its linked items, or `--skill` "
           "where none covers it), then the repair for the kind of miss. An unsure hit whose rule the learner states "
           "cleanly needs nothing more. A miss on an idea no item covers becomes an item once the debrief has "
           "taught it, so the skill's status shows the gap. Then ask them to "
           "name the trap in one question, unaided, and record it with `trap`.")


def cmd_trap(args) -> None:
    st = load(args.slug)
    m = next((m for m in st["mocks"] if m["id"] == args.id), None)
    if not m:
        sys.exit(f"No submitted mock {args.id}.")
    before = snapshot(st)
    m["trap"] = {"result": args.result, "evidence": args.evidence, "date": ymd(today())}
    save(args.slug, st)
    print(f"Trap explanation recorded: {args.result}.")
    for c in status_changes(st, before):
        print(f"Status: {change_text(c)}")


def cmd_mock(args) -> None:
    st = load(args.slug)
    p = mock_path(args.slug, args.id)
    if p.exists():
        s = read_json(p)
        if not s.get("result"):
            sys.exit(f"Mock {args.id} is not submitted yet ({sitting_status(s)}): no result before submission.")
        print_result(mock_result(st, s))
        shown = shown_panel()
        waiting = shown.get("phase") == "mock-result" and (shown.get("result") or {}).get("id") == args.id
        print("\n" + (wait() + "\n" if waiting else "") + DEBRIEF)
        return
    done = [a for a in st["attempts"] if a.get("mock") == args.id]  # a mock marked before sittings existed
    if not done:
        sys.exit(f"No mock {args.id}.")
    right = sum(a["result"] == "pass" for a in done)
    lines = [""]
    for sk in st["skills"]:
        mine = [a for a in done if a["skill"] == sk["id"]]
        if mine:
            got = sum(a["result"] == "pass" for a in mine)
            lines.append(f"  {fit(sk['name'], NAME_W)}  {got} of {len(mine)}  {bar(got / len(mine))}")
    misses = [(n, a) for n, a in enumerate(done, 1) if a["result"] != "pass"]
    lines += [""] + wrap("Missed: " + (", ".join(str(n) for n, _ in misses) or "none"), 2) + [""]
    print(frame(lines, f"MOCK {args.id} · {right} of {len(done)}", readable(done[-1]["date"])))
    for n, a in misses:
        print(f"\nQuestion {n} [{skill_name(st, a['skill'])}] {a['prompt']}\n  {a['evidence']}. {a['rubric']}")


# --- prompts: ungraded questions to the learner ----------------------------------

def request_path(rid: str) -> Path:
    return PANEL.parent / "requests" / f"{single(rid)}.json"


def cmd_prompt(args) -> None:
    options = args.option or []
    if len(options) not in (0, 2, 3, 4) or (args.no_free and not options):
        sys.exit("Give two to four --option lines, or none for an answer in the learner's own words.")
    up, note = open_panel()
    if not up:
        print(note if note == PANEL_QUESTION else
              f"{note} Ask it in the chat: AskUserQuestion for a choice, a plain message for an open question.")
        return
    rid = uuid.uuid4().hex[:8]
    req = {"id": rid, "question": args.question, "options": options, "free": not args.no_free,
           "terminal": os.environ["HC_TERMINAL_ID"], "asked": local_now().isoformat(timespec="seconds"),
           "answer": None, "via": None}
    write_json(request_path(rid), req)
    if args.slug:
        publish(args.slug, load(args.slug), "prompt", prompt=req, last=last_verdict(args.slug))
    else:
        shown = shown_panel() or {"slug": None, "topic": "Tutor", "skills": [], "today": [], "at_target": 0}
        write_json(PANEL, shown | {"phase": "prompt", "prompt": req, "question": None, "last": last_verdict(shown.get("slug")),
                                   "updated": local_now().isoformat(timespec="microseconds")})
    print(f"Asked in the panel (prompt {rid}). Say one line in the chat - the question is in the panel, or answer "
          f"here - then stop.\nA reply ending [panel answer {rid}] is recorded already. Any other reply: "
          f"`answer {rid} --text='<reply>'` first; if it is refused, the panel's answer stands.\n{note}")


def cmd_answer(args) -> None:
    p = request_path(args.id)
    if not p.exists():
        sys.exit(f"No prompt {args.id}.")
    req = read_json(p)
    if args.via == "panel" and os.environ.get("HC_TERMINAL_ID") != req["terminal"]:
        sys.exit("This panel belongs to another session: the prompt was not answered here.")
    try:  # the first answer wins, even when the panel and the chat answer at the same moment
        os.close(os.open(p.with_suffix(".answered"), os.O_CREAT | os.O_EXCL | os.O_WRONLY))
    except FileExistsError:
        req = read_json(p)
        sys.exit(f"Already answered in the {req.get('via') or 'other window'}: \"{req.get('answer')}\". "
                 "This reply is late and changes nothing.")
    req |= {"answer": args.text, "via": args.via, "answered": local_now().isoformat(timespec="seconds")}
    write_json(p, req)
    shown = shown_panel()
    if (shown.get("prompt") or {}).get("id") == args.id:
        write_json(PANEL, shown | {"prompt": req, "updated": local_now().isoformat(timespec="microseconds")})
    print(f"Recorded ({args.via}): {args.text}")


def cmd_close(args) -> None:
    st = load(args.slug)
    t = today()
    session = st.get("session") or {"date": ymd(t), "start": snapshot(st)}  # closed twice, or never opened: no changes
    start = session["start"]
    st["log"].append({"date": ymd(t), "summary": args.summary})
    changes = status_changes(st, start)
    st["session"] = None
    save(args.slug, st)
    ahead = sorted({d for i in st["items"] if (d := next_due(st, i)) > ymd(t)})
    upcoming = [readable(d) for d in ahead[:3]]
    recall: dict[str, bool] = {}  # each idea worked on this session: was it recalled unaided (practice aside)?
    for a in st["attempts"]:
        if a["date"] >= session["date"] and a.get("item") and a["result"] != "void":
            o = item_by_id(st, a["item"])["objective"]
            recall[o] = recall.get(o, False) or (unaided(a) and not a.get("practice"))
    held = [o for o, ok in recall.items() if ok]
    practised = [o for o, ok in recall.items() if not ok]
    # The last verdict stays on show: a grade and a close in one command would otherwise skip it.
    publish(args.slug, st, "closed", changes=changes, summary=args.summary, upcoming=upcoming, held=held,
            practised=practised, next=args.next or [], last=last_verdict(args.slug))
    if held:
        print("Held today, unaided: " + "; ".join(held) + "\n")
    if practised:
        print("Worked on with help today (recall comes at the next review): " + "; ".join(practised) + "\n")
    print(render_map(st))
    print("\nThis session: " + ("; ".join(map(change_text, changes)) if changes else "no status changes"))
    if upcoming:
        print("Next reviews: " + ", ".join(upcoming))
    for n in args.next or []:
        print(f"Next time: {n}")
    if p := st["pending"]:
        print(f"A {set_aside(p)} is still open: from tomorrow it is set aside, and the next session starts by teaching "
              "its step." if set_aside(p) else "A question is still open: it is kept, and opens the next session.")


def unescaped(value):
    """Claude Code stops to ask about a command with a quoted line that starts with #, so the skill puts a backslash
    in front. One comes out here: a line meant to start with \\# is written \\\\#."""
    return re.sub(r"(?m)^([ \t]*)\\(\\*#)", r"\1\2", value) if isinstance(value, str) else value


def with_values(argv: list[str], parser: argparse.ArgumentParser | None) -> list[str]:
    """`--flag text` as `--flag=text`: argparse would take a text that starts with a dash for a flag of its own."""
    takes_text = {flag for a in parser._actions if a.nargs is None for flag in a.option_strings} if parser else set()
    out, rest = [], iter(argv)
    for arg in rest:
        value = next(rest, None) if arg in takes_text else None
        out.append(arg if value is None else f"{arg}={value}")
    return out


def main() -> None:
    def gist(a: argparse.ArgumentParser, about: str) -> None:
        a.add_argument("--gist", required=True, help=f"{about}, to the learner, in two full sentences with no answer in "
                       "them; give it first, since the start of a command is on the learner's screen")
    ap = argparse.ArgumentParser(prog="tutorctl", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="all topics, most overdue first")
    a = sub.add_parser("init", help="start a topic folder")
    a.add_argument("slug"); a.add_argument("--topic", required=True)
    a.add_argument("--target", choices=["independent", "transferred"], default="independent")
    a = sub.add_parser("skill", help="add a skill (from the mission's success list)")
    a.add_argument("slug"); gist(a, "what the skill is about")
    a.add_argument("--name", required=True, help="on the map and on question cards: what the skill is about, not its answer")
    a.add_argument("--outcome", required=True)
    # Claude sometimes makes up an id for the skill. It is not used: the script numbers them, and prints the number.
    a.add_argument("own_id", nargs="?", help=argparse.SUPPRESS); a.add_argument("--id", help=argparse.SUPPRESS)
    a = sub.add_parser("item", help="add a reviewable item; first review tomorrow")
    a.add_argument("slug"); gist(a, "what is being kept for review"); a.add_argument("--skill", required=True)
    a.add_argument("--kind", choices=["concept", "procedure", "misconception"], required=True)
    a.add_argument("--objective", required=True); a.add_argument("--criterion", required=True)
    a.add_argument("--source", required=True, help="the source this item was checked against")
    a = sub.add_parser("open", help="start a session: header, map, due reviews, pending question")
    a.add_argument("slug"); a.add_argument("--cap", type=int, default=REVIEW_CAP)
    a = sub.add_parser("lesson", help="show a lesson before any question on new material; the schedule is unchanged")
    a.add_argument("slug"); a.add_argument("--skill", required=True); a.add_argument("--title", required=True)
    a.add_argument("--part", action="append", required=True,
                   help="one block of Markdown (a paragraph, a table, a list); repeat for each")
    a.add_argument("--source", required=True, help="the source and pages the lesson rests on")
    a = sub.add_parser("ask", help="save a question and its rubric, and print its card")
    a.add_argument("slug")
    a.add_argument("--purpose", choices=["diagnostic", "predict", "new", "review", "transfer", "final"],
                   required=True, help="predict: a guess at the next step before it is taught; never scheduled or counted")
    a.add_argument("--items", help="the item ids this question tests, comma-separated: i01,i04 (numbered in the order "
                   "they were added to the topic)")
    a.add_argument("--skill", help="the skill id, for a question no item covers yet")
    a.add_argument("--prompt", "--question", dest="prompt", required=True)
    a.add_argument("--option", action="append", help="one answer option; repeat for each (up to four)")
    a.add_argument("--pos", help="position in the run, such as '2 of 4'")
    a.add_argument("--tag", help="Predict, Explain why, Spot the flaw, Apply, Connect, Recall or Build")
    a.add_argument("--keep-lesson", action="store_true",
                   help="keep the lesson on show above this question: a step's check applies the step, it does not recall it")
    a.add_argument("--rubric", required=True, help="what a right answer holds; give it last, since the start of a command "
                   "is on the learner's screen")
    a = sub.add_parser("rubric", help="print the pending question's rubric, once the learner has answered")
    a.add_argument("slug")
    a = sub.add_parser("note", help="write in a section of topic.md, which is never edited by hand from a session")
    a.add_argument("slug"); a.add_argument("--section", choices=["Mission", "Brief", "Sources", "Notes"], required=True)
    gist(a, "what this is about")
    a.add_argument("--text", action="append", required=True, help="one entry, such as '- Why: ...'; repeat for each")
    a.add_argument("--replace", action="store_true", help="put this in place of what the section holds")
    a = sub.add_parser("path", help="save the steps a skill is taught in, or change them")
    a.add_argument("slug"); a.add_argument("--skill", required=True)
    gist(a, "where the skill is going")
    a.add_argument("--step", action="append", required=True, help="one step, in order; repeat for each")
    a = sub.add_parser("grade", help="record the answer to the pending question")
    a.add_argument("slug"); a.add_argument("--result", choices=["pass", "partial", "fail", "void"], required=True)
    a.add_argument("--assist", choices=["none", "hint", "choice", "taught"], default="none")
    a.add_argument("--confidence", choices=["sure", "think", "guess"])
    a.add_argument("--evidence", required=True)
    a.add_argument("--miss", choices=list(MISSES), help="the kind of miss, on a partial, a fail or a hinted pass: "
                   + "; ".join(f"{k} = {v}" for k, v in MISSES.items()))
    a.add_argument("--feedback", "--say", dest="feedback", action="append", help="one paragraph of the feedback card; repeat for each")
    a = sub.add_parser("followup", help="a hint, or a verdict and one narrowing question (or a re-ask after teaching), "
                       "for the pending question; the schedule is unchanged and `grade` follows")
    a.add_argument("slug")
    a.add_argument("--result", choices=["partial", "fail", "hint"], required=True,
                   help="the verdict on what they answered; hint: they asked for help before answering")
    a.add_argument("--say", "--feedback", dest="say", action="append", help="a paragraph before the question, such as what was right; repeat for each")
    a.add_argument("--question", "--prompt", dest="question", help="the narrowing question, or the re-ask; leave it out with a hint and the question, "
                   "with its options and the learner's draft, stays as asked")
    sub.add_parser("topics", help="every topic's headline numbers as JSON (the Herdr panel's home screen)")
    a = sub.add_parser("panel", help="open the Herdr tutor panel again (open does it once per terminal)")
    a.add_argument("slug")
    a = sub.add_parser("panel-setup", help="record whether the learner wants the Herdr panel: yes installs it, no closes "
                       "it, remove takes out everything the tutor installed")
    a.add_argument("answer", choices=["yes", "no", "remove"])
    a = sub.add_parser("start", help="the command that starts a session, as a JSON list (the panel's Tutor tab runs it)")
    a.add_argument("slug", nargs="?")
    a = sub.add_parser("map", help="render the skill map")
    a.add_argument("slug")
    a = sub.add_parser("deadline", help="set the date the map counts down to")
    a.add_argument("slug"); a.add_argument("date", help="YYYYMMDD"); a.add_argument("--label", required=True)
    a = sub.add_parser("exam", help="the exam's pass rule and its parts, for mock results")
    a.add_argument("slug"); a.add_argument("--pass", dest="pass_mark", required=True, help="right/total, such as 30/50")
    a.add_argument("--part", action="append", help="'Part name=s1,s2': the skills a part of the exam covers; repeat")
    a.add_argument("--all-right", action="append", help="a --part whose every question must be right to pass")
    a.add_argument("--target", help="the learner's own mark, right/total, such as 40/50; the pass mark if left out")
    a.add_argument("--papers", type=int, default=1, help="unseen papers at target, on separate days, to be ready")
    a.add_argument("--mock-skill", help="the skill scored by mocks rather than items, such as s7")
    a = sub.add_parser("queue", help="save a mock test's paper: its multiple-choice questions and their keys")
    a.add_argument("slug"); a.add_argument("id")
    a.add_argument("--paper", required=True, help="a JSON file holding the whole paper (keeps the keys out of the "
                   'command line): [{"skill", "prompt", "options", "answer", "rubric", "items"}]')
    a = sub.add_parser("sit", help="freeze a queued mock and show it in the panel (or resume one under way)")
    a.add_argument("slug"); a.add_argument("id"); a.add_argument("--minutes", type=int, default=MOCK_MINUTES)
    a = sub.add_parser("progress", help="save a sitting's picks, flags and place (the panel calls this)")
    a.add_argument("slug"); a.add_argument("id")
    a.add_argument("--picks", help="one entry per question, empty when unanswered: a,,c")
    a.add_argument("--flags", help="question numbers marked unsure: 3,7")
    a.add_argument("--pos", type=int, help="the question on screen, from 0")
    a.add_argument("--start", action="store_true", help="start the clock, if it has not started")
    a = sub.add_parser("submit", help="mark a sitting once; a repeat returns the first result")
    a.add_argument("slug"); a.add_argument("id")
    a.add_argument("--picks", required=True, help="one per question, in order: a letter, or x for skipped")
    a = sub.add_parser("mock", help="print a submitted mock's result, with each miss and its rubric")
    a.add_argument("slug"); a.add_argument("id")
    a = sub.add_parser("trap", help="record the learner's unaided explanation of a mock question's trap")
    a.add_argument("slug"); a.add_argument("id"); a.add_argument("--result", choices=["pass", "fail"], required=True)
    a.add_argument("--evidence", required=True, help="the learner's words in brief")
    a = sub.add_parser("prompt", help="put an ungraded question to the learner in the panel (not AskUserQuestion)")
    a.add_argument("--slug", help="the topic, if one is open")
    a.add_argument("--question", "--prompt", dest="question", required=True)
    a.add_argument("--option", action="append", help="a button; repeat, two to four; none for free text only")
    a.add_argument("--no-free", action="store_true", help="buttons only, no free-text answer")
    a = sub.add_parser("answer", help="record the answer to a prompt; the first answer wins")
    a.add_argument("id"); a.add_argument("--text", required=True)
    a.add_argument("--via", choices=["chat", "panel"], default="chat")
    a = sub.add_parser("close", help="end a session: log, changes, next reviews")
    a.add_argument("slug"); a.add_argument("--summary", required=True)
    a.add_argument("--next", action="append",
                   help="what comes next, shown on the closing screen: the next session's plan, a decision made; repeat")
    args = ap.parse_args(with_values(sys.argv[1:], sub.choices.get((sys.argv[1:] or [""])[0])))
    if getattr(args, "via", None) != "panel":  # the learner's own typing arrives as it is
        for name, value in vars(args).items():
            setattr(args, name, [unescaped(x) for x in value] if isinstance(value, list) else unescaped(value))
    slug = getattr(args, "slug", None)
    with locked(ROOT / single(slug)) if slug is not None else contextlib.nullcontext():
        globals()[f"cmd_{args.cmd.replace('-', '_')}"](args)


if __name__ == "__main__":
    main()
