---
name: message
description: Draft and preview emails, replies and messages (Gmail, Outlook, WhatsApp, Slack, Teams, X, LinkedIn and other social posts) with a live browser preview that opens automatically. Use whenever the end product is text the user will send - "draft an email", "reply to", "respond to", "help me answer this email", "draft a response", "write a message I can send", "write a tweet or X thread", "write a LinkedIn post" - including when the request starts with reading or analysing a thread first, and for revising an existing .fragment.md draft or "restart the preview"; write the draft through this skill, never inline in chat. Do NOT use for only reading emails, managing contacts or calendar invitations - use the user's mail, contacts or calendar tooling.
argument-hint: "[--<destination> e.g. --x --linkedin --whatsapp --plain] [--tier premium] [path to existing .fragment.md]"
allowed-tools: Bash, Write, Read, Edit
hooks:
  PostToolUse:
    - matcher: "Write|Edit"
      hooks:
        - type: command
          command: 'B="$(command -v bun || echo "$HOME/.bun/bin/bun")"; [ -x "$B" ] || exit 0; "$B" run "${CLAUDE_PLUGIN_ROOT}/hooks/auto-serve-fragment.ts"'
          timeout: 30
---

# Message Drafts

Fragments are Markdown; the build converts them to each destination's format. The plugin's PostToolUse hook (`hooks/auto-serve-fragment.ts`, on the `Write|Edit` matcher in this file's frontmatter) builds the fragment, starts a Bun preview server and opens the browser whenever a `.fragment.md` is written or edited.

## Flow

1. **Check dates.** If the draft names a date, a weekday or a relative time, resolve it per **Dates** first. Done when every such reference has been confirmed by a `python3` run.
2. **Write the fragment** to the drafts directory (see **File naming**) in ONE Write call, with its destination set (see **Choosing the destination**). The draft lives in the file, not in chat: run the **Pre-preview check** and **Before the first preview** over it, then compose it straight into the Write call. Done when Write returns - the hook has by then built the fragment, started the server and opened the browser, so there is nothing to wait for.
3. **Read the URL** the hook wrote, and the remote note if there is one:
   ```bash
   cat "${CLAUDE_PROJECT_DIR}/.claude/.message-preview-url" 2>/dev/null; cat "${CLAUDE_PROJECT_DIR}/.claude/.message-preview-note" 2>/dev/null; true
   ```
   Done when you hold a URL. No URL with a `Build error:` note means the fragment is wrong: fix what the note names with Edit and re-run this step. No URL and no note means the hook started no server (it is not installed in this session, or bun is missing) - run the **Fallback**.
4. **Reply** with the preview URL and a one-line summary:
   `Draft ready: email to Sam re invoice follow-up → http://127.0.0.1:XXXX`
   Analysis the user asked for goes after that line; the draft body itself stays in the preview. No output after the URL means a local session: add nothing. A `remote-preview:` note means the server is on a machine the user may not be sitting at, and a `tailnet:` line carries a tailnet link - see **Remote sessions**. When the note has a `tailnet: https://...` link, give that link instead of the local one.
5. **After sending.** When the user says a client-facing draft is sent, carry out any follow-up their project defines for sent messages (a comms log, say) straight away, without asking again.

**One server per fragment, started by the hook.** Never run `serve.ts` or `open <url>` yourself while the hook is working - that launches a second server and a second tab.

**Write and Edit only.** Every change to a fragment goes through the Write or Edit tool - several Edits for several substitutions. The hook fires on those tools alone: a heredoc, `sed` or Python write leaves the preview stale and the URL file pointing at a dead port.

**Revision** ("make it shorter", "change the tone"): Read the fragment, apply the change with Edit, re-run step 3, then confirm the change in one line with the URL it printed. The running server hot-reloads the open tab, and the hook restarts it if it had shut down.

**Preview died** ("restart the preview", "preview not working", the URL does not load): run the hook by hand for the fragment - it serves the draft again without changing it - then re-run step 3 and relay the URL:

```bash
printf '{"tool_input":{"file_path":"%s"}}' "/absolute/path/to/name.fragment.md" | bun run "${CLAUDE_PLUGIN_ROOT}/hooks/auto-serve-fragment.ts"
```

The server comes back on the port it had where it can, so a tab left open reconnects and reloads by itself.

**Several drafts at once**: each fragment gets its own server on its own port. A server with no connected tab shuts down after 2 hours idle; writing or editing the fragment starts it again. The URL file holds only the latest draft; the URL of any earlier draft is in `${CLAUDE_PROJECT_DIR}/.claude/.message-previews.json`, a map of absolute fragment path to URL.

## Remote sessions

The server always binds loopback on the machine the agent runs on. Act only when step 3 printed a `remote-preview:` or `tailnet:` note.

**Tailnet** (Tailscale), the easy way to reach a remote preview:

- **`tailnet: https://<node>.<tailnet>.ts.net:<port>/`** - the server is also published on the tailnet (`MESSAGE_TAILNET=1`). Give that link instead of the local URL and skip the SSH command; it opens on any of the user's tailnet devices, phone included, until the server stops.
- **`tailnet: available`** - Tailscale runs here but publishing is off. Give the local URL as below and add one line: set `MESSAGE_TAILNET=1` in the shell profile on this machine and restart the agent to get a tailnet link next time.
- **`tailnet: failed - <reason>`** - say why in one line and fall back to the steps below.

Publishing is opt-in because it makes the draft reachable from every device on the tailnet, which on a shared or company tailnet is more than the user. It is a foreground `tailscale serve` that ends with the server, and starts only after the local URL is out, so the local preview never waits on it. `MESSAGE_TAILNET=0` skips Tailscale entirely; the hint only appears in a remote session. Logic: `scripts/tailnet.ts`.

**SSH forwarding**, without Tailscale:

- **`suspected`** (SSH variables, or Linux with no display): the guess can be wrong, and nothing was changed. Give the URL as usual and add one line: if it does not load, run the note's `ssh -N ... -L` command on your own computer, replacing `<ssh-host>` with the host you connect to, then open the same URL. Remote editors (VS Code, Cursor) forward the port themselves.
- **`on`** (`MESSAGE_REMOTE=1` or `--remote`): no browser was opened, so never say one was. Give the URL and the same command.
- Never guess `<ssh-host>`; only the user knows the alias they connect with.
- If the user cannot forward a port, paste the draft in chat.

## Fallback - if hook is not firing

Run the preflight first. It resolves or installs bun, self-tests the build and prints the exact serve command, or fails with the fix:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/skills/message/scripts/preflight.sh"
```

Then serve with `run_in_background: true`, using the bun path the preflight printed and the absolute path of the fragment. The scripts live in the plugin, not in the project, so always spell out `${CLAUDE_PLUGIN_ROOT}`:

```bash
bun run "${CLAUDE_PLUGIN_ROOT}/skills/message/scripts/serve.ts" "/absolute/path/to/name.fragment.md"
```

The server prints the output HTML path, then the URL, then any remote note; with tailnet on, a `tailnet:` line follows a second or two later. Read the URL from the background task's output. Done when you have relayed the URL (the tailnet one when there is one). Later edits hot-reload. The server stops after 2 hours with no tab open, or when the background task ends; to bring it back, run the same command again - it returns on the same port.

## Choosing the destination

The preview opens on one destination chip. Pick it from the user's intent and **write it into the fragment** - `channel:` (plus `tier:` for X) - because the hook starts the server and passes no flags, so the frontmatter is your lever. For any non-email channel, leave out `to` and `subject`. Writing or changing `channel:` in an existing fragment switches the open tab on its next hot reload.

Skill arguments name the destination directly: `/message --x ...`, `--linkedin`, `--plaintext`. Any destination id or alias works as `--<name>`, and `--tier premium` sets the X tier. Set the matching `channel:` / `tier:`.

| The user says | `channel:` |
|---|---|
| tweet, post on X, thread | `x` (`tier: premium` only if they say they have X Premium) |
| LinkedIn post | `linkedin` |
| text, WhatsApp to ... | `whatsapp` |
| Slack message | `slack` |
| Teams message, Teams chat | `teams` (pastes as rich text) |
| Bluesky, Threads, Mastodon, Reddit post | `bluesky`, `threads`, `mastodon`, `reddit` |
| just the text, plain text, no formatting | `plain` |
| Markdown, for a README or a doc | `markdown` |
| email, reply to, draft an email | none (Gmail), or `mail` when they name Outlook, Apple Mail or their mail app |

Every other id, label, group and alias: `bun run "${CLAUDE_PLUGIN_ROOT}/skills/message/scripts/serve.ts" --list-channels` (`--json` for JSON).

The fragment's `channel:` / `tier:` beat the choice remembered in the browser. A `?channel=<id>&tier=<t>` on the preview URL beats both and re-points a running server without a restart. Full precedence: `references/preview.md` ("Destination precedence").

Write a long X, Bluesky, Threads or Mastodon post as one body: past the destination's limit the preview splits it into a numbered thread, one card per post.

## Fragment format

Markdown with YAML frontmatter.

```markdown
---
to: recipient@example.com
subject: Subject line
cc: optional
bcc: optional
channel: optional - a destination id or alias, e.g. x, slack, linkedin, plaintext
tier: optional - free or premium, for X
---

Body content in Markdown. Supports bold, italic, ~~strikethrough~~, headings, lists, blockquotes, code, tables, links, images. Embed raw HTML where Markdown falls short.
```

- **Required:** `to` and `subject` for email - no `channel`, or `channel: gmail` / `mail`. Every other channel needs neither.
- **Recipient addresses come from the user or a source you read** (the thread, a contact record). When you have none, ask, or write `to: ADDRESS NEEDED` and say so in the reply - a plausible-looking guess gets sent.
- **Extra frontmatter keys** (`status:`, `note:`) are ignored by the build and never render, so drafts can carry their own bookkeeping.
- **Build errors** show in the preview with the exact message, and the fix hot-reloads. Two are by design: an unknown `channel` (the error lists the valid ids), and an em or en dash in the subject or body (house style: use " - ").
- **Line breaks:** a single newline inside a paragraph is a real line break in every lane, so write sign-offs as `Best,` newline `Alex`, and keep each paragraph on one source line - a hard-wrapped paragraph renders with the wraps. A blank line separates paragraphs.
- **Horizontal rules** render poorly in email clients - leave them out.
- **WhatsApp has no hyperlinks.** In a WhatsApp-bound fragment put the full `https://` URL on its own line, not `[label](url)`: a label is copied as `label (url)`.
- **Images:** `![alt](shot.png)` embeds a local PNG, JPEG or GIF; the path is relative to the fragment, absolute, or starts with `~/`. Gmail, the mail app, Teams and iMessage paste it inline. Every other destination takes the text only, and the preview adds a Copy image button per image for a second paste - say so in the reply when the draft is bound for one. A missing file or another format is a build error. An `https://` image stays a remote link, which the recipient's mail client may block.

## Tables

- **Name every header.** A blank header row (`| | |`) renders as a styled header with no labels; where no natural header exists use `Item` / `Amount`, `Field` / `Value` or `Category` / `Notes`.
- **Numeric columns** align themselves: in the email lanes a column whose body cells are all numbers is right-aligned in a monospaced font, unless the column sets an explicit alignment.
- **Negative amounts take a leading minus** (`-1,200`, `-12%`, `-AUD 1,200`), not accounting brackets.
- **WhatsApp-bound tables stay at 2-3 lean columns**, so they render as an aligned grid rather than stacked rows.

## File naming

```
<drafts-dir>/YYYY-MM-DD_recipient_subject.fragment.md
<drafts-dir>/YYYY-MM-DD_recipient_subject.html        # generated
```

`<drafts-dir>` is the drafts directory the project's CLAUDE.md or AGENTS.md names; if it names none, use the default `drafts/` (relative to the project root). The hook fires on any `*.fragment.md` wherever it lives, so any directory works.

## Dates

Verify every date, weekday and relative time ("this Thursday", "next week", "the 15th", "COB Friday", "end of the month") with a `python3` datetime run, anchored to today's date from the environment context - mental arithmetic is not a check.

```bash
python3 -c "import datetime; d=datetime.date(2026,7,17); print(d.strftime('%A %d %B %Y'))"
```

Done when the weekday matches the calendar date, each relative reference resolves to the intended absolute date, and no date is unintentionally in the past. If the check contradicts the draft, fix the fragment and re-verify.

## Structure and tone

1. Lead with the point (request, update, instruction the recipient must act on)
2. Supporting detail (context, logistics)
3. Warm close (gratitude, relational content) just before the sign-off

Write for the recipient, not from your notes:

- **Short by default.** Cut anything the recipient does not need to act or decide. Internal reasoning, file paths and how the work was done stay out.
- **Sound like a person.** Use contractions; vary sentence length; no bold inline headers or bold-lead bullets in an ordinary email; one thank-you, not three.
- **Only what is true for the sender.** Never claim the sender did, read or decided something they did not. Re-check every fact, date, venue and recipient carried over from an earlier message before reusing it.

## Pre-preview check

Run this over every draft and every revision before the Write or Edit, and fix each line that fails.

1. **Every item asked is answered**, and every recipient and open action from the thread is kept.
2. **Only the reader's names for things.** Internal labels, codenames and file names stay out; say what the thing is to the reader.
3. **Only what is built, asked for and agreed.** Unconfirmed points read as pending, or go to the recipient as questions.
4. **Every point sits inside a sentence.** Neat standalone one-liners and aphorisms are folded into the paragraph or cut.
5. **Non-technical readers:** caveats and manual steps first, flowing paragraphs, each technical term paired with a plain word.
6. **Links Gmail accepts.** Dotted macros such as `{{campaign.id}}` and any token ending in a real top-level domain (.id, .name, .io) are reworded - Gmail turns them into links and rejects the whole email.
7. **Length.** Count the words: about 75 for an ordinary reply, under 200 for most emails. A longer draft is cut, or one line in the reply says why it needs the length.

## Before the first preview

1. **Second opinion.** For a high-stakes email - one that prices, declines, pushes back or positions the sender - have a second model or a fresh read-only agent challenge the draft, revise, and say in one line what changed.
2. **Humanise.** If a humanise skill is installed, run it on the draft, and tell it to keep the draft's tables, labels and formatting - left alone it tends to strip them.

## Your defaults

Customise these for the user's context:

- From / reply-to: `your-email@example.com`
- Sign-off: `Best,\n[Your Name]`

## References

- `references/preview.md` - open when the user asks how the preview behaves (destination picker, Copy and Open, keyboard shortcuts, counters, X threads), when a table renders unexpectedly, when an image fails to build or arrives the wrong size, when the browser or an Open button fails on some platform, when running headless (`MESSAGE_NO_OPEN`), or for what remote mode changes (`MESSAGE_REMOTE`).

**Maintainer-only - do NOT load while drafting.** You write Markdown; the build
script's transforms produce all the inline-styled HTML. Loading these mid-draft
will mislead you into hand-writing raw HTML. Open one only to audit or change a
transform or a destination.

- `references/formatting-rules.md` - Gmail native HTML the build transform emits
- `references/outlook-formatting.md` - Outlook element styles and colour palette
- `references/whatsapp-formatting.md` - WhatsApp text conversion and fixed-width table mechanics
- `references/plaintext-formatting.md` - plain-text conversion rules (X and other social posts)
- `references/destinations.md` - every destination: what its composer accepts, limits, compose URLs, sources

## Development

Code lives in `${CLAUDE_PLUGIN_ROOT}/skills/message/scripts/`; first-time setup on any machine is the **Fallback** preflight. Run tests: `cd "${CLAUDE_PLUGIN_ROOT}/skills/message/scripts" && bun run test`. Build-only without serving: `bun run "${CLAUDE_PLUGIN_ROOT}/skills/message/scripts/serve.ts" <fragment> --build-only`.
