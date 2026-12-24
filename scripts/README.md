# Scripts

Helper scripts that sit beside the wookstar-claude-plugins marketplace rather than inside it.

## upgrade.sh

Brings an existing install up to the current release, from 6.x or later. [MIGRATION.md](../MIGRATION.md) has the command to run and the steps it takes; `upgrade.sh --help` lists the options.

Users pipe it from `main` into bash, so a push is live at once. Run its tests before you merge a change:

```bash
uv run --no-project --with pytest pytest scripts/tests
```

`upgrade-v7.sh` is the old name, kept as a wrapper so links in earlier release notes still work.
