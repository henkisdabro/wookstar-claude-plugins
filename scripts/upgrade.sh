#!/usr/bin/env bash
# Bring an existing wookstar-claude-plugins install up to the current release,
# from 6.x or later. See MIGRATION.md.
set -uo pipefail

usage() {
  cat <<'EOF'
Bring a wookstar-claude-plugins install up to the current release, from 6.x or
later. Safe to run again: it only acts on what is still outstanding.

Updates the plugins you keep, installs the official replacement for each
retired one where one exists, uninstalls the retired ones, fills in the
settings that credential plugins ask for (reusing your old shell variables
where it finds them), and lists suggestions for plugins that lost components.
See MIGRATION.md.

Usage: upgrade.sh [--dry-run] [--no-install]
  --dry-run     print what would happen without changing anything
  --no-install  update kept plugins and uninstall retired ones; install and
                configure nothing, and print the replacements' commands

Piped from curl, pass options after `bash -s --`:
  curl -fsSL <url>/upgrade.sh | bash -s -- --dry-run
EOF
}

MP=wookstar-claude-plugins
RETIRED="codex gemini mcp-gemini-bridge mcp-notion mcp-cloudflare mcp-fetch timezone-tools mcp-excalidraw"
is_retired() { case " $RETIRED " in *" $1 "*) return 0 ;; esac; return 1; }
DRY=0
INSTALL=1
for arg in "$@"; do
  case $arg in
    --dry-run) DRY=1 ;;
    --no-install) INSTALL=0 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage >&2; exit 2 ;;
  esac
done

for bin in claude jq; do
  command -v "$bin" >/dev/null || { echo "Needs '$bin' on PATH." >&2; exit 1; }
done

FAILED=0
# Run a state-changing command. stdin comes from /dev/null so nothing can
# swallow the rest of this script when it arrives through `curl | bash`.
run() {
  echo "+ $*"
  [ "$DRY" = 1 ] && return 0
  "$@" </dev/null || { echo "  ! failed: $*" >&2; FAILED=1; return 1; }
}

# Retired plugin -> official replacement (empty: none).
replacement() {
  case $1 in
    codex) echo "codex@openai-codex" ;;
    mcp-notion) echo "notion@claude-plugins-official" ;;
    mcp-cloudflare) echo "cloudflare@claude-plugins-official" ;;
  esac
}

no_replacement_note() {
  case $1 in
    gemini | mcp-gemini-bridge) echo "Gemini CLI stopped serving individual accounts on 2026-06-18 and there is no official Gemini plugin for Claude Code." ;;
    mcp-fetch) echo "the built-in WebFetch tool in Claude Code covers it - nothing to install." ;;
    timezone-tools) echo "current Claude models convert timezones on their own - nothing to install." ;;
    mcp-excalidraw) echo "Claude Code cannot display its diagrams. For claude.ai or the Claude desktop app, add https://mcp.excalidraw.com/mcp there as a custom connector." ;;
  esac
}

# Kept plugin -> official plugins that replace the components it lost.
suggestions() {
  case $1 in
    developer) echo "chrome-devtools-mcp@claude-plugins-official playwright@claude-plugins-official context7@claude-plugins-official firecrawl@claude-plugins-official microsoft-docs@claude-plugins-official example-skills@anthropic-agent-skills" ;;
    documents) echo "document-skills@anthropic-agent-skills" ;;
    shopify-developer) echo "shopify-ai-toolkit@claude-plugins-official" ;;
  esac
}

marketplace_source() {
  case $1 in
    claude-plugins-official) echo "anthropics/claude-plugins-official" ;;
    anthropic-agent-skills) echo "anthropics/skills" ;;
    openai-codex) echo "openai/codex-plugin-cc" ;;
  esac
}

