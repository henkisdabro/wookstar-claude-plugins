#!/usr/bin/env bash
# Preflight / doctor for the `message` skill.
#
# Verifies everything needed to build and serve fragment previews on a fresh
# clone, on macOS or Linux. Run it once on a new machine (or any time the
# preview fails to start), with the command in SKILL.md, section Fallback.
#
# It resolves bun without assuming an install location and runs an end-to-end
# build self-test (the one dependency, marked, is vendored). It installs
# nothing: every problem FAILS LOUDLY with the exact command to fix it, for the
# user to approve. Exit 0 = ready.
set -uo pipefail  # deliberately not -e: we handle each failure with its own message.

# Resolve this script's own directory - no hardcoded paths, works from any cwd.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -t 1 ]; then C_OK=$'\033[32m'; C_ERR=$'\033[31m'; C_RST=$'\033[0m'
else C_OK=''; C_ERR=''; C_RST=''; fi
ok(){   printf '  %s✓%s %s\n' "$C_OK" "$C_RST" "$1"; }
die(){  printf '  %s✗ %s%s\n' "$C_ERR" "$1" "$C_RST" >&2; [ -n "${2:-}" ] && printf '     -> %s\n' "$2" >&2; exit 1; }

echo "message skill preflight  (platform: $(uname -s) $(uname -m))"

# 1. Resolve bun: PATH first, then bun's default install dir.
find_bun(){
  if command -v bun >/dev/null 2>&1; then command -v bun; return 0; fi
  [ -x "$HOME/.bun/bin/bun" ] && { echo "$HOME/.bun/bin/bun"; return 0; }
  return 1
}
BUN="$(find_bun || true)"
[ -n "$BUN" ] || die "bun not found" "Install it, then re-run: curl -fsSL https://bun.sh/install | bash   (Homebrew, npm and Windows: https://bun.sh/docs/installation)"
ok "bun: $BUN ($("$BUN" --version 2>/dev/null || echo '?'))"

# 2. End-to-end self-test: build a throwaway fragment (offline; exercises
#    parse -> transform -> assemble). Proves the pipeline actually runs here.
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FRAG="$TMP/preflight.fragment.md"
printf '%s\n' '---' 'to: test@example.com' 'subject: preflight' '---' '' '# Hello' '' 'Body with **bold** text.' > "$FRAG"
if "$BUN" run "$SCRIPT_DIR/serve.ts" "$FRAG" --build-only >/dev/null 2>"$TMP/err"; then
  ok "build self-test passed"
else
  die "build self-test failed" "$(head -3 "$TMP/err" 2>/dev/null)"
fi

echo
ok "ready. Serve a fragment with:"
printf '     %q run %q %s\n' "$BUN" "$SCRIPT_DIR/serve.ts" '"/absolute/path/to/name.fragment.md"'
