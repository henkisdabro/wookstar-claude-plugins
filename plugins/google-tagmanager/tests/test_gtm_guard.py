"""Tests for the gtm guard: hook JSON on stdin, decision JSON on stdout.

Run from the repo root:
    uv run --no-project --with pytest pytest plugins/google-tagmanager/tests -q
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

PLUGIN = Path(__file__).parents[1]
PUBLISH = "gtm versions publish --version-id 5"
DELETE = "gtm tags delete --tag-id 5"
DISABLE = "gtm built-in-variables disable --types pageUrl"


@pytest.fixture
def decide(tmp_path):
    """Run the hook command as Claude Code does, with a stand-in gtm on PATH."""
    hooks = json.loads((PLUGIN / "hooks/hooks.json").read_text())
    hook = hooks["hooks"]["PreToolUse"][0]["hooks"][0]["command"]

    def run(command, version="1.5.8", python=True, cwd="/work"):
        bin_dir = tmp_path / "bin"
        bin_dir.mkdir(exist_ok=True)
        gtm = bin_dir / "gtm"
        gtm.write_text(f"#!/bin/sh\necho 'gtm-cli {version}'\n")
        gtm.chmod(0o755)
        for name in ["sh", "grep"] + ["python3"] * python:
            target = sys.executable if name == "python3" else shutil.which(name)
            if not (bin_dir / name).exists():
                (bin_dir / name).symlink_to(target)
        event = {"cwd": cwd, "tool_name": "Bash", "tool_input": {"command": command}}
        out = subprocess.run(
            [str(bin_dir / "sh"), "-c", hook], input=json.dumps(event), text=True, capture_output=True,
            env={"PATH": str(bin_dir), "CLAUDE_PLUGIN_ROOT": str(PLUGIN), "HOME": str(tmp_path)})
        assert (out.returncode, out.stderr) == (0, "")
        return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout else None

    return run


@pytest.mark.parametrize("command", [
    PUBLISH,
    DELETE,
    "gtm workspaces sync",
    "gtm tags update --tag-id 5 --force",
    f"# publish the approved version\n{PUBLISH}",
    f"gtm tags list # check first\n{DELETE}",
    f"# a comment that ends in a backslash \\\n{PUBLISH}",
    f"for id in 1 2 3; do {DELETE}; done",
    f"for id in 1 2 3\ndo\n  {DELETE}\ndone",
    f"if true; then {PUBLISH}; fi",
    f"if ! {PUBLISH}; then echo failed; fi",
    f"{{ {PUBLISH}; }}",
    f"({PUBLISH})",
    f"ID=$(gtm version-headers list -o json); {PUBLISH}",
    f"OUT=$({PUBLISH})",
    f'echo "result: $({PUBLISH})"',
    f"echo `{PUBLISH}`",
    "gtm versions \\\n  publish --version-id 5",
    f"echo $((1 + 2)) && {PUBLISH}",
    f"GOOGLE_APPLICATION_CREDENTIALS=key.json {PUBLISH}",
    f"timeout 60 {PUBLISH}",
    f"sudo -u deploy {PUBLISH}",
    "echo 5 | xargs -n1 gtm tags delete --tag-id",
    f"echo 5 | xargs -I{{}} sh -c '{DELETE}'",
    f"bash -lc '{PUBLISH}'",
    f'eval "{PUBLISH}"',
    "npx @owntag/gtm-cli versions publish --version-id 5",
    "npx -y @owntag/gtm-cli@1.5.8 versions publish --version-id 5",
    "npx -p @owntag/gtm-cli gtm versions publish --version-id 5",
    f"./node_modules/.bin/{PUBLISH}",
    f"{PUBLISH}>out.json 2>&1",
    f">&2 {PUBLISH}",
    f"cat <<'EOF' > notes.md\nnotes\nEOF\n{PUBLISH}",
])
def test_asks(decide, command):
    assert decide(command) == "ask"


@pytest.mark.parametrize("command", [
    DISABLE,
    "gtm biv disable --types pageUrl",
    f"# tidy\n{DISABLE}",
    f"for t in a b; do {DISABLE}; done",
    f"{PUBLISH} && {DISABLE}",
])
def test_denies(decide, command):
    assert decide(command) == "deny"


@pytest.mark.parametrize("command", [
    "gtm tags list",
    "gtm versions publish --help",
    "for id in 1 2; do gtm tags get --tag-id $id; done",
    f"echo '{PUBLISH}'",
    f'git commit -m "docs: explain {PUBLISH}"',
    f"# {PUBLISH}",
    f"cat <<'EOF' > notes.md\n{PUBLISH}\nEOF",
    f"cat <<-EOF > notes.md\n\t{PUBLISH}\n\tEOF\nls",
    "npm install -g @owntag/gtm-cli",
    "cat gtm versions publish",
    "echo it\\'s unbalanced ' gtm",
])
def test_stays_silent(decide, command):
    assert decide(command) is None


def test_disable_is_allowed_once_gtm_is_fixed(decide):
    assert decide(DISABLE, version="1.5.9") is None


def test_without_python3_any_gtm_command_asks(decide):
    assert decide('echo "ids" && gtm tags list', python=False) == "ask"
    assert decide("ls", python=False, cwd="/work/gtm") is None
