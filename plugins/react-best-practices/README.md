# React Best Practices

Vercel Engineering's React and Next.js performance rules, ranked by impact from async waterfalls and
bundle size down to JavaScript micro-optimisations, plus local corrections to rules whose examples fail
or mislead, and overrides for React Compiler and Next.js 16 caching.

## Installation

```
/plugin install react-best-practices@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install react-best-practices --marketplace henkisdabro/wookstar-claude-plugins`

## Skills

- **react-best-practices** - one rule per file in `rules/`, indexed in `SKILL.md` by category and
  impact. Claude picks it up by itself for React and Next.js work; call `/react-best-practices` to
  start it yourself.

## Layout

```
skills/react-best-practices/
  SKILL.md         steps and rule index (local)
  local-notes.md   corrections, React Compiler and Next.js 16 overrides (local)
  LICENSE.txt      MIT, naming the upstream authors
  rules/           upstream rule files, unchanged
```

Everything under `rules/` is Vercel's and keeps upstream's US spelling. All local changes live in
`SKILL.md` and `local-notes.md`, which the `rsync` below never touches. Correct a faulty rule with a
note in `local-notes.md`, not in the rule file, or the next resync undoes it.

## Upstream

- Source: https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices
- Licence: MIT
- Synced commit: `063bee94c3f4df8453406c830b0a7df0f2860278`
- Synced on: 20261004

Upstream also ships a compiled `REFERENCE.md` (every rule in one file), build tooling, and two
authoring files in `rules/` (`_sections.md`, `_template.md`). None of them is copied: the compiled file
repeats `rules/`, and the rest only serves upstream's build.

### Resync

```bash
git clone --depth 1 https://github.com/vercel-labs/agent-skills.git /tmp/agent-skills
git -C /tmp/agent-skills rev-parse HEAD
rsync -a --delete --exclude '_*' /tmp/agent-skills/skills/react-best-practices/rules/ \
  plugins/react-best-practices/skills/react-best-practices/rules/
git diff --stat -- plugins/react-best-practices
```

Then:

1. Add or remove index lines in `SKILL.md` for new or deleted rules, so every file in `rules/` has
   exactly one. Write each line from the rule file: upstream's Quick Reference does not match every rule.
2. Re-check each rule named in `local-notes.md` still exists, and drop any note upstream now covers.
3. Update the synced commit and date above and the rule count in the repository's root `README.md`, and
   bump the version in `.claude-plugin/plugin.json` and the marketplace entry.
