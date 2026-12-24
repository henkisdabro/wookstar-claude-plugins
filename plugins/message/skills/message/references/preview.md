# Preview: UI, rendering and platform support

How the preview page behaves once a fragment is served: the destination picker, Copy and Open, shortcuts, how tables render per destination, hot reload, and what opens the browser on each platform. `SKILL.md` carries what drafting needs; this file is the detail behind it.

## Preview UI

The preview is one picker of **destinations**, grouped Email / Generic / Messaging / Social, driving one **Copy** and one **Open ↗** button. The preview frame shows exactly what will be pasted for the selected destination: the rendered rich text for Gmail, the mail app and Teams, and the converted text for every markup or plain-text destination. To, CC, BCC and Subject show for the Email group only. A live counter next to Copy shows the destination's length limit where one is known ("about" where the figure is uncertain; X uses its weighted count) and turns red past it; elsewhere it shows the character count. The choice between Gmail and the mail app is remembered in the browser for the next draft; a fragment's `channel` overrides it.

**X Free / Premium.** X has a Free / Premium toggle (remembered in the browser for the next draft; frontmatter `tier:` overrides it). Premium counts one post against 25,000. On Free, a post over 280 becomes a **numbered thread**: one card per post, each ending ` i/n`, each with its own counter and Copy. **C** copies the next post and moves on, so pressing C, pasting, and repeating posts the thread in order; Open opens X with the next post. Bluesky, Threads and Mastodon thread the same way past their limits. Splitting rules: `references/destinations.md` ("X").

Keyboard shortcuts:

- **C / O** - copy / open for the selected destination (in a thread, C copies the next post)
- **B** - open the selected destination's web version in the browser (WhatsApp, Slack, Telegram, Discord, Teams)
- **[ / ]** - previous / next destination (all four arrow keys work on a focused chip)
- **G / T / M / P** - select and copy Gmail / Mail app / WhatsApp / Plain text
- **I** - copy the next image alone, for a destination that takes images in a second paste
- **E / W** - open the mail app / WhatsApp
- **R** - manual reload

**Gmail** copies the Gmail-native HTML (`scripts/transform-gmail.ts`) from an off-screen body, so its payload stays faithful. The **Mail app** copies inline-styled rich text that pastes cleanly into any desktop mail client, not just Outlook. **Teams** copies plain semantic HTML without inline styles (`scripts/transform-teams.ts`), and **iMessage** the mail-app rich text, flattened. All four copy with the Clipboard API's HTML MIME type, so paste into Gmail/Outlook/Thunderbird keeps the formatting in one clean operation. Every other destination copies `text/plain` only, converted by `renderDialect()` in `scripts/client/dialects.js` from the same marked HTML; when the Clipboard API is refused, text copies fall back to a hidden textarea.

**Open ↗ launches the system default apps.** Each Open action POSTs to the preview server's `/open` endpoint, which hands the URL to the OS (see **Platform support**), so compose windows open in the user's real browser or app even when the preview is viewed inside an embedded webview (VS Code / Zed in-app browsers, terminal-app browser panes). Open is offered where a destination has a compose URL or an app link; the endpoint allowlists exactly those (`scripts/open-url.ts`) and answers 502 when no handler could be launched. Slack, Telegram, Discord and Teams have no prefill link, so Open brings the desktop app forward and the message waits on the clipboard.

