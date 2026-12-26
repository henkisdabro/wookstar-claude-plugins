"""Tests for the action-version checker, with GitHub's API replaced by a table.

Run from the repo root:
    uv run --no-project --with pytest pytest plugins/git-github/tests -q
"""

import importlib.util
import json
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "skills/git-github/scripts/check_actions_versions.py"


@pytest.fixture
def checker(monkeypatch, tmp_path):
    """The script, loaded with a stand-in `gh` that records being called."""
    gh = tmp_path / "bin" / "gh"
    gh.parent.mkdir()
    gh.write_text(f"#!/bin/sh\necho \"$@\" >> '{tmp_path}/gh.log'\necho stand-in\n")
    gh.chmod(0o755)
    monkeypatch.setenv("PATH", str(gh.parent), prepend=":")
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.delenv("GH_TOKEN", raising=False)
    spec = importlib.util.spec_from_file_location("check_actions_versions", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def validate(checker, monkeypatch, tmp_path, capsys):
    """Validate one `uses:` line against a repo with these tags, branches and latest release."""
    def run(ref, tags=(), branches=(), latest=None):
        def get(path):
            repo, _, rest = path.removeprefix("/repos/").partition("/git/")
            if repo.endswith("/releases/latest"):
                return {"tag_name": latest} if latest else None
            if repo != "own/act":
                return None
            if rest == "matching-refs/tags/v":
                return [{"ref": f"refs/tags/{t}"} for t in tags if t.startswith("v")]
            kind, name = rest.removeprefix("ref/").split("/", 1)
            return {"ref": rest} if name in {"tags": tags, "heads": branches}[kind] else None

        monkeypatch.setattr(checker, "get", get)
        workflow = tmp_path / "ci.yml"
        workflow.write_text(f"      - uses: own/act@{ref}\n")
        code = checker.validate(str(workflow), as_json=True)
        found = json.loads(capsys.readouterr().out)
        assert code == bool(found)
        return [(p["issue"], p.get("latest")) for p in found]
    return run


V7 = {"tags": ("v6", "v6.4.0", "v7", "v7.0.0", "v7.1", "v7.1.2"), "latest": "v7.1.2"}


@pytest.mark.parametrize("ref, expected", [
    ("v7", []),
    ("v7.1", []),
    ("v7.1.2", []),
    ("v7.0.0", [("outdated", "v7")]),
    ("v6", [("major update", "v7")]),
    ("v6.4.0", [("major update", "v7")]),
    ("v9", [("tag does not exist", "v7")]),
    ("a" * 40, [("SHA pin - confirm it matches v7", "v7")]),
])
def test_a_ref_is_compared_with_the_latest_release(validate, ref, expected):
    assert validate(ref, **V7) == expected


def test_an_old_pin_is_outdated_when_there_is_no_major_tag(validate):
    assert validate("v10.1.0", tags=("v10.1.0", "v10.2.0"), latest="v10.2.0") == [("outdated", "v10.2.0")]


@pytest.mark.parametrize("ref", ["stable", "release/v1"])
def test_a_branch_is_listed_for_a_check_by_hand_with_no_replacement(validate, ref):
    assert validate(ref, tags=("v1",), branches=("stable", "release/v1")) == [
        ("branch ref - confirm by hand", None)]


def test_a_branch_of_an_action_without_version_tags_is_found(validate):
    assert validate("main", branches=("main",)) == [("branch ref - confirm by hand", None)]


def test_tags_without_a_v_are_versions_too(validate):
    tags = ("1.2.2", "1.2.3")
    assert validate("1.2.3", tags=tags, latest="1.2.3") == []
    assert validate("1.2.2", tags=tags, latest="1.2.3") == [("outdated", "1.2.3")]


def test_a_tag_that_is_not_a_version_is_listed_for_a_check_by_hand(validate):
    assert validate("nightly", tags=("v1", "nightly")) == [("not a version tag - confirm by hand", None)]


def test_the_github_token_is_read_once_and_only_when_needed(checker, tmp_path):
    log = tmp_path / "gh.log"
    assert not log.exists()
    assert [checker.token(), checker.token()] == ["stand-in", "stand-in"]
    assert log.read_text() == "auth token\n"
