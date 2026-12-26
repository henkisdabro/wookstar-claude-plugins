# Message Plugin

Message drafts with a live browser preview: rich-text email for Gmail and desktop mail apps, and correctly converted text for WhatsApp, Slack, Telegram, Discord, X, LinkedIn, Bluesky and 13 more destinations.

## Prerequisites

- [Bun](https://bun.sh) runtime, on PATH or in `~/.bun/bin`. Without it the preview hook exits silently (no error on every write) and no preview opens.
- On Windows, [Git for Windows](https://git-scm.com/downloads/win): the hook and the preflight are Bash commands, and Claude Code runs them in PowerShell, where they fail, when Git Bash is missing.

There is nothing else to install: the one dependency (`marked`) ships with the plugin. To check the environment (without bun, it prints the command that installs it):

```bash
bash <skill-dir>/scripts/preflight.sh
```

The skill directory is typically `~/.claude/plugins/cache/wookstar-claude-plugins/message/<version>/skills/message/`. Or ask Claude to run the message preflight.

## Installation

```bash
/plugin install message@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step without adding the marketplace first: `/plugin install message --marketplace henkisdabro/wookstar-claude-plugins`

## Usage

Ask Claude to draft a message:

- "Write an email to John about the project update"
- "Draft a reply to Sarah's proposal"
- "Send a WhatsApp message to the team about the meeting"
- "Email to client@example.com with three pricing options"
- "Write a tweet announcing the release" (an X Free post over 280 characters becomes a numbered thread)
- "Draft a LinkedIn post about the launch"
- "Slack message to the team about the outage"

To edit an existing draft:

- `/message drafts/2026-02-12_john_update.fragment.md`
- "Change the subject line in that email"
- "Fix the typo in the second paragraph"

## Architecture

```
Claude writes                Hook / build script          Output
name.fragment.md   --->      Markdown -> HTML   --->      name.html
(frontmatter + body)         Gmail transform               (self-contained preview
                             Mail-app transform             with a destination
                             Inline client JS               picker + Copy/Open)
                             Inject into shell.html
```

- **Fragment** (`.fragment.md`): Markdown with YAML frontmatter - `to` and `subject` for email, optional `cc`/`bcc`, and optional `channel` (destination id or alias) and `tier` (`free`/`premium`, for X). A non-email `channel` needs no `to` or `subject`. A local image (`![alt](shot.png)`) is embedded in the preview and pasted inline by Gmail, the mail app, Teams and iMessage; other destinations take the text, then the image from a Copy image button, in a second paste
- **Shell** (`templates/shell.html`): Static template with all CSS, JS, and dark-mode chrome
- **Client scripts** (`scripts/client/`): the destination registry (`destinations.js`), one dialect-driven text converter (`dialects.js`, `text-common.js`), length counters (`counter.js`), thread splitting (`thread.js`), images (`images.js`), mail links (`mailto.js`), the clipboard (`clipboard.js`) and destination precedence (`selection.js`), inlined into the output at build time - the built `.html` is fully self-contained
- **Build pipeline** (`scripts/`): TypeScript modules compiled and run by Bun

## What's Included

- **1 skill** - Message drafting with Gmail-native HTML, inline-styled rich text (pastes cleanly into any desktop mail client), and text converted for each messaging and social destination
- **1 shell template** - Light/dark preview with WebSocket hot-reload, a destination picker, length counters, X threads and keyboard shortcuts
- **TypeScript modules** in `scripts/` - `build.ts`, `parse.ts`, `serve.ts`, `cli-args.ts`, `open-url.ts`, `open-command.ts`, `transform-*.ts`, `images.ts`, `numeric-columns.ts`, `remote.ts`, `tailnet.ts`, `types.ts` - plus the client scripts above
- **6 references** - Gmail rendering behaviour, mail-app paste results, WhatsApp and plain-text conversion rules, `preview.md`, and `destinations.md` (what each platform's composer accepts, its limits and compose URLs, with sources)
- **Preflight script** - `scripts/preflight.sh` finds bun (or prints how to install it) and self-tests the build
- **Tests** - `bun run test` in `scripts/`

## Destinations

| Group | Destinations | Pasted as |
|---|---|---|
| Email | Gmail, Mail app | Gmail-native HTML; inline-styled rich text |
| Generic | Plain text, Markdown | no markup; clean GFM |
| Messaging | WhatsApp, Slack, Telegram, Discord | each app's own typed markup |
| Messaging | Teams, iMessage | rich text |
| Messaging | Signal, Messenger | plain text (their formatting is menu-only) |
| Social | Reddit | Reddit Markdown |
| Social | X, LinkedIn, Facebook, Instagram, Threads, Bluesky, Mastodon, TikTok, YouTube | plain text |

**Open ↗** is offered where a compose URL or an app link exists. Gmail, the mail app, WhatsApp (short messages), X, Threads and Bluesky open with the draft or its recipients filled in; Slack, Telegram, Discord, Teams, iMessage and Messenger open for you to paste. A counter beside Copy shows the destination's length limit where one is known (X uses its weighted count) and turns red past it.

**X Free / Premium.** A toggle on X picks the account tier. Premium counts one post against 25,000. On Free, a post over 280 becomes a numbered thread (` 1/3`, ` 2/3` ...), one card per post; `C` copies the next post and moves on. Bluesky, Threads and Mastodon thread the same way past their limits.

### Choosing the destination

The first match wins:

1. the preview URL's `?channel=<id>&tier=<t>` - re-points a running preview without a restart
2. a `serve.ts` flag - `--channel <id>`, a shorthand `--<id or alias>` (`--x`, `--linkedin`, `--plaintext` ...), `--tier premium`
3. the fragment's `channel:` / `tier:` frontmatter
4. the choice remembered in this browser, kept from draft to draft: Gmail or Mail app, and the X tier
5. Gmail

The auto-serve hook passes no flags, so the frontmatter decides for previews it starts. `/message --x ...` and similar skill arguments tell Claude which `channel:` to write. List every id, label, group and alias with:

```bash
bun run <skill-dir>/scripts/serve.ts --list-channels   # --json for JSON
```

Aliases: `email` (gmail); `outlook`, `mail-app`, `rich` (mail); `wa` (whatsapp); `tg` (telegram); `sms` (imessage); `twitter`, `tweet` (x); `bsky` (bluesky); `yt` (youtube); `plaintext`, `text`, `txt` (plain); `md` (markdown). An unknown channel or tier is a build error that lists the valid values.

## Remote sessions

The preview server binds `127.0.0.1` on the machine Claude Code runs on. Used locally, nothing changes. Over SSH, in a container or on another box, your own browser needs the port forwarded:

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:PORT:127.0.0.1:PORT <ssh-host>
```

When the session looks remote (SSH variables, or Linux with no display) the server prints that command with its port and Claude passes it on; VS Code, Cursor and similar remote editors forward the port themselves. Set `MESSAGE_REMOTE=1` on a machine you only ever reach remotely: the server then skips the browser launch there, and Open links open in the browser showing the preview. `MESSAGE_REMOTE=0` silences the note.

With [Tailscale](https://tailscale.com), set `MESSAGE_TAILNET=1` before starting Claude Code and each preview is also published on your tailnet at `https://<node>.<tailnet>.ts.net:<port>/`, which opens on any of your tailnet devices, phone included, until the preview server stops - no port forwarding. It is opt-in because every device on the tailnet can then reach the draft. Unset, a remote session where Tailscale runs gets a one-line hint; `MESSAGE_TAILNET=0` skips Tailscale entirely.

## Preview UI

One destination picker drives one **Copy** and one **Open ↗** button; the preview shows exactly what Copy will paste. To, CC, BCC and Subject show for the Email group only. Keyboard shortcuts:

| Key | Action |
|-----|--------|
| `C` | Copy for the selected destination (in a thread, the next post) |
| `O` | Open the selected destination's compose window |
| `B` | Open the selected destination's web version (WhatsApp, Slack, Telegram, Discord, Teams) |
| `[` / `]` | Previous / next destination (arrow keys on a focused chip) |
| `G` | Select and copy Gmail (rich HTML) |
| `T` | Select and copy Mail app (inline-styled HTML for any desktop mail client) |
| `M` | Select and copy WhatsApp (tables as aligned monospace grids, or stacked per row when too wide for a phone) |
| `P` | Select and copy Plain text (no markup, `text/plain` only) |
| `E` | Open the default mail app (`mailto:` with recipients + subject) |
| `W` | Open WhatsApp |
| `I` | Copy the next image alone, for a destination that takes images in a second paste |
| `R` | Force reload |

Gmail, the mail app, Teams and iMessage copy with the Clipboard API's HTML MIME type - paste into Gmail, Outlook, or Thunderbird preserves full formatting in one clean operation. Every other destination copies `text/plain`, with a hidden-textarea fallback when the Clipboard API is refused. Open buttons POST to the preview server's `/open` endpoint, which launches the URL via the OS default handler - so the right app opens even when the preview is viewed inside an embedded webview. The endpoint accepts only the destinations' compose URL forms (see `scripts/open-url.ts`) and answers 502 when no handler could be launched, so the page falls back to `window.open`.

## Workflow

1. Claude writes a `.fragment.md` to the drafts directory - `drafts/` by default; name a different one in your project's CLAUDE.md or AGENTS.md to override it (the hook fires on any `*.fragment.md`)
2. The PostToolUse hook (`auto-serve-fragment.ts`, runs under Bun) auto-builds and launches the preview server; the server opens the browser once, the instant its port is ready
3. Edits to the fragment hot-reload in under 100 ms via WebSocket (atomic-save editors reload via a 300 ms mtime poll)
4. Pick a destination, then use Copy and Open to paste or send it
5. A server stays alive while a preview tab is connected; with none, it shuts down after 2 hours idle and the next write/edit starts it again on the same port, so a tab left open reconnects

## Platform Support

macOS, Linux, WSL2 (Ubuntu), and native Windows. Browser opening never goes through a shell, so a URL's `&` survives (`scripts/open-command.ts`): `open` on macOS, `rundll32.exe url.dll,FileProtocolHandler` on Windows, and on WSL2 `wslview` when installed, else `rundll32.exe` from PATH or from the mounted Windows drive (opens the Windows host browser via shared localhost); `xdg-open` elsewhere.
