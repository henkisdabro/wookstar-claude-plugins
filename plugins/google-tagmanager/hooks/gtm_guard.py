#!/usr/bin/env python3
"""PreToolUse guard for gtm CLI calls in Bash.

Denies `gtm built-in-variables disable` on gtm 1.5.8 or older (owntag/gtm-cli#18:
it targets the workspace DELETE URL). Asks before `versions publish`, any
`delete`, `workspaces sync` and `--force`. Matches gtm only where the shell would
run it, so quoted strings and heredoc bodies are ignored. No network.
"""
import json
import os
import re
import subprocess
import sys

FIXED_AFTER = (1, 5, 8)
KEYWORDS = {"if", "then", "elif", "else", "while", "until", "do", "!", "{"}
# Commands that run another command given somewhere in their arguments.
RUNNERS = {"sudo", "doas", "env", "command", "exec", "time", "nohup", "nice", "timeout", "gtimeout",
           "stdbuf", "caffeinate", "xargs", "parallel", "find", "npx", "bunx", "npm", "pnpm", "yarn", "bun"}
SHELLS = {"sh", "bash", "zsh", "dash"}
PACKAGE = re.compile(r"@owntag/gtm-cli(@.*)?$")
ASSIGNMENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*\+?=")
REDIRECT = re.compile(r"&>>?|<<<|<<-?|<>|<&|>>|>&|>\||[<>]")


def parse(text, i=0, close=None):
    """Split shell text into simple commands, those inside $(...) included.

    Returns the commands, each a list of words, and the position after `close`.
    """
    commands, words, heredocs = [], [], []
    word = redirect = None

    def end_word():
        nonlocal word, redirect
        if word is not None:
            if redirect is None:
                words.append(word)
            elif redirect.startswith("<<") and redirect != "<<<":
                heredocs.append(word)
            word = redirect = None

    def end_command():
        nonlocal words, redirect
        end_word()
        redirect = None
        if words:
            commands.append(words)
        words = []

    quoted = False
    while i < len(text):
        c = text[i]
        if c == "\\":
            if text[i + 1:i + 2] != "\n":
                word = (word or "") + text[i + 1:i + 2]
            i += 2
        elif c == '"':
            quoted = not quoted
            word = word or ""
            i += 1
        elif text.startswith("$(", i) or (c == "`" and close != "`"):
            inner, i = parse(text, i + 2, ")") if c == "$" else parse(text, i + 1, "`")
            commands += inner
            word = (word or "") + "$()"
        elif quoted:
            word += c
            i += 1
        elif c == "'":
            end = text.find("'", i + 1)
            end = len(text) if end < 0 else end
            word = (word or "") + text[i + 1:end]
            i = end + 1
        elif c == close:
            end_command()
            return commands, i + 1
        elif c == "#" and word is None:
            end = text.find("\n", i)
            i = len(text) if end < 0 else end
        elif c in " \t\r":
            end_word()
            i += 1
        elif REDIRECT.match(text, i):
            if word is not None and word.isdigit():  # the 2 of 2>file
                word = None
            end_word()
            redirect = REDIRECT.match(text, i).group()
            i += len(redirect)
        elif c == "(" and redirect:  # <(...) is an argument
            inner, i = parse(text, i + 1, ")")
            commands += inner
            redirect = None
        elif c in "\n;|&()":
            end_command()
            i += 1
            if c == "(":
                inner, i = parse(text, i, ")")
                commands += inner
            while c == "\n" and heredocs:
                line, _, _ = text[i:].partition("\n")
                i += len(line) + 1
                if line.strip() == heredocs[0] or i >= len(text):
                    heredocs.pop(0)
        else:
            word = (word or "") + c
            i += 1
    end_command()
    return commands, i


def gtm_calls(command):
    """Yield the argument list of every simple command that runs gtm."""
    for words in parse(command)[0]:
        while words and (ASSIGNMENT.match(words[0]) or words[0] in KEYWORDS):
            words = words[1:]
        runs_another = words and os.path.basename(words[0]) in RUNNERS
        for i, word in enumerate(words if runs_another else words[:1]):
            name, args = os.path.basename(word), words[i + 1:]
            if name == "gtm" or PACKAGE.match(word):
                yield args
            elif name in SHELLS:
                for flag, script in zip(args, args[1:]):
                    if re.match(r"-[a-z]*c$", flag):
                        yield from gtm_calls(script)
            elif name == "eval":
                yield from gtm_calls(" ".join(args))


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