# Shell variable that 6.x read for a userConfig option, if any.
legacy_var() {
  case $1 in
    n8n_api_key) echo N8N_API_KEY ;;
    coingecko_demo_api_key) echo COINGECKO_DEMO_API_KEY ;;
    perplexity_api_key) echo PERPLEXITY_API_KEY ;;
    mikrotik_host) echo MIKROTIK_HOST ;;
    mikrotik_username) echo MIKROTIK_USER ;;
    mikrotik_password) echo MIKROTIK_PASSWORD ;;
    google_oauth_client_id) echo GOOGLE_OAUTH_CLIENT_ID ;;
    google_oauth_client_secret) echo GOOGLE_OAUTH_CLIENT_SECRET ;;
  esac
}

has_marketplace() {
  claude plugin marketplace list --json </dev/null | jq -e --arg n "$1" 'any(.[]; .name == $n)' >/dev/null
}

ensure_marketplace() {
  has_marketplace "$1" || run claude plugin marketplace add "$(marketplace_source "$1")"
}

# jq: the unset options without a default. Claude Code lists one with a default as unconfigured too.
NEEDED='def needed: .schema as $s | .unconfigured | map(select($s[.] | has("default") | not));'

have_tty() { (: </dev/tty) 2>/dev/null; }

if ! claude plugin marketplace list --json </dev/null >/dev/null 2>&1; then
  echo "'claude plugin marketplace list --json' failed - update Claude Code and try again." >&2
  exit 1
fi
if ! has_marketplace "$MP"; then
  echo "The $MP marketplace is not registered here - nothing to migrate."
  exit 0
fi

# Snapshot before refreshing, so nothing the refresh changes hides an install.
installed=$(claude plugin list --json </dev/null)
# "<name><tab><scope><tab><project folder>" for every plugin installed from this marketplace.
ours=$(jq -r --arg mp "$MP" '.[] | select(.id | endswith("@" + $mp)) | "\(.id | split("@")[0])\t\(.scope)\t\(.projectPath // "")"' <<<"$installed")
installs_of() { awk -F'\t' -v n="$1" '$1 == n' <<<"$ours"; }
has_plugin() { awk -v n="$1" '$1 == n { found = 1 } END { exit !found }' <<<"$ours"; }
has_user_plugin() { awk -v n="$1" '$1 == n && $2 == "user" { found = 1 } END { exit !found }' <<<"$ours"; }

echo "== Refreshing the $MP marketplace"
run claude plugin marketplace update "$MP" || true

# What the refreshed catalogue says about a name: "listed", "gone", or the name
# it was renamed to. A catalogue that cannot be read counts as listing everything.
manifest="$(claude plugin marketplace list --json </dev/null | jq -r --arg n "$MP" '.[] | select(.name == $n) | .installLocation // ""')/.claude-plugin/marketplace.json"
in_catalogue() {
  jq -r --arg n "$1" 'if (.plugins | length) == 0 or any(.plugins[]; .name == $n) then "listed" else .renames[$n] // "gone" end' "$manifest" 2>/dev/null || echo listed
}

# Commands to print for project and local installs, as "<project folder><tab><command>".
other_scope=""
other() { other_scope+="$1"$'\t'"$2"$'\n'; }

