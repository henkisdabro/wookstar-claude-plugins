#!/usr/bin/env python3
"""PreToolUse guard for gtm CLI calls in Bash.

Denies `gtm built-in-variables disable` on gtm 1.5.8 or older (owntag/gtm-cli#18:
it targets the workspace DELETE URL). Asks before `versions publish`, any
`delete`, `workspaces sync` and `--force`. Matches gtm only in command position,
so quoted strings and heredoc bodies are ignored. No network.
"""
import json
import os
import re
import shlex
import subprocess
import sys

FIXED_AFTER = (1, 5, 8)
SEPARATORS = {";", "&&", "||", "|", "&", "(", ")", "|&", ";;"}
WRAPPERS = {"sudo", "env", "command", "exec", "time", "nohup", "nice", "xargs"}
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)(\w+)\1")


def strip_heredocs(text):
    out, lines, i = [], text.split("\n"), 0
    while i < len(lines):
        line = lines[i]
        out.append(line)
        delims = [m.group(2) for m in HEREDOC.finditer(line)]
        i += 1
        for d in delims:
            while i < len(lines) and lines[i].strip() != d:
                i += 1
            i += 1
    return "\n".join(out)


def gtm_calls(command):
    """Yield the argument list of every simple command that runs gtm."""
    text = strip_heredocs(command).replace("\n", " ; ")
    lex = shlex.shlex(text, posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    try:
        tokens = list(lex)
    except ValueError:  # unbalanced quotes: fall back to a plain split
        tokens = text.split()
    current = []
    for tok in tokens + [";"]:
        if tok in SEPARATORS:
            words = current[:]
            while words and (ASSIGNMENT.match(words[0]) or words[0] in WRAPPERS):
                words.pop(0)
            if words and os.path.basename(words[0]) == "gtm":
                yield words[1:]
            current = []
        else:
            current.append(tok)


def installed_version():
    try:
        out = subprocess.run(["gtm", "--version"], capture_output=True, text=True,
                             timeout=5, env={**os.environ, "NO_COLOR": "1"}).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    m = re.search(r"(\d+)\.(\d+)\.(\d+)", out)
    return tuple(int(g) for g in m.groups()) if m else None


def verdict(args):
    if "-h" in args or "--help" in args:
        return None
    words = [a for a in args if not a.startswith("-")]
    resource, sub = (words + ["", ""])[:2]
    if resource in ("built-in-variables", "biv") and sub == "disable":
        v = installed_version()
        if v is None or v <= FIXED_AFTER:
            shown = ".".join(map(str, v)) if v else "unknown"
            return ("deny", f"gtm built-in-variables disable is blocked on gtm {shown}: "
                    "on 1.5.8 and older it targets the workspace DELETE URL "
                    "(owntag/gtm-cli#18). Disable built-in variables in the GTM UI instead.")
    if resource == "versions" and sub == "publish":
        return ("ask", "gtm versions publish changes the live container.")
    if sub == "delete":
        return ("ask", f"gtm {resource} delete removes a GTM resource.")
    if resource == "workspaces" and sub == "sync":
        return ("ask", "gtm workspaces sync merges live changes into the workspace.")
    if "--force" in args or "-f" in args:
        return ("ask", "gtm --force skips the CLI's own confirmation.")
    return None


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    command = (data.get("tool_input") or {}).get("command") or ""
    if "gtm" not in command:
        return
    decision = None
    for args in gtm_calls(command):
        v = verdict(args)
        if v and (decision is None or v[0] == "deny"):
            decision = v
        if decision and decision[0] == "deny":
            break
    if decision:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": decision[0],
            "permissionDecisionReason": decision[1],
        }}))


if __name__ == "__main__":
    main()
