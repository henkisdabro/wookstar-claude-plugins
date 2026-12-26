# wookstar-claude-plugins

A Claude Code plugin marketplace. No build step: every plugin is a directory under `plugins/`, and
it does not exist until it also has an entry in `.claude-plugin/marketplace.json`.

Unit tests sit in `plugins/<name>/tests/` and `scripts/tests/`, and each file names its run command
at the top. message is the exception: `bun run test` in `plugins/message/skills/message/scripts/`.
On every pull request, CI (`.github/workflows/ci.yml`) runs all of them, the validator, a check that
each model-invoked skill has its trigger case, and the personal-info scan below. Run a plugin's
tests yourself after changing the code they cover - above all `scripts/upgrade.sh`, which users pipe
from `main` into bash.

Verify a change with `claude plugin validate .` (no errors or warnings at HEAD), then exercise
it: `/plugin marketplace add .`, `/plugin install <plugin>@wookstar-claude-plugins`, and
`/reload-plugins` to pick up later edits. The validator's Advice block lists any plugin
at the notice stage (see below) as lacking an install line; that is expected, since its README
carries only the uninstall line, and it does not change the verdict.

Bump the plugin's `version` whenever its content changes - that is what busts the install cache for
people who already have it. Bump it in **`plugins/<name>/.claude-plugin/plugin.json`**, which is the
field that decides the installed version, and update the marketplace entry to match. Bumping only
the marketplace entry does nothing: at install time plugin.json wins and the entry version is
silently ignored, so the cache never busts and the change never reaches anyone.
`claude plugin validate .` warns on any pair that drifts. For `description` and `author` it is the
other way round: users see the marketplace entry's, so edit both files there too.

Add a line under `[Unreleased]` in `CHANGELOG.md` in the same commit as the bump.

Retire a plugin in two releases, because updates arrive without release notes and a bare removal
only flips installed copies to `disabled`. First ship a final major version holding nothing but a
`SessionStart` hook whose `systemMessage` names the replacement and the uninstall command, with a
`[RETIRED]` description and a row in `MIGRATION.md`. A later release deletes the directory and entry
and adds `"<name>": null` to the marketplace's top-level `renames`. When a release removes skills
from a plugin that stays, or adds required `userConfig`, give that plugin a startup notice too:
once per version via a marker file in `${CLAUDE_PLUGIN_DATA}`, or for missing settings, while the
`CLAUDE_PLUGIN_OPTION_<KEY>` variables are empty.

## This repo is public

Henrik's real name, email, phone and client paths must never land here. The handle `henkisdabro` and
the throwaway address `whom-wealthy.2z@icloud.com` are the correct stand-ins and already fill every
author block. His global instructions hand you his real name every session, so this is easy to get
wrong by being helpful. The rule covers files, commit messages, issues and pull requests; the author
field of a commit is exempt.

Before committing, expect zero hits from:

```bash
pattern='henrik ?s(o|oe|oi|ö)derlund|[a-z0-9._%+-]+@(henriks[o]derlund|gmail|icloud|outlook)\.[a-z]{2,}'
git ls-files -z | xargs -0 grep -EIin "$pattern" \
  | sed 's/whom-wealthy\.2z@icloud\.com//g' | grep -Ei "$pattern"
```

## MCP credentials

Credentials come from `userConfig` in the plugin's `plugin.json`, referenced in `.mcp.json` as
`${user_config.<key>}` with `"sensitive": true` on secrets. Claude Code prompts at enable time and
keeps secrets in its credential store. Pass keys through `env` or `headers` - an `args` entry shows in `ps`
and a URL query string lands in proxy logs - and use a remote server's own OAuth where it offers one.

## Servers live in the plugin

**MCP servers** live in the plugin's own `.mcp.json` and **LSP servers** in the `lspServers` block of
its `.claude-plugin/plugin.json`. Claude Code loads both from there by default, so the marketplace
entry carries neither `mcpServers`, `lspServers` nor `strict`.

## Skill descriptions are the only trigger surface

The validator does not check them and a bad one fails silently, so keep every new `SKILL.md` to the house
formula: a declarative one-line summary, then `Use when` with 5-10 explicit trigger phrases, then
`Do NOT use for` with the scenarios that should route elsewhere. Both halves matter - the negative
signals are what stop a skill firing on unrelated requests.

Each model-invoked skill has a trigger case under its plugin's `evals/trigger-<skill>/`: a prompt
that should fire the skill and a grader that checks it did. Add one with every new skill, and run
`claude plugin eval plugins/<name>` after changing a description. A run makes real model calls, so
it is not in CI.

## Skills are guardrails, not tutorials

A skill earns its context by changing what a current model does. `google-tagmanager` and
`google-analytics` are the pattern: a glossary of the terms models blur, pitfalls as one line each
(wrong move, then right one), what changed recently enough that training is likely wrong, and links
to the vendor's docs for everything else. Each meaning has one home - the pitfalls that apply to
every task sit in `SKILL.md`, the rest in a reference group read only for that task. Check a fact
against the vendor's own page before writing it, and mark what rests on observation.

## MCP servers are pinned

Every `npx`, `uvx` and `pipx` server in a `.mcp.json` names an exact version, so a new upstream release
reaches users only through a plugin bump. When raising a pin, pick a release at least three days
old and bump the plugin.