**Desktop app or web version.** WhatsApp, Slack, Telegram, Discord and Teams also have a web version (the row's `webUrl`). Before opening one of their app links, the server asks the OS whether an app is registered for it - macOS through NSWorkspace, Windows and WSL through `AssocQueryString` in PowerShell, Linux through `xdg-mime` (`handlerProbe()` in `scripts/open-command.ts`). When none is, it opens the web version in the default browser instead, or - with no web version, as for iMessage off a Mac - opens nothing; either way the toast says so. An unknown answer (no probe, a timeout) still tries the app. Answers are cached per scheme and warmed in the background when the server starts, so a click does not wait for the check. Registration is a hint, not proof, so **Open in browser** (**B**) is always offered beside Open as the manual route. With no server to ask (remote mode, a static file), or when the server refuses, the page opens the web version where there is one, and otherwise falls back to in-page `window.open`.

Features: light and dark via `prefers-color-scheme`, live WebSocket hot reload (typically <100 ms; atomic-save editors reload via a 300 ms mtime poll), a tooltip on every control, keyboard focus outlines, works at phone width. When an edit breaks the build, the open tab changes to a red page with the exact message, and back to the preview once the draft is fixed.

## Destinations

| Group | Destinations | Pasted as |
|---|---|---|
| Email | Gmail, Mail app | Gmail-native HTML; inline-styled rich text |
| Messaging | WhatsApp, Slack, Telegram, Discord | each app's own typed markup |
| Messaging | Teams, iMessage | rich text |
| Messaging | Signal, Messenger | plain text (their formatting is menu-only) |
| Social | Reddit | Reddit Markdown |
| Social | X, LinkedIn, Facebook, Instagram, Threads, Bluesky, Mastodon, TikTok, YouTube | plain text |
| Generic | Plain text, Markdown | no markup; clean GFM |

The registry is `DESTINATIONS` in `scripts/client/destinations.js` (one row each: payload, dialect, counter, compose URL, shortcut); adding a destination is one row. What each platform's composer really accepts, its limits and compose links, with sources and the open unknowns: `references/destinations.md`.

## WhatsApp links

WhatsApp has no hyperlinks, so a link cannot sit behind text. In a WhatsApp-bound fragment, put the full `https://` URL on its own line, not `[label](url)`: a descriptive label is copied as `label (url)`, and a label that is the address itself collapses to the URL.

## Email tables

In what Gmail and the mail app copy, a column whose body cells are all numbers is right-aligned and set in a monospaced font with tabular figures, so amounts line up. That covers currency symbols and codes (`$`, `€`, `£`, `AUD`: `€6,000`, `AUD 1,200`), negatives, percentages and `k`/`m` suffixes, and the header is right-aligned but keeps its font. Detection uses the body cells only; empty cells and `-` are skipped, and one text cell keeps the column as text. An explicit `:--` / `:-:` / `--:` alignment on a column always wins, on a text column too. The rest of the table is untouched. **Write negative amounts with a leading minus** (`-1,200`, `-12%`, and the minus before any symbol or code, as in `-AUD 1,200`), never accounting brackets. A bracketed negative in a numeric column is rewritten with a minus anyway (`(1,200)` becomes `-1,200`, `AUD (1,200)` becomes `-AUD 1,200`), while text columns keep their brackets. Teams strips cell styling, so its tables are pasted plain and keep brackets as written. Rules: `scripts/numeric-columns.ts`, `references/formatting-rules.md` ("Tables: numeric columns").

## WhatsApp tables

The **WhatsApp** destination renders a table as a fenced ``` code block with columns padded to equal width, so it reads as an aligned grid in WhatsApp's monospace rendering; Gmail and the mail app keep the real HTML table; Slack, Telegram and Discord use the same grid with their own width budget (`DIALECTS` in `scripts/client/dialects.js`). A table too wide for a small phone (`TABLE_WIDTH_BUDGET` in `scripts/client/text-common.js`) is stacked instead: one block per row, the first cell as a bold title and each other cell as `Header: value`. Keep WhatsApp-bound tables to 2-3 lean columns to keep the grid. Mechanics and limits: `references/whatsapp-formatting.md`.

## Images

`![alt](path)` in the fragment is read at build time and written into the page as a `data:` URI, so the preview and the copy carry the same bytes and the built `.html` stays self-contained (`scripts/images.ts`).

- **Path:** relative to the fragment, absolute, or `~/`; a path with spaces goes in angle brackets, `![alt](<my shot.png>)`. PNG, JPEG and GIF only. A missing file, another format, an unreadable file or a bare space in the path is a build error that names it.
- **Size:** shown at most 600 px wide (the `width` attribute, which Gmail and Outlook keep on paste). An image wider than 1200 px is scaled down to 1200 px, enough for a retina screen, because the page holds each image once per body variant. A GIF is never scaled, as it may be animated.
- **Scaling uses `Bun.Image`**, built into recent Bun. On a Bun without it the original is embedded and the build prints `Warning: <file> is embedded at full size`.
- **Destinations:** Gmail, the mail app, Teams and iMessage paste the image inline. For every other destination Copy carries the text only, and a line above the body has a **Copy image** button per image (`I` copies the next one). It puts that image alone on the clipboard as PNG, for a second paste after the text: Slack, WhatsApp and Telegram take an image only when it is pasted alone.
- **Hosted images** (`https://`) are left as remote links. They get a Copy image button too, which fails with "Copy failed" when the host does not let other pages read the image (no CORS header).
- **Hot reload** watches the fragment only: after replacing an image file, save the fragment again.

## Destination precedence

**Which destination wins**, first match: the preview URL's `?channel=<id>&tier=<t>` (re-points a running server without a restart) > a `serve.ts` flag (`--channel <id>`, `--<id>`, `--tier`) > the fragment's `channel:` / `tier:` > the choice remembered in this browser (Gmail or Mail app, and the X tier) > Gmail. A chip clicked in the tab stays selected across hot reloads until that winning source changes (`resolveSelection()` in `scripts/client/selection.js`).

## Hot reload

Edit the `.fragment.md` file. The running server detects the change (`fs.watch` fast path, plus a 300 ms mtime poll that catches the atomic write+rename saves `fs.watch` silently drops on macOS) and pushes a reload over WebSocket. No manual refresh. Latency from save to visible update: typically under 100 ms, up to ~400 ms for atomic-save editors.

## Env flags

- `MESSAGE_NO_OPEN=1` - skip auto-opening the browser (useful in headless contexts)
- `MESSAGE_REMOTE=1` (or `serve.ts --remote`) - remote mode, below. `MESSAGE_REMOTE=0` silences the remote guess.
- `MESSAGE_TAILSCALE_BIN=/path/to/tailscale` - the Tailscale CLI to use when it is not on PATH (empty: none)
- `MESSAGE_TAILNET=1` - also publish the preview on the tailnet with a foreground `tailscale serve` (`https://<node>.<tailnet>.ts.net:<port>/`, tailnet devices only, gone when the server stops); `MESSAGE_TAILNET=0` skips Tailscale; unset, a remote session only gets a hint (see **Remote sessions** in SKILL.md)

## Remote sessions

The server binds `127.0.0.1` on the machine it runs on, so a browser on another machine reaches it only through a forwarded port. `scripts/remote.ts` decides between two levels:

- **Suspected** - `SSH_CONNECTION` or `SSH_TTY` is set, or it is Linux with no `DISPLAY` / `WAYLAND_DISPLAY` (WSL excluded). Behaviour is unchanged, browser launch included; the server prints a `remote-preview: suspected (...)` note after the URL, with the forwarding command for its port. The guess misses sessions that carry no SSH variables (terminal multiplexer daemons, containers, WSL reached from another machine) - set `MESSAGE_REMOTE=1` there.
- **On** - `MESSAGE_REMOTE=1` or `--remote`. The server launches no browser, `/open` answers 403, and the page opens compose links itself, in the browser showing the preview.

The note is also the `remote` field of `/check-modified`; the hook writes it under the URL in the draft's state file, `.claude/.message-previews/` followed by the fragment's absolute path and `.txt`. When the draft does not build, a `Build error:` line takes the note's place, without a URL when no server is running. The forwarding command binds loopback on both ends and leaves the SSH host as a placeholder, because `SSH_CONNECTION` holds addresses, not the alias or jump host the user connects with. The port is random per server, so the command is per draft.

**Tailnet.** With `MESSAGE_TAILNET=1` and Tailscale running, the server also publishes itself with a foreground `tailscale serve` on the same port, once the local URL is out, and adds a `tailnet: https://<node>.<tailnet>.ts.net:<port>/` line to the note (`tailnet: pending` until Tailscale answers; the hook waits for that). A tailnet needs HTTPS certificates enabled for this; without them the line says so, with the link that enables them. The serve ends with the server. Unset, a remote session where Tailscale runs gets a `tailnet: available` hint instead; `MESSAGE_TAILNET=0` skips Tailscale entirely. A page viewed over the tailnet opens compose links itself, as in remote mode. Logic: `scripts/tailnet.ts`.

**Requests.** The server refuses any request whose `Host` is not `127.0.0.1`, `localhost` or `[::1]` (any port, so a forwarded port that differs still works) or, once published, this node's tailnet name, and `/open` and `/ws` refuse any other `Origin`.

## Platform support

Works on macOS, Linux, WSL2 (Ubuntu), and native Windows. The hook is `auto-serve-fragment.ts` and runs under Bun on all platforms. On Windows, install Git for Windows: without Git Bash, Claude Code runs the hook command in PowerShell, where it fails. When `bun` is neither on PATH nor in `~/.bun/bin` the hook exits silently and nothing is previewed - run the **Fallback** preflight in `SKILL.md`, which prints the install command. Browser opening is handled by `serve.ts` itself (`scripts/open-command.ts`), never through a shell, so a URL's `&` survives: `open` on macOS, `rundll32.exe url.dll,FileProtocolHandler` on Windows, and on WSL2 `wslview` when installed, else `rundll32.exe` from PATH or from the mounted Windows drive (opens the Windows host browser via shared localhost); `xdg-open` elsewhere. On minimal Linux setups without `xdg-open` handlers for `mailto:`/`whatsapp://`, the Open buttons may no-op - use the Copy buttons instead.
