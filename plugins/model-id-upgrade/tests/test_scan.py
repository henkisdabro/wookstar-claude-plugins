"""Tests for the model-ID scanner, run as a command on a small folder. Needs ripgrep.

Run from the repo root:
    uv run --no-project --with pytest pytest plugins/model-id-upgrade/tests -q
"""

import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "skills/claude-model-upgrade/scripts/scan.py"


class Scan:
    def __init__(self, tmp_path):
        self.root = tmp_path / "root"
        self.out = tmp_path / "out"
        self.none = tmp_path / "no-ignore-file"
        self.root.mkdir()
        self.out.mkdir()

    def write(self, path, text):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text + "\n")

    def run(self, family="sonnet", current="claude-sonnet-5-6", root=None):
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), family, current, str(root or self.root),
             "--out", str(self.out), "--ignore-file", str(self.none)],
            capture_output=True, text=True)

    def rows(self, *args, **kwargs):
        """(path, match, group, flag) of each hit in a complete scan."""
        done = self.run(*args, **kwargs)
        assert done.returncode == 0, done.stdout + done.stderr
        (tsv,) = self.out.glob("*.tsv")
        found = []
        for line in tsv.read_text().splitlines():
            file, _, match, group, flag = line.split("\t")
            found.append((str(Path(file).relative_to(self.root)), match, group, flag))
        return sorted(found)


@pytest.fixture
def scan(tmp_path):
    return Scan(tmp_path)


@pytest.mark.parametrize("text, family, current, hits", [
    ("Use claude-3-5-sonnet-20241022.", "sonnet", "claude-sonnet-5-6", ["claude-3-5-sonnet-20241022"]),
    ("Models: claude-3-opus-20240229: old", "opus", "claude-opus-5-6", ["claude-3-opus-20240229"]),
    ("us.anthropic.claude-3-5-sonnet-20241022-v2:0", "sonnet", "claude-sonnet-5-6",
     ["us.anthropic.claude-3-5-sonnet-20241022-v2:0"]),
    ("model = 'claude-mythos-preview'", "mythos", "claude-mythos-5-2", ["claude-mythos-preview"]),
    ("Claude 3.5 Sonnet and Claude 3 Opus", "sonnet", "claude-sonnet-5-6", ["Claude 3.5 Sonnet"]),
    ("Claude 3.5 Sonnet and Claude 3 Opus", "opus", "claude-opus-5-6", ["Claude 3 Opus"]),
    ("Sonnet 4.5", "sonnet", "claude-sonnet-5-6", ["Sonnet 4.5"]),
    ("claude-sonnet-4-5@20250929", "sonnet", "claude-sonnet-5-6", ["claude-sonnet-4-5@20250929"]),
    # IDs built from a template variable are cut short, so they are left out
    ("claude-sonnet-${V} claude-3-5-sonnet-${DATE} claude-sonnet.${V}", "sonnet", "claude-sonnet-5-6", []),
    # Every form of the current model
    ("claude-sonnet-5-6 us.anthropic.claude-sonnet-5-6 anthropic/claude-sonnet-5.6 Sonnet 5.6 Claude 5.6 Sonnet",
     "sonnet", "claude-sonnet-5-6", []),
    ("claude-haiku-4-5 claude-haiku-4-5@20251001 us.anthropic.claude-haiku-4-5-20251001-v1:0",
     "haiku", "claude-haiku-4-5-20251001", []),
])
def test_stale_forms_are_found_and_current_ones_skipped(scan, text, family, current, hits):
    scan.write("app.py", text)
    assert [match for _, match, _, _ in scan.rows(family, current)] == hits


@pytest.mark.parametrize("text, family, current, flag", [
    ("claude-sonnet-5-6-20261201", "sonnet", "claude-sonnet-5-6", "date on a dateless (4.6+) model"),
    ("us.anthropic.claude-sonnet-5-6-v1:0", "sonnet", "claude-sonnet-5-6",
     "-v1 suffix on a 4.6+ Bedrock ID (opus-4-6 was the last)"),
    ("claude-haiku-4-5-20250101", "haiku", "claude-haiku-4-5-20251001",
     "wrong snapshot date (real: claude-haiku-4-5-20251001)"),
    ("us.anthropic.claude-opus-4-6-v1", "opus", "claude-opus-5-6", ""),
])
def test_made_up_forms_are_flagged_even_for_the_current_model(scan, text, family, current, flag):
    scan.write("app.py", text)
    assert scan.rows(family, current) == [("app.py", text, "TARGET", flag)]


def test_git_ignored_files_are_scanned(scan):
    subprocess.run(["git", "init", "-q", str(scan.root)], check=True)
    scan.write(".gitignore", ".env.local")
    scan.write(".env.local", "MODEL=claude-sonnet-4-5")
    assert scan.rows() == [(".env.local", "claude-sonnet-4-5", "TARGET", "")]


def test_a_missing_root_is_an_error(scan):
    done = scan.run(root=scan.root / "nosuchdir")
    assert done.returncode != 0
    assert "nosuchdir" in done.stderr
    assert "TARGET" not in done.stdout


def test_a_file_that_cannot_be_read_makes_the_scan_incomplete(scan):
    scan.write("app.py", "claude-sonnet-4-5")
    scan.write("locked.py", "claude-sonnet-4-5")
    (scan.root / "locked.py").chmod(0)
    done = scan.run()
    assert done.returncode == 2
    assert "INCOMPLETE" in done.stdout and "locked.py" in done.stdout
    assert "| TARGET | 1 |" in done.stdout


@pytest.mark.parametrize("path, group", [
    ("app/src/historyStore.ts", "TARGET"),
    ("app/src/backup_job.py", "TARGET"),
    ("app/src/transcript_cleaner.py", "TARGET"),
    ("home/.local/share/chezmoi/dot_claude/settings.json", "TARGET"),
    ("home/.local/share/other/state.json", "RECORD"),
    ("CHANGELOG.md", "RECORD"),
    ("CHANGELOG.d/12.fix", "RECORD"),
    ("docs/HISTORY.txt", "RECORD"),
    ("docs/call-transcript.md", "RECORD"),
    ("settings.json.backup-20260101", "RECORD"),
    ("skills-backup-20260101/run.py", "RECORD"),
    ("app/history/2026.md", "RECORD"),
])
def test_history_is_told_from_live_files(scan, path, group):
    scan.write(path, "claude-sonnet-4-5")
    assert scan.rows() == [(path, "claude-sonnet-4-5", group, "")]


def test_code_and_config_filed_as_history_by_name_is_listed_to_confirm(scan):
    for path in ("app/history/summarise.py", "app/history/2026.md", "lib/site-packages/history/x.py"):
        scan.write(path, "claude-sonnet-4-5")
    confirm = scan.run().stdout.partition("confirm")[2]
    assert "app/history/summarise.py" in confirm
    assert "2026.md" not in confirm and "site-packages" not in confirm
