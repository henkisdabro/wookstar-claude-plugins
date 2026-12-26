"""upgrade.sh against a stand-in `claude`: installed plugins in, `claude` calls out.

Run: uv run --no-project --with pytest pytest scripts/tests
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "upgrade.sh"
MP = "wookstar-claude-plugins"

# Keeps its state in a JSON file, so a second run sees what the first one did.
FAKE_CLAUDE = r'''
import json, os, sys
path = os.environ["FAKE_STATE"]
state = json.load(open(path))
args = sys.argv[1:]
line = " ".join(args)

def done(code=0):
    json.dump(state, open(path, "w"))
    sys.exit(code)

if line == "plugin marketplace list --json":
    print(json.dumps([{"name": n, "installLocation": state["catalogue"]} for n in state["marketplaces"]]))
    done()
if line == "plugin list --json":
    print(json.dumps(state["installed"]))
    done()
if args[1] == "configure" and "--json" in args:
    print(json.dumps(state["options"][args[2]]))
    done()
state["calls"].append(line)
if any(line.startswith(f) for f in state["fail"]):
    done(1)
if args[1:3] == ["marketplace", "add"]:
    state["marketplaces"].append({"openai/codex-plugin-cc": "openai-codex"}.get(args[3], args[3]))
elif args[1] in ("install", "uninstall", "update"):
    ident, scope = args[2], args[args.index("--scope") + 1]
    name, market = ident.split("@")
    here = [p for p in state["installed"] if p["id"] == ident and p["scope"] == scope]
    if args[1] == "install":
        if market not in state["marketplaces"]:
            done(1)
        state["installed"].append({"id": ident, "scope": scope})
    elif not here:
        done(1)
    elif args[1] == "uninstall":
        state["installed"].remove(here[0])
    elif name not in state["published"]:
        done(1)
elif args[1] == "configure":
    state["saved"] = json.load(sys.stdin)
    options = state["options"][args[2]]
    options["unconfigured"] = [k for k in options["unconfigured"] if k not in state["saved"]]
done()
'''


@pytest.fixture
def upgrade(tmp_path):
    published = ["message", "developer", "humanise", "mcp-mikrotik", "mcp-n8n"]
    manifest = tmp_path / "catalogue/.claude-plugin/marketplace.json"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(json.dumps({
        "plugins": [{"name": n} for n in published],
        "renames": {"codex": None, "git-worktrees": None, "humanizer": "humanise"},
    }))
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    fake = bin_dir / "claude"
    fake.write_text(f"#!{sys.executable}\n{FAKE_CLAUDE}")
    fake.chmod(0o755)
    (bin_dir / "jq").symlink_to(shutil.which("jq"))
    state_file = tmp_path / "state.json"
    state = {
        "marketplaces": [MP], "catalogue": str(tmp_path / "catalogue"), "published": published,
        "installed": [], "options": {}, "fail": [], "calls": [], "saved": None,
    }

    def run(*args, env=None, **changes):
        """Apply `changes` to the state, pipe the script into bash as users do, return the result."""
        current = json.loads(state_file.read_text()) if state_file.exists() else state
        current.update(changes, calls=[])
        state_file.write_text(json.dumps(current))
        result = subprocess.run(
            ["/bin/bash", "-s", "--", *args], input=SCRIPT.read_text(), text=True, capture_output=True,
            # No controlling terminal, so the script never waits for an answer.
            start_new_session=True,
            env={"PATH": f"{bin_dir}:/usr/bin:/bin", "HOME": str(tmp_path), "FAKE_STATE": str(state_file), **(env or {})},
        )
        after = json.loads(state_file.read_text())
        result.calls = after["calls"]
        result.saved = after["saved"]
        result.ids = sorted(p["id"] for p in after["installed"])
        return result

    return run


def user(*names):
    return [{"id": f"{n}@{MP}", "scope": "user"} for n in names]


def project(name, path, scope="project"):
    return {"id": f"{name}@{MP}", "scope": scope, "projectPath": path}


def test_replaces_retired_and_updates_kept(upgrade):
    r = upgrade(installed=user("codex", "mcp-fetch", "message"))
    assert r.returncode == 0, r.stderr
    assert r.ids == ["codex@openai-codex", f"message@{MP}"]
    assert f"plugin update message@{MP} --scope user" in r.calls


def test_dry_run_changes_nothing(upgrade):
    r = upgrade("--dry-run", installed=user("codex", "message"))
    assert r.returncode == 0
    assert r.calls == []
    assert f"+ claude plugin uninstall codex@{MP} --scope user" in r.stdout


def test_retired_plugin_stays_until_its_replacement_installs(upgrade):
    r = upgrade(installed=user("codex"), fail=["plugin marketplace add"])
    assert r.returncode == 1
    assert r.ids == [f"codex@{MP}"]
    assert "codex@openai-codex" in r.stdout

    r = upgrade(fail=[])
    assert r.returncode == 0
    assert r.ids == ["codex@openai-codex"]


def test_no_install_names_the_replacement(upgrade):
    r = upgrade("--no-install", installed=user("codex"))
    assert r.ids == []
    assert "claude plugin marketplace add openai/codex-plugin-cc" in r.stdout
    assert "claude plugin install codex@openai-codex" in r.stdout


def test_project_installs_are_printed_per_project(upgrade):
    r = upgrade(installed=[
        project("codex", "/work/one"), project("developer", "/work/one"),
        project("developer", "/work/two words", scope="local"),
    ])
    assert r.returncode == 0
    assert r.calls == [f"plugin marketplace update {MP}"]
    section = r.stdout.split("== Project or local installs")[1].split("\n\n")[0]
    assert section.splitlines()[1:] == [
        "  cd /work/one",
        "    claude plugin marketplace add openai/codex-plugin-cc",
        f"    claude plugin install codex@openai-codex --scope project && claude plugin uninstall codex@{MP} --scope project",
        f"    claude plugin update developer@{MP} --scope project",
        "  cd /work/two\\ words",
        f"    claude plugin update developer@{MP} --scope local",
    ]


def test_names_no_longer_published(upgrade):
    r = upgrade(installed=user("git-worktrees", "humanizer", "message"))
    assert r.returncode == 0, r.stderr
    assert r.calls == [
        f"plugin marketplace update {MP}",
        f"plugin uninstall git-worktrees@{MP} --scope user",
        f"plugin update message@{MP} --scope user",
    ]
    assert "humanizer: now called humanise" in r.stdout


def test_unreadable_catalogue_uninstalls_nothing(upgrade, tmp_path):
    (tmp_path / "catalogue/.claude-plugin/marketplace.json").write_text("{}")
    r = upgrade(installed=user("message"))
    assert r.ids == [f"message@{MP}"]
    assert f"plugin update message@{MP} --scope user" in r.calls


MIKROTIK_KEYS = ["mikrotik_host", "mikrotik_username", "mikrotik_password", "mikrotik_port"]


@pytest.mark.parametrize("unset, saved", [
    (MIKROTIK_KEYS, {"mikrotik_port": "2200"}),
    (["mikrotik_port"], None),
])
def test_router_port_changes_only_where_nothing_is_configured(upgrade, unset, saved):
    schema = {k: {"title": k} for k in MIKROTIK_KEYS}
    schema["mikrotik_port"]["default"] = 22
    options = {"schema": schema, "unconfigured": unset}
    r = upgrade(installed=user("mcp-mikrotik"), options={f"mcp-mikrotik@{MP}": options})
    assert r.returncode == 0, r.stderr
    assert r.saved == saved


@pytest.mark.parametrize("unset, message", [
    (["n8n_security_mode"], "already configured"),
    (["n8n_api_key", "n8n_security_mode"], "still needs n8n_api_key - run"),
])
def test_a_setting_with_a_default_is_not_reported_missing(upgrade, unset, message):
    # `claude plugin configure --json` lists it as unconfigured until the user saves a value.
    schema = {"n8n_api_key": {"title": "API key"}, "n8n_security_mode": {"title": "Address check", "default": "strict"}}
    r = upgrade(installed=user("mcp-n8n"), options={f"mcp-n8n@{MP}": {"schema": schema, "unconfigured": unset}})
    assert r.returncode == 0, r.stderr
    assert f"mcp-n8n: {message}" in r.stdout


def test_saved_key_travels_on_stdin_only(upgrade):
    options = {"schema": {"n8n_api_key": {"title": "API key", "sensitive": True},
                          "n8n_security_mode": {"title": "Address check", "default": "strict"}},
               "unconfigured": ["n8n_api_key", "n8n_security_mode"]}
    r = upgrade(installed=user("mcp-n8n"), options={f"mcp-n8n@{MP}": options}, env={"N8N_API_KEY": "dummy-value"})
    assert r.saved == {"n8n_api_key": "dummy-value"}
    assert "still needs" not in r.stdout
    assert "dummy-value" not in " ".join(r.calls) + r.stdout + r.stderr
