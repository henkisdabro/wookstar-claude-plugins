# GTM CLI (owntag/gtm-cli)

[owntag/gtm-cli](https://github.com/owntag/gtm-cli) is an open-source (MIT) command-line client for the Tag Manager API v2 - a third party, not Google. It covers accounts, containers, workspaces, tags, triggers, variables, folders, environments, versions, user permissions and server-side resources. It prints tables by default; JSON only with `-o json` (see Pitfalls).

**Last Updated**: 2026-11-29 (checked against gtm 1.5.8)

## Install

Check first: `command -v gtm && gtm --version`. If it is missing, show the user the command and let them choose - both write outside the project.

```bash
npm install -g @owntag/gtm-cli        # pin a release in CI: @owntag/gtm-cli@<version>
# or the project's installer (macOS, Linux, WSL):
curl -fsSL https://raw.githubusercontent.com/owntag/gtm-cli/main/install.sh | bash
```

Native Windows is unsupported; use WSL. `gtm upgrade --check` reports a newer release.

## Authenticate

| Situation | Command |
|---|---|
| A person at a terminal | `gtm auth login` - opens a browser for Google sign-in; the user completes it |
| CI, or the organisation's own Google Cloud project and quota | `gtm auth login --service-account <key.json>`, or export `GOOGLE_APPLICATION_CREDENTIALS`. The service account needs access to the GTM container |

`gtm auth status` shows the active method and account. Credentials are stored in `~/.config/gtm-cli/credentials.json`.

## Defaults

`gtm config setup` stores a default account, container and workspace, so later commands need no ID flags. ID flags you do pass (`--account-id` etc.) go after the subcommand: `gtm tags list --account-id <id>`.

## Commands

Every resource follows `gtm <resource> <list|get|create|update|delete>`; `gtm <resource> --help` is the authority on flags.

```bash
gtm accounts list
gtm containers list --account-id <id>
gtm workspaces status                 # pending changes in the workspace
gtm tags list
gtm tags get --tag-id <id>
gtm tags create --name "GA4 - form_submit" --type gaawe --config '<json>'
gtm tags revert --tag-id <id>         # undo an unpublished workspace change
gtm built-in-variables enable --types "pageUrl,pagePath"
gtm gtag-configs list                 # Shared settings of an optimised container (workspace level)
gtm destinations list                 # linked Destinations (container level - takes no workspace ID)
gtm version-headers list               # list versions; `versions` has no list
gtm versions create --name "<name>" --notes "<notes>"
gtm versions publish --version-id <id>
```

The `--config` JSON is the API's resource body, as documented in Google's [Tag Manager API v2 reference](https://developers.google.com/tag-platform/tag-manager/api/v2). Read an existing resource with `get` and copy its shape instead of composing one from memory. Type codes worth knowing: `googtag` (Google tag, parameter `tagId`), `gaawe` (GA4 Event), `html` (Custom HTML), `v` (Data Layer Variable, parameters `name` and `dataLayerVersion`). Which container model the tag list reveals is in [optimised-container.md](optimised-container.md).

## Pitfalls

Issue numbers are [owntag/gtm-cli](https://github.com/owntag/gtm-cli/issues) issues.

- Parsing the default table, or trusting `-o json` stdout to be clean - run `gtm <cmd> -q -o json 2>/dev/null` and parse from the first `{` or `[`: stdout can still open with `Refreshing access token...` or a `✓` line (#8).
- `gtm config set outputFormat json` to make JSON the default - it has no effect (#16); pass `-o json` on every call.
- Grepping piped `--help` output (it carries ANSI codes, so `grep '^\s+-'` matches nothing) or adding `--help --no-color` (exits 2) - set `NO_COLOR=1` before the command instead.
- `gtm versions list` - it does not exist; list with `gtm version-headers list`. `versions` has get, live, create, publish, update, delete, set-latest and undelete only.
- Reading `versions live`, `create` or `publish` as a table (45-420 KB) - use `-o json` and filter with `jq`.
- Taking exit 0 from `versions create`, `versions publish`, `workspaces sync` or `workspaces preview` as success - they exit 0 on compile errors and merge conflicts (#15); read `compilerError`, `syncStatus` and `mergeConflict` from the JSON before the next step.
- Passing only the changed field to `update` - outside tags, triggers and variables (whose `--config` is merged with the existing resource) the body is partial (#14) and drops what you leave out; repeat every field you want kept, e.g. `environments update --name ... --description ...`.
- Running calls in parallel, as `gtm agent guide` advises - run them one at a time: the quota is per Google Cloud project, and `gtm auth login` shares one project between all its users; POSTs are never retried and other retries give up after about 2 s. On `Quota exceeded`, wait 60 s and retry once.
- `gtm built-in-variables disable` on 1.5.8 or older - it calls the workspace's DELETE URL (#18); disable built-in variables in the GTM UI until a fixed release ships. This plugin's hook blocks it.

## Changing a live container

Reads are free. Before `delete`, `versions publish`, `workspaces sync`, `built-in-variables disable`, `user-permissions` changes or anything with `--force`: state the account, container and workspace and what will change, and wait for the user's approval. Work in a named workspace, check `gtm workspaces status`, and publish as a separate, approved step. This plugin's PreToolUse hook asks before `versions publish`, any `delete`, `workspaces sync` and `--force`.