echo
echo "== Removing retired plugins"
any=0
for name in $RETIRED; do
  has_plugin "$name" || continue
  any=1
  rep=$(replacement "$name")
  [ -z "$rep" ] && echo "  $name: $(no_replacement_note "$name")"
  while IFS=$'\t' read -r _ scope project; do
    uninstall="claude plugin uninstall $name@$MP --scope $scope"
    # The installed copy is the only record that a replacement is owed, so it goes last.
    if [ "$scope" != user ]; then
      if [ -n "$rep" ]; then
        has_marketplace "${rep#*@}" || other "$project" "claude plugin marketplace add $(marketplace_source "${rep#*@}")"
        uninstall="claude plugin install $rep --scope $scope && $uninstall"
      fi
      other "$project" "$uninstall"
    elif [ -z "$rep" ]; then
      run $uninstall
    elif [ "$INSTALL" = 0 ]; then
      echo "  $name: to install its replacement:"
      has_marketplace "${rep#*@}" || echo "    claude plugin marketplace add $(marketplace_source "${rep#*@}")"
      echo "    claude plugin install $rep"
      run $uninstall
    elif jq -e --arg id "$rep" 'any(.[]; .id == $id and .scope == "user")' <<<"$installed" >/dev/null; then
      echo "  $rep already installed"
      run $uninstall
    elif ensure_marketplace "${rep#*@}" && run claude plugin install "$rep" --scope user; then
      run $uninstall
    else
      echo "  $name: kept, because $rep did not install - run this script again to retry"
    fi
  done <<<"$(installs_of "$name")"
done
[ "$any" = 0 ] && echo "  none installed"

echo
echo "== Updating the plugins you keep"
[ "$DRY" = 1 ] && echo "  (a real run refreshes the catalogue first, and uninstalls a plugin that is no longer published)"
any=0
while IFS=$'\t' read -r name scope project; do
  [ -z "$name" ] && continue
  is_retired "$name" && continue
  any=1
  case $(in_catalogue "$name") in
    listed) action=update ;;
    gone)
      action=uninstall
      echo "  $name: no longer published"
      case $name in productivity | marketing | utilities) echo "    README.md, \"Upgrading from v5.x\", says what to install in its place" ;; esac
      ;;
    *)
      echo "  $name: now called $(in_catalogue "$name") - Claude Code moves it over itself"
      continue
      ;;
  esac
  if [ "$scope" = user ]; then
    run claude plugin "$action" "$name@$MP" --scope user
  else
    other "$project" "claude plugin $action $name@$MP --scope $scope"
  fi
done <<<"$ours"
[ "$any" = 0 ] && echo "  none installed"

if [ "$INSTALL" = 1 ]; then
  echo
  echo "== Settings for credential plugins"
  any=0
  for name in mcp-n8n mcp-coingecko mcp-perplexity mcp-mikrotik mcp-google-workspace; do
    has_plugin "$name" || continue
    any=1
    id="$name@$MP"
    if ! has_user_plugin "$name"; then
      while IFS=$'\t' read -r _ _ project; do
        other "$project" "claude plugin configure $id   # after updating it"
      done <<<"$(installs_of "$name")"
      continue
    fi
    info=$(claude plugin configure "$id" --json </dev/null 2>/dev/null) || { echo "  $name: could not read its options - run: claude plugin configure $id"; continue; }
    # Versions from before a plugin took settings declare no options, so an empty schema means the update has not landed.
    if [ "$(jq '(.schema // {}) | length' <<<"$info")" = 0 ]; then
      if [ "$DRY" = 1 ]; then
        echo "  $name: needs settings once updated - a real run asks for them"
      else
        echo "  $name: still on a version without settings - run: claude plugin update $id, then run this script again"
      fi
      continue
    fi
    # Only an install with nothing set comes from 6.x, which always used port 2200. Any other keeps the default, 22.
    missing=$(jq -r "$NEEDED"' (["mikrotik_host", "mikrotik_username", "mikrotik_password", "mikrotik_port"] - .unconfigured == []) as $from6 | needed + if $from6 then ["mikrotik_port"] else [] end | .[]' <<<"$info")
    if [ -z "$missing" ]; then echo "  $name: already configured"; continue; fi
    values='{}'
    for key in $missing; do
      title=$(jq -r --arg k "$key" '.schema[$k].title // $k' <<<"$info")
      sensitive=$(jq -r --arg k "$key" '.schema[$k].sensitive // false' <<<"$info")
      var=$(legacy_var "$key")
      val=""
      if [ -n "$var" ] && [ -n "${!var:-}" ]; then
        val=${!var}
        echo "  $name: $title - using \$$var from your environment"
      elif [ "$key" = mikrotik_port ]; then
        val=2200
        echo "  $name: $title - keeping 2200, the port 6.x always used"
      elif have_tty && [ "$DRY" = 0 ]; then
        if [ "$sensitive" = true ]; then
          read -r -s -p "  $name: $title (blank to skip): " val </dev/tty; echo
        else
          read -r -p "  $name: $title (blank to skip): " val </dev/tty
        fi
      fi
      # The secret travels through the environment and a pipe - never argv or a temp file.
      [ -n "$val" ] && values=$(printf '%s' "$values" | V="$val" jq -c --arg k "$key" '. + {($k): env.V}')
    done
    if [ "$values" = '{}' ]; then
      echo "  $name: still needs $(tr '\n' ' ' <<<"$missing")- run: claude plugin configure $id"
    elif [ "$DRY" = 1 ]; then
      echo "+ claude plugin configure $id --values-stdin   # $(printf '%s' "$values" | jq -r 'keys | join(", ")')"
      left=$(printf '%s' "$values" | jq -r --arg m "$missing" '. as $v | $m | split("\n") | map(select(. as $k | $k != "" and ($v | has($k) | not))) | join(", ")')
      [ -n "$left" ] && echo "  $name: would still need $left"
    else
      echo "+ claude plugin configure $id --values-stdin"
      if printf '%s' "$values" | claude plugin configure "$id" --values-stdin >/dev/null; then
        left=$(claude plugin configure "$id" --json </dev/null 2>/dev/null | jq -r "$NEEDED"' needed | join(", ")')
        [ -n "$left" ] && echo "  $name: still needs $left - run: claude plugin configure $id"
      else
        echo "  ! failed - run: claude plugin configure $id" >&2
        FAILED=1
      fi
    fi
  done
  if has_plugin mcp-alphavantage; then
    any=1
    echo "  mcp-alphavantage: now signs in with OAuth - in Claude Code run /mcp and pick its server"
  fi
  [ "$any" = 0 ] && echo "  none installed"
fi

if [ -n "$other_scope" ]; then
  echo
  echo "== Project or local installs - run these yourself, project by project"
  while IFS= read -r project; do
    if [ -n "$project" ]; then printf '  cd %q\n' "$project"; else echo "  in the project folder:"; fi
    P=$project awk -F'\t' '$1 == ENVIRON["P"] { print "    " $2 }' <<<"${other_scope%$'\n'}"
  done <<<"$(cut -f1 <<<"${other_scope%$'\n'}" | awk '!seen[$0]++')"
fi

echo
echo "== Suggestions for plugins you kept"
any=0
added=""
for name in developer documents shopify-developer; do
  has_plugin "$name" || continue
  any=1
  echo "  $name moved some components to official plugins. Install the ones you use:"
  for s in $(suggestions "$name"); do
    mkt=${s#*@}
    if ! has_marketplace "$mkt" && [[ " $added " != *" $mkt "* ]]; then
      echo "    claude plugin marketplace add $(marketplace_source "$mkt")"
      added+="$mkt "
    fi
    echo "    claude plugin install $s"
  done
done
[ "$any" = 0 ] && echo "  none"

# From 8.1.0 these two plugins bundle no MCP server; the vendor's own is added by hand.
if has_plugin google-analytics || has_plugin google-tagmanager; then
  echo
  echo "== MCP servers no longer bundled (only if you used them)"
  has_plugin google-analytics && echo "  Google Analytics: claude mcp add analytics-mcp --scope user -e GOOGLE_APPLICATION_CREDENTIALS=/path/to/credentials.json -e GOOGLE_CLOUD_PROJECT=your-project-id -- pipx run analytics-mcp"
  has_plugin google-tagmanager && echo "  Tag Manager (Stape): claude mcp add --transport http --scope user gtm https://gtm-mcp.stape.io/mcp   # then /mcp to sign in"
fi

echo
if [ "$FAILED" = 1 ]; then
  echo "Finished with errors - see the lines marked '!' above. MIGRATION.md has the manual steps."
  exit 1
fi
echo "Done. Restart Claude Code to load the changes."
