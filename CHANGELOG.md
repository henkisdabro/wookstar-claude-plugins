# Changelog

All notable changes to this marketplace. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each plugin is versioned on its own with [SemVer](https://semver.org/); the marketplace version moves with each release.

## [Unreleased]

## [9.2.0] - 2026-12-28

No action needed beyond the usual update of `humanise`.

### Changed

- `humanise` 4.9.0: checked against Wikipedia's "Signs of AI writing" and the other sources on 2026-12-28. It now catches drafting notes left in comments (pattern 19) and citations that link only to a site's home page (pattern 28), and it passes a note's warning on to you instead of deleting it. Weaker evidence is marked as such, and five sources are added. The count stays at 39 patterns. (#56)

## [9.1.0] - 2026-12-27

No action needed beyond the usual update of `shopify-developer` and `tampermonkey`.

### Changed

- `shopify-developer` 3.2.0: the Liquid, theme and performance references are now short lists of mistakes to avoid, each checked against Shopify's documentation, with links to Shopify for the rest: about 3,800 lines become 170. `liquid-syntax.md`, `liquid-filters.md` and `liquid-objects.md` are merged into `liquid.md`. (#49)
- `tampermonkey` 2.2.0: the references on page patterns, styles and elements, and cookies are now short lists of mistakes to avoid, with links to the documentation: about 1,400 lines become 170. URL changes, integrity hashes, request types and the shared wrong/right examples are each explained in one place. (#49)

### Fixed

- `shopify-developer` 3.2.0: advice that no longer matches Shopify's. `limit` does reduce what a loop over `collection.products` loads, and `paginate` around a fixed product row changes the row on `?page=2`. Stylesheets go above `content_for_header`, because Shopify now streams pages. No example uses the deprecated Helvetica fonts. Claude also knows about the strict Liquid parsing in force since January 2026.
- `tampermonkey` 2.2.0: scripts notice route changes in single-page apps where `urlchange` is missing and the script is isolated from the page. The old fallback patched `history.pushState`, which does nothing there.

## [9.0.0] - 2026-12-27

Fixes in almost every plugin, after a review of the whole marketplace. This is a major release because it deletes `timezone-tools`, retires `mcp-excalidraw` and moves `mcp-n8n` to n8n 3. Most plugins need only the usual update. Check this list for the ones that ask something of you:

| If you | Do this |
|---|---|
| Copied a script template from `google-ads-scripts` or `google-apps-script`, or a slide theme from `quarto-revealjs` | Copy it again. Updating a plugin does not change files you already copied. |
| Sent out single pages made with the `split_pdf.py` script in `documents` | Split them again: the old files could carry other pages of the original, out of sight. |
| Use `mcp-n8n` with an n8n on your own machine or network | Run `/plugin configure mcp-n8n@wookstar-claude-plugins` and set `n8n_security_mode`. |
| Have `timezone-tools` or `mcp-excalidraw` installed | Uninstall it. [MIGRATION.md](MIGRATION.md#to-900-from-8x) has the commands. |
| Use `mcp-n8n` with n8n 2 | Switch to the last server release for n8n 2. The [plugin's README](plugins/mcp-n8n/README.md#n8n-2) says how. |
| Use `mcp-coingecko` | Install [Deno](https://deno.com) if you do not have it. |
| Ran the upgrade script and lost contact with your MikroTik router | Set the port back with `/plugin configure mcp-mikrotik@wookstar-claude-plugins`: the script could change a working 22 to 2200. |

### Added

- `react-best-practices` 1.2.0: corrections for 23 of Vercel's rules whose "Correct" example fails or misleads. Among them: `ssr: false` in a layout breaks the Next.js build, a `useTransition` search can show results for an old query, and `requestIdleCallback` needs a fallback in Safari. The notes also list the lowest React version that five features need.
- `react-best-practices` 1.2.0: a trigger eval, as every other model-invoked skill has. (#24)
- `tutor` 1.1.1: the README shows how to put a button in your Herdr layout that opens the Tutor tab.
- `tutor` 1.1.0: three things in the Herdr panel no longer need the mouse. `?` asks for a hint, `v` folds or unfolds the last verdict, and Enter on the closing screen goes back to your topics.

### Changed

- `documents` 2.1.0: `fill_form.py --validate` makes the same checks as `validate_form.py`, so it also stops on a value that is not among a dropdown's options and on a read-only field. A dropdown that accepts free text takes any value.
- `documents` 2.1.0: a damaged PDF gives exit code 2 from the PDF scripts, as documented, instead of 3. `validate_pdf.py` still gives 4.
- `documents` 2.1.0: when `docparse` is missing, Claude shows you the install command and lets you choose, instead of running it.
- `humanise` 4.8.0: saved voice profiles have moved to the plugin's data folder, so they survive updates. They used to sit inside the installed version's folder, which Claude Code deletes 14 days after an update. The first start after this update copies any that are still there. Uninstalling the plugin deletes the data folder unless you add `--keep-data`.
- `mcp-mikrotik` 2.1.0: the server moves from 0.27.0.0 to 0.40.0.0 and has about 300 tools instead of 220, among them certificates, PPP, VPN clients, ping and traceroute. Many write to the router, so keep reviewing each call.
- `git-github` 1.1.1: `/release` approves only the local steps in advance. Pushing, publishing and undoing now also get Claude Code's own permission prompt.
- `mcp-excalidraw` 2.0.0 is **retired**: Claude Code cannot display its diagrams. The final version only shows an uninstall notice, and no longer starts the server.
- `mcp-n8n` 2.2.0: the server moves from 2.102.0 to 2.108.0 and checks workflows against n8n 3.6. On n8n 3 it no longer refuses valid workflows. A new tool, `n8n_manage_variables`, reads and changes the variables on your instance.
- `mcp-n8n` 2.1.0: the server no longer sends usage data and workflow structures to its author. Upstream has this on by default; the plugin turns it off.
- `mcp-perplexity` 2.1.0: the server moves from 1.3.0 to 1.5.0. A fifth tool, `perplexity_context`, reads the pages at URLs you give it. Like the others, it is billed to your key.
- `message` 4.7.0: the preview hook now runs for **any `*.fragment.md` file Claude writes or edits**, with or without the skill, in resumed sessions too. Before, a resumed session could hand you the link to an older draft.
- `message` 4.7.0: each draft has its own state file under `.claude/.message-previews/`. The old `.message-preview-url`, `.message-preview-note` and `.message-previews.json` are deleted on the first run; if your `.gitignore` names them, add the new folder.
- `message` 4.7.0: a word in angle brackets that is not HTML (`<name>`, `List<String>`), an image path with a bare space, and a `cc` written as a YAML list are build errors that say how to write them. Before, the text, the image or the people in copy went missing without a word.
- `message` 4.7.0: the preflight no longer installs Bun by itself. It prints the command, and Claude asks you first.
- `message` 4.7.0: the preview remembers your choice between Gmail and the mail app, and between X Free and Premium, for the next draft.
- `model-id-upgrade` 1.2.0: "0 hits" means the files were read. A folder that does not exist is an error, unreadable paths are listed with exit code 2, and files that git ignores, such as `.env.local`, are scanned.
- `tutor` 1.1.0: a partly right answer, or one that needed a hint, marks the idea for a recheck, as a wrong answer does. Before, it could still show as retained. A right guess earns no credit, as before, and no longer counts as a miss.
- `react-best-practices` 1.2.1: the skill no longer carries a file filter, which Claude Code ignores for plugin skills.
- `tutor` 1.1.0: a mock test waits until the one under way is finished, and `queue` takes a mock's questions from a file only (`--paper`), which keeps the answer key out of the command.
- `documents` 2.1.1, `ffmpeg` 1.0.4, `media-tools` 1.1.1 and `message` 4.7.1: the skills use Claude Code's normal permission prompt for shell commands. In the default permission mode you see more prompts; choose "don't ask again" for a command you trust.
- Plugins dropped before 8.0.0 (`productivity`, `marketing`, `utilities`, `git-worktrees`, `claudecode`, `ultimate-skill-creator`, `gemini-cli-headless`, `lsp-tailwind`) are removed cleanly instead of showing a "not found in marketplace" error, and `humanizer` becomes `humanise` by itself.

### Fixed

- `developer` 4.0.2: `/containerize` checks the Compose file without printing its credentials.
- `developer` 4.0.2: `/execute-prp` no longer hangs on a watch-mode test. It runs the test once, and lists the manual checks for you at the end.
- `developer` 4.0.2: new PRPs carry the success criteria you agreed to and use your project's own commands, instead of npm scripts and ready-made ticks from the template.
- `developer` 4.0.2: the `fifteen-factor-app` examples work on Spring Boot 4, and its starter files work together: Compose reaches its own database and Redis, CI signs in before it pushes the image, and tracing follows `OTEL_EXPORTER_OTLP_ENDPOINT`.
- `developer` 4.0.2: the uv Dockerfile from `/containerize` stops the build when the image lacks the Python your project needs. It used to build an image that failed at start.
- `documents` 2.1.0: a page split from a PDF no longer carries other pages inside the file, which happened when it had links or buttons to them. If you sent out single pages, split them again. Split form pages also keep their fields.
- `documents` 2.1.0: filling `name` no longer fills `spouse.name` as well, and a name the form does not have is reported instead of counted as written.
- `documents` 2.1.0: flattening locks every field. Fields inside a group, such as `person.name`, could stay editable.
- `documents` 2.1.0: dropdowns that pair a stored value with a label (`US`, "United States") can be validated and filled, and the page shows the label. (#21)
- `documents` 2.1.0: more forms fill correctly: fields that take their type from a group are written, a value that is too long is refused, `null` leaves a field as it is, and you get a warning when the form's font lacks a letter.
- `documents` 2.1.0: merging filled copies of one form keeps every copy's values. The later copies' fields get a prefix such as `copy2.`.
- `documents` 2.1.0: PDFs with AES encryption open, CSV files made on Windows have no doubled line endings, and the OCR and `lit` commands in the instructions run as written.
- `ffmpeg` 1.0.3: converting between MP4, MKV and MOV, or adding subtitles, keeps every audio and subtitle track. Before, a second language was dropped without a word.
- `ffmpeg` 1.0.3: background music no longer halves the volume of the video's own sound, and the fade-out recipes say how to set the time, so longer tracks do not go silent halfway.
- `ffmpeg` 1.0.3: for text and burnt-in subtitles on a Mac, the skill says to install `ffmpeg-full`, because Homebrew's `ffmpeg` is built without those filters.
- `ffmpeg` 1.0.3: slideshows, stacked videos and joined clips accept inputs of different sizes, and Ken Burns clips, storyboards and everyday encodes keep the picture's shape.
- `ffmpeg` 1.0.3: H265 files open in QuickTime and on iOS, AVI files are no longer encoded at the lowest quality, and trims from long files are much faster and just as exact.
- `git-github` 1.1.0: the action check reports an old full pin. `v7.0.0` passed as current when `v7.1.0` was out. (#22)
- `git-github` 1.1.0: branches and tags without a `v` are no longer called missing. `dtolnay/rust-toolchain@stable` is listed for you to confirm, and `1.2.3` style tags are compared like any other version.
- `google-ads-scripts` 1.2.0: the campaign optimiser no longer reports budget changes it did not make. Campaigns on a shared budget are listed as `SKIPPED`, in a dry run as well, and every change shows the old and new amount.
- `google-ads-scripts` 1.2.0: the bid manager keeps to its 25% change per run for bids outside the limits you set. A bid of 40 with a maximum of 10 dropped to 10 in one run; now it goes to 30 first.
- `google-ads-scripts` 1.2.0: the optimiser's `LOW_ROAS_THRESHOLD` comment says what the setting does: below it the campaign is **paused**, not given a smaller budget. If you raised it to trim budgets, check your copy.
- `google-ads-scripts` 1.2.0: the weekend budget and bid reduction examples start as a dry run, converting to micros no longer comes out one short (2.01 gave 2009999), and Claude knows that `AdsApp.mutate` can create campaigns. (#23)
- `google-analytics` 3.1.1: the BigQuery funnel query no longer loses sessions when two steps arrive in one request or a step is repeated. Every step after the first came out too low.
- `google-analytics` 3.1.1: BigQuery session counts leave out events without a client or session ID, which counted as extra sessions. The skill also says that the export can hold events from visitors who denied consent, and how to filter them out.
- `google-analytics` 3.1.1: Claude asks before any change made through the Analytics MCP server too. The skill called that server read-only, but its `--allow-write` option lets it create dimensions, key events and annotations.
- `google-analytics` 3.1.1: cost estimates work on Google's remote BigQuery MCP server without the `bq` command, and the README points to the login that works with the Analytics MCP server.
- `google-analytics` 3.1.1: Google's changes up to 24 December 2026 are covered, two Analytics 360 limits are corrected, and questions about gtag.js or linking BigQuery reach the right skill.
- `google-apps-script` 1.1.2: code for recurring events, document headings and tables, event guests, reminders, starred mail and HTML mail uses methods that exist. The reference listed several that Apps Script does not have.
- `google-apps-script` 1.1.2: the permissions advice covers what a script calls, with a table of which call needs which scope.
- `google-apps-script` 1.1.2: the sheet template reports the right row numbers after a blank row, stops above `MAX_ROWS_TO_PROCESS` instead of dropping the rest, and leaves the spreadsheet unchanged in a dry run.
- `google-apps-script` 1.1.2: the caching, error handling, form and edit trigger examples work as described, and the description no longer lists Slides, which the skill does not cover.
- `google-tagmanager` 3.1.2: the gtm guard recognises more command forms, and asks before a gtm command when `python3` is missing.
- `google-tagmanager` 3.1.1: the glossary says that one Google tag can serve several destinations, and that changing its settings affects all of them.
- `google-tagmanager` 3.1.1: covers Google's November and December 2026 changes: each Google tag becomes a Tag Manager container, unsupported installations are upgraded in January 2027, and web containers have built-in country and region variables.
- `google-tagmanager` 3.1.1: scripts that call the API wait on HTTP 403 with a quota message, as Google documents, not HTTP 429. Consent advice for Custom HTML tags no longer names functions they cannot call.
- `google-analytics` 3.1.1 and `google-tagmanager` 3.1.1: the one-time notice about the removed MCP servers opens with "Upgraded from an earlier version?", so a new user knows it is not for them.
- `humanise` 4.8.0: the worked examples no longer invent facts. Several added a survey, a date or a founder that the original never mentioned.
- `humanise` 4.8.0: the emoji and curly quote examples show emoji and curly quotes again, and the word lists that date a text to a model match Wikipedia's.
- `lsp-css` 1.0.3: Tailwind's `@theme`, `@apply`, `@utility` and `@tailwind` no longer give warnings.
- `lsp-json` 1.2.0: `package.json`, `tsconfig.json` and Wrangler config are checked against their schemas, so you may see errors that were missed before. Comments and trailing commas in `tsconfig.json`, `jsconfig.json`, `devcontainer.json` and `.vscode/*.json` are no longer reported.
- `lsp-yaml` 1.1.3: CloudFormation tags such as `!Ref` and `!Sub` no longer give errors.
- `lsp-bash` 1.0.3, `lsp-css` 1.0.3, `lsp-html` 1.0.3, `lsp-json` 1.2.0 and `lsp-yaml` 1.1.3: the READMEs and descriptions list only what Claude Code uses, so no completions, formatting or Kubernetes detection, and `lsp-html` is described as checking the CSS and JavaScript in a page, not its HTML.
- `mcp-coingecko` 2.0.2: the README says that the plugin needs [Deno](https://deno.com); without it every price request fails. Three settings the server ignored are replaced by one that limits it to read operations.
- `mcp-excalidraw` 1.0.2: the README and description say that diagrams appear in claude.ai and the Claude desktop app, not in Claude Code.
- `mcp-google-workspace` 3.0.1: the server moves from 2.4.0 to 2.10.2, with the same 38 tools. Gmail links open the right account when you are signed in to several, a copied Drive file lands in your My Drive, and calendar times without a time zone convert correctly. The README's command for adding Docs, Sheets and other services passes your Google credentials.
- `mcp-mikrotik` 2.1.0: Claude no longer reports a change as made when the router refused it, changing the DNS servers no longer stops the router answering DNS for your network, and passwords and comments with quotes, `\` or `$` are stored as typed. The README says to use the server only over a trusted network or VPN, and why.
- `mcp-n8n` 2.1.0: works with an n8n on your own machine or network. Set the new `n8n_security_mode` to `moderate` for localhost, or `permissive` for private and Tailscale addresses. Nothing to do if your n8n has a public address.
- `mcp-open-meteo` 1.0.3: README without the repeated sections.
- `mcp-perplexity` 2.1.0: a search no longer fails when one of its results has no date.
- `media-tools` 1.1.0: a YouTube search that fails says so and exits 1. A blocked request or an outdated yt-dlp was reported as "No results found".
- `media-tools` 1.1.0: `--months 12` keeps videos from the oldest days of the period, and results say how many hits they were picked from, since "most viewed" means most viewed among those.
- `media-tools` 1.1.0: captions are found in any language, and one made by a person is preferred to an automatic one. The transcribe skill says that both Whisper engines need ffmpeg.
- `message` 4.7.0: when an edit breaks a draft, Claude is told and the open page shows the error. Before, the old text stayed on screen, ready to copy.
- `message` 4.7.0: two drafts written at the same moment no longer get each other's link, and an edit made while the page loads is no longer missed.
- `message` 4.7.0: code keeps its indentation in Gmail and the mail app, column alignment works there, and lists, tables and headings no longer lose content or show stray asterisks in chat apps.
- `message` 4.7.0: `"Doe, Jane" <jane@example.com>` opens as one recipient, `;` separates recipients, and quotes round a subject are no longer sent.
- `message` 4.7.0: the X counter counts links written without `https://`, and never cuts a link in two.
- `message` 4.7.0: scripts inside a draft's raw HTML no longer run in the preview.
- `message` 4.7.0: on a tailnet without HTTPS you get the link that enables it instead of an address that does not work. On Windows and WSL, Open uses the web version when the desktop app is missing.
- `message` 4.7.0: the preview is easier to use on a phone, by keyboard and with a screen reader.
- `model-id-upgrade` 1.2.0: the scan finds old names it missed, such as an ID at the end of a sentence or "Claude 3.5 Sonnet" in text, and flags made-up forms of the current model.
- `model-id-upgrade` 1.2.0: live code is no longer filed as history because of its name (`historyStore.ts`, `backup_job.py`), and neither are chezmoi dotfiles.
- `model-id-upgrade` 1.2.0: before it changes a Bedrock ID, Claude checks that the new model is offered with the same region prefix, and asks you when it is not.
- `prune-tests` 1.0.10: the README describes what the skill does today: it breaks the code for every deletion, not only for doubtful ones, and it has no lint step.
- `quarto-revealjs` 1.0.2: in both bundled themes, big text no longer runs off the right edge, slides sit in the centre, text stays readable on a slide with the opposite background, and the title slide gets its own size and colours.
- `quarto-revealjs` 1.0.2: Mermaid labels are no longer cut off. They stay on one line; use `<br/>` to break a long one.
- `quarto-revealjs` 1.0.2: the technical-talk template no longer prints the diagram's source on the slide, and its code walkthrough highlights the right lines.
- `quarto-revealjs` 1.0.2: corrected guidance on showing and wrapping code, positioned images, backgrounds, slide number formats and the blackout key. Every block in the YAML options reference now renders when pasted.
- `react-best-practices` 1.2.0: the local notes are read in every React project, not only with Next.js or React Compiler, and React Compiler is recognised in current Vite projects.
- `react-best-practices` 1.2.0: `'use cache: private'` is no longer suggested in place of a cache shared across requests.
- `react-best-practices` 1.2.0: reviews rank a finding by the rule's own impact level, so a server action without authentication is reported as CRITICAL.
- `shopify-developer` 3.1.1: Liquid comments in the examples no longer show up on your storefront. They used `{# ... #}`, which Liquid prints as text; they now use `{% # ... %}`. If you pasted an example into a theme, check it for these.
- `shopify-developer` 3.1.1: the App Store checklist covers expiring offline access tokens. Public apps without them are delisted on 1 January 2027.
- `shopify-developer` 3.1.1: examples that failed or printed nothing now work: pagination, table rows, metaobjects, the page title, the Core Web Vitals script and the hero section.
- `shopify-developer` 3.1.1: filters, object properties and setting types that Shopify does not have are gone, such as the `limit` filter and the `boolean` setting.
- `shopify-developer` 3.1.1: Claude knows that a Liquid loop stops at 50 items, that `paginate` and not `limit` reduces the data loaded, and which header a private Storefront token needs. Theme blocks and section groups are covered.
- `tampermonkey` 2.1.2: the header template has no notes after its values. Violentmonkey, and possibly Tampermonkey, read them as part of the `@match` or `@grant`, so a script copied as shown matched no page.
- `tampermonkey` 2.1.2: TypeScript builds keep the `==UserScript==` header, which esbuild strips from the source.
- `tampermonkey` 2.1.2: auto-fill works on React forms, the panel example works on sites that refuse HTML strings, such as YouTube, and Alt shortcuts work on a Mac.
- `tampermonkey` 2.1.2: request examples no longer hang on an empty reply or a timeout, and cookie and tab examples save and delete in the right place.
- `tampermonkey` 2.1.2: corrected advice on `@match`, `@include`, `@grant none`, version numbers and redirect rules. "Allow User Scripts" is now the first check for a script that does not run.
- `tutor` 1.1.0: recalling an idea the day after a miss, a hint or a guess no longer counts as remembering it for the whole gap, and a wrong answer while going over a mock no longer sets its schedule back.
- `tutor` 1.1.0: a mock question with an impossible or missing answer key is refused before the test, instead of being marked wrong whatever you pick.
- `tutor` 1.1.0: one damaged topic file, such as after a git conflict, no longer stops every other topic. The tutor names the file.
- `tutor` 1.1.0: the panel shows the right question, progress bar, review count and "last practised" day, and a mock you carried on elsewhere keeps its newer answers.
- `tutor` 1.1.0: small grey text in the panel's light theme is easier to read, cards keep their edge with long names and with Chinese or Japanese text, and the figure on a printable sheet can be read on a phone.
- `typst` 1.0.2: reference examples that failed to compile now work on Typst 0.15.1, among them counters and `target()`, outline leader dots, amounts and numbers in tables, and the B and C paper sizes.
- `typst` 1.0.2: examples that compiled but gave the wrong result are right: equations restart in each section, a running header names the chapter its page belongs to, and a restyled heading stays apart from the next paragraph.
- `typst` 1.0.2: alt text goes on the image instead of the figure, so it is no longer lost in HTML export. The skill also says what a PDF/UA export does not check, such as whether a language is set.
- Upgrade script: a retired plugin is uninstalled only after its official replacement is installed. If the install fails, run the script again and it retries.
- Upgrade script: it no longer changes a working `mcp-mikrotik` from port 22 to 2200.
- Upgrade script: plugins that are no longer published are uninstalled instead of failing on every run, and commands for project and local installs are listed per project, with the folder to run them in.
- README and `MIGRATION.md`: the prerequisites name everything a plugin needs, committed team settings are described as adding the marketplace but not installing the plugins, and steps that 8.1.0 made unnecessary are gone.

### Removed

- `timezone-tools`, retired in 8.0.0. Current Claude models convert timezones on their own.
- `google-ads-scripts` 1.2.0: `TARGET_ROAS` is gone from the bid manager, because it never changed a bid. `HIGH_ROAS_THRESHOLD` and `LOW_ROAS_THRESHOLD` decide, and the report email prints them.

## [8.3.1] - 2026-12-23

No action needed. Update `tutor` to pick up the fixes: `claude plugin marketplace update wookstar-claude-plugins`, then `claude plugin update tutor@wookstar-claude-plugins`, and restart Claude Code.

### Fixed

- `tutor` 1.0.1: setting up a skill or saving an idea for review no longer shows the learner what a later question asks. `skill` and `item` now start with a line written to the learner (`--gist`), as `note` and `path` do, and the rest stays out of sight.
- `tutor` 1.0.1: web searches and skill names no longer give away the answer to a starting question. Starting a topic tells Claude to search with the topic's own words and a source's name only, and a skill is named after the question it settles.
- `tutor` 1.0.1: fewer red "Exit code 2" lines. `skill` accepts an id Claude makes up and numbers the skill itself, and the instructions spell out the `lesson`, `skill` and `item` commands in full and say how skills and items are numbered.
- `tutor` 1.0.1: the starting questions are not skipped after a declined web search. Opening a new topic says they come next.
- `tutor` 1.0.1: before it reads any page, Claude says what to do if you decline one: type "go on". Claude Code stops and waits after a decline, and nothing on screen said so.
- `tutor` 1.0.1: after "remove the panel", a later command no longer brings `~/.local/state/tutor` back. The tutor keeps no lock files any more.

## [8.3.0] - 2026-12-23

New plugin: **`tutor`** teaches you a topic over days and weeks, and brings each idea back until it holds.

It is my opinionated take on how Claude should teach. It combines what I liked best in three projects:

- [`socratic-tutor`](https://github.com/janestreet/agent_skills) by Jane Street: questions that make you predict and explain, and strict grading
- [`teach`](https://github.com/mattpocock/skills) by Matt Pocock: your mission first, and lessons from trusted sources before any question
- [LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist, for ideas only: predict, learn one step, use it, with a repair for each kind of miss

What it adds: a script keeps the dates, credit and review schedule, so they do not drift; an idea counts as retained only once you have recalled it without help on two later days; you say how sure you are, so a lucky guess is not taken for knowledge; and exams get timed mock papers marked against their own pass rule. [Where it comes from](https://github.com/henkisdabro/wookstar-claude-plugins/blob/main/plugins/tutor/README.md#where-it-comes-from) has the full comparison, and says when one of the three suits you better.

**To get it**, if you already use this marketplace:

1. In your terminal: `claude plugin marketplace update wookstar-claude-plugins`, then `claude plugin install tutor@wookstar-claude-plugins`.
2. Add the settings from [step 2 of its README](https://github.com/henkisdabro/wookstar-claude-plugins/blob/main/plugins/tutor/README.md#two-minute-start). They keep the answers off your screen and stop most permission prompts.
3. Restart Claude Code and say "Teach me how tides work".

That is all: it runs in the terminal you already use, and needs only Python 3.9 or later on macOS or Linux.

**If you already use [Herdr](https://herdr.dev)**, the tutor can also show lessons and questions in a panel beside Claude. Start Claude Code in a Herdr terminal, and Claude offers it once. If you don't use Herdr, you miss nothing you need. [More about the panel](https://github.com/henkisdabro/wookstar-claude-plugins/blob/main/plugins/tutor/README.md#if-you-already-use-herdr).

Nothing to do for your existing plugins - update as usual.

### Added

- `tutor` 1.0.0: a new plugin that teaches a topic across sessions. Claude teaches a step before it asks about it, grades the reasoning rather than the answer, gives the smallest hint first, repairs each kind of miss in its own way, and brings every idea back on a growing schedule until it holds. Multiple-choice exams get timed mock tests against a pass rule you set. Topics are plain files in `~/tutor`. It works in any terminal; inside the [Herdr](https://herdr.dev) desktop app it can also show lessons and questions in a panel beside Claude, which it offers once and installs only if you say yes. Needs Python 3.9 or later on macOS or Linux. claude.ai and Cowork do not install it, because it ships a command in `bin/`.
- `message` 4.6.0: a check before every preview (each point answered, plain words, links Gmail accepts, a word count), a second opinion on a high-stakes email, and the `humanise` skill run before the first preview. The skill also triggers on replies that start from reading a thread, and links meant for WhatsApp go on their own line.
- `google-tagmanager` 3.1.0: a hook asks before risky `gtm` CLI commands (publishing a version, any delete, a workspace sync, `--force`) and blocks `gtm built-in-variables disable` on `gtm` 1.5.8 and older, where it is broken. The CLI reference drops two claims `gtm` contradicts and gains a list of pitfalls.
- `google-analytics` 3.1.0: an Attribution pitfall group (session-scoped traffic dimensions are always last non-direct click; only the unprefixed dimensions follow the attribution model, and only for key events), custom definition limits the Admin API enforces, how to read an Admin API method's scopes, and a note that `ga reports run` caps rows unless `--limit` is set.
- `message` 4.5.0: a draft can carry images. `![alt](shot.png)` shows in the preview where it sits in the text, and Copy for Gmail, the mail app, Teams or iMessage pastes it inline (Gmail and Outlook on the web store it as an inline attachment; Apple Mail, Outlook for Mac, Teams and Messages show it too). Every other destination takes the text only, and the preview adds a Copy image button per image (shortcut I) that puts the image alone on the clipboard for a second paste - the way Slack, WhatsApp and Telegram accept one. A missing file or a format other than PNG, JPEG or GIF is a build error instead of a broken image, and a screenshot wider than 1200 px is scaled down. Before this, an image built without error into a link no mail client could load.

### Fixed

- `prune-tests` 1.0.9: fewer wrong deletions. Table-driven cases count as one only when a break shows their values are interchangeable, a test added by a bug fix is always a close call, and a case that must not match counts as a boundary. The self-check no longer asks the impossible of a test that never guarded anything.
- `google-analytics` 3.0.2: the reference no longer says every `ga` write has `--dry-run`. Where the flag is missing, Claude shows the command and its payload for approval instead.
- `message` 4.4.4: when a draft fails to build, the hook writes the `Build error:` line to `.claude/.message-preview-note`, so Claude fixes the fragment instead of falling back without knowing why, and it deletes its temporary log files.
- `message` 4.4.3: the Copy button no longer reads "undefined" after two copies within a second and a half (C twice, or Copy then Open). Switching destination while "Copied" shows now restores the new destination's label, and in a thread the button moves on to the next post instead of going back to the one just copied.
- `humanise` 4.7.2: text the user wrote, or whose layout they asked for, keeps its bold, labelled bullets, headings and tables. Patterns 14, 15 and 25 change only its wording there.
- `message` 4.4.1: Teams gets its own rich text. Quotes keep their bar, a code block pastes as one block instead of a chip per line, and lists and tables no longer sit behind a double blank line - Teams adds that gap itself.
- `message` 4.4.2: strikethrough survives a paste into Outlook on the web. Its default "merge format" paste drops strikethrough unless the paste comes from Word desktop, so the mail-app copy of a draft with a strikethrough is marked as a Word document. Other drafts are copied as before, because that path loosens list spacing there.
- `message` 4.4.1: in the mail app and Outlook on the web, a bullet list followed by a numbered list gets its blank line, code blocks keep their mono font on every line and start each line at the same indent, and strikethrough is plain `<s>`.
- `message` 4.4.1: on macOS the tailnet publish calls Tailscale.app's own binary, so stopping a preview no longer leaves an orphaned `tailscale serve` holding its port. A publish refused because two previews started at once, or because a crashed preview left its listener behind, now recovers.

- `message` 4.4.0: rich text for the mail app, Outlook and Teams now puts exactly one blank line before and after blockquotes and code blocks, and between a list and a table; code blocks lost a doubled bottom gap and a trailing blank line.
- `message` 4.4.0: a preview server that idles out comes back on the same port when the draft is next edited, so a tab left open reconnects and reloads by itself instead of pointing at a dead URL. The idle shutdown moved from 30 minutes to 2 hours (an open tab still keeps the server up indefinitely).
- `message` 4.4.0: the hook no longer relays a dead URL - a failed serve clears the URL file, a build error ends the wait at once instead of after 10 seconds, and a port that now serves another draft is not mistaken for this one's.
- `message` 4.4.0: `marked` ships with the plugin, so there is no `bun install` on first use: no network, proxy or writable plugin cache needed. The hook also finds bun in `~/.bun/bin` when it is not on PATH.

### Changed

- `humanise` 4.7.1: patterns brought up to date with Wikipedia's "Signs of AI writing" and its sources as of 7 December 2026.
- `message` 4.4.0: SKILL.md reads the URL without a spurious exit 1, routes every fragment change through Write or Edit, gives a recipe for a dead preview and a Teams row, says where recipient addresses may come from, and adds brevity and plain-voice defaults to Structure and tone.

## [8.2.0] - 2026-11-18

New plugin: **`prune-tests`** finds and removes the tests in a suite that guard no behaviour. Install it with `/plugin install prune-tests@wookstar-claude-plugins` and run `/prune-tests:prune-tests [path]`. Nothing to do for existing plugins - update as usual.

### Added

- `prune-tests` 1.0.8: a user-invoked skill that removes tests guarding no behaviour - tests of removed code, skipped and never-run tests, tests that cannot fail, tautological and implementation-coupled assertions, and copies of another test - and rewrites the ones that cover real behaviour. It runs the suite before and after, and settles each close call by breaking the code once rather than by reading it: a break must reach the doubted test's own input and turn it red alone. Before the prune is done it self-checks every deletion against the pruned tree and restores any test whose break leaves the suite green, then reports a ledger of every deletion, rewrite and restore. A break that would remove a guard in front of an unstubbed client is skipped, so the check never reaches live services. Changes are left uncommitted for review. Built on caldoai's `/prune-tests`.
- `message` 4.3.0: previews can be published on your Tailscale tailnet. With `MESSAGE_TAILNET=1`, each preview server also runs a foreground `tailscale serve` and Claude hands over a `https://<node>.<tailnet>.ts.net:<port>/` link that opens on any tailnet device, phone included, with no port forwarding. Opt-in, because every device on the tailnet can then reach the draft; unset, a remote session where Tailscale runs gets a one-line hint, and `MESSAGE_TAILNET=0` skips Tailscale. The server accepts the node's tailnet name as a `Host` only once published.

### Fixed

- `google-analytics` 3.0.1: the 3.0.0 startup notice failed with a `SessionStart` hook error instead of showing, because an apostrophe in its text broke the shell quoting.

## [8.1.0] - 2026-11-13

Upgrading from 8.0.x: nothing to do unless you used the MCP server that came with `google-analytics` or `google-tagmanager` - then add it yourself with one `claude mcp add` command. See [MIGRATION.md](./MIGRATION.md#to-810-from-80x).

### Changed

- `google-analytics` 3.0.0 and `google-tagmanager` 3.0.0: **breaking** - they no longer bundle an MCP server. The skills use the `ga` and `gtm` command-line tools, or Google's and Stape's own MCP servers when the user has added them. Both servers are other people's products with their own install guides; the plugins now point to those guides and give the one command for Claude Code. `google-analytics` no longer asks for credentials or shows a "needs settings" notice.
- When a task needs a real container or live data and the session has neither tool, the skill lays out the two options and their trade-offs, installs the one the user picks, and says which steps are the user's (`references/tool-setup.md` in each skill).
- `scripts/upgrade.sh` no longer configures `google-analytics`, and prints the command for adding each server by hand.

## [8.0.1] - 2026-11-13

No action needed. Update `model-id-upgrade` to pick up the changes.

### Added

- `model-id-upgrade` 1.1.0:
  - The scanner flags **made-up or malformed model IDs** and says why - a date on a dateless (4.6+) model, a snapshot date that never shipped, the wrong name order for 3.x versus 4+, a dotted API ID, a `-v1` suffix on a 4.6+ Bedrock ID. The TSV gains a fifth column with the reason.
  - The skill looks up the deprecations and pricing pages, lists callers of a model near retirement first, and quotes the new model's rates in the report.
  - For runtime code it reads the new model's migration guide and fixes the call in the same commit.

### Fixed

- `model-id-upgrade`: the scanner no longer reports the current model's gateway form (`anthropic/claude-sonnet-5.5`), regex-escaped prose, or an ID truncated at a template variable.

## [8.0.0] - 2026-11-13

This is a major release (8.0.0): it deletes plugins, retires one and changes how `google-analytics` takes credentials.

**Upgrading from 7.x - four things to check:**

1. `google-analytics` 2.0.0 takes its credentials file and Google Cloud project ID from plugin configuration. Run `claude plugin configure google-analytics@wookstar-claude-plugins`; until you do, its MCP server stays off and a startup notice reminds you.
2. `timezone-tools` is retired. Run `claude plugin uninstall timezone-tools@wookstar-claude-plugins`; nothing replaces it.
3. `mcp-google-workspace` 3.0.0 loads Gmail, Drive and Calendar only. If you used its Docs, Sheets or other tools, add the server yourself with those services - see its README.
4. `codex`, `gemini`, `mcp-gemini-bridge`, `mcp-notion`, `mcp-cloudflare` and `mcp-fetch`, retired in 7.0.0, are deleted. Uninstall any still installed.

`scripts/upgrade.sh` does the first two and the last, and updates the plugins you keep; it replaces `scripts/upgrade-v7.sh`, which still works. Step-by-step notes, and what changes without action, are in [MIGRATION.md](./MIGRATION.md#to-800-from-7x).

### Added

- `message` 4.1.0: **remote awareness for the preview.** Local use is unchanged. When the session looks remote (SSH variables, or Linux with no display) the server adds a note with the port-forwarding command and the skill relays it. `MESSAGE_REMOTE=1` or `--remote` turns on remote mode: no browser launch on the remote machine, and Open links open in the browser showing the preview. `MESSAGE_REMOTE=0` silences the note.
- `google-tagmanager` 2.0.0: covers the **optimised container** launched on 2026-10-12 - Destination tags, Shared settings, External account links, telling legacy from optimised from mixed, a checklist for the migration wizard - and the 2026 head-only install snippet (`references/optimised-container.md`).
- `google-tagmanager` 2.0.0: the skill can install and drive [owntag/gtm-cli](https://github.com/owntag/gtm-cli) as an alternative to the bundled Stape MCP server, for scripting, CI and service-account access (`references/cli.md`).
- `google-analytics` 2.0.0: covers **Data Manager** - the Analytics Admin page in open beta since 2026-11-06, and the Data Manager API as a route for sending events (`references/data-manager.md`).
- `google-analytics` 2.0.0: the skill can install and drive [google-analytics-cli](https://github.com/daidalytics/google-analytics-cli) (`ga`) for GA4 configuration changes, which the bundled read-only MCP server cannot make (`references/cli.md`).
- A trigger eval per model-invoked skill under each plugin's `evals/` (22 cases), run with `claude plugin eval plugins/<name>`.
- CI on every pull request: `claude plugin validate`, the personal-info scan and the `message` tests.
- `scripts/upgrade.sh`: one upgrade script for every earlier version. It uninstalls retired plugins, updates the rest and fills in prompted settings from your old shell variables.
- README: prerequisites per plugin, example prompts, the one-step `--marketplace` install, and an upgrade section saying what each release asks of you.
- MIGRATION.md: a section per release, and how retirement works.
- MCP plugin READMEs say what each server can do, counted from its real tool list, which tools write, and what to try. Every plugin README gives the one-step install line.

### Changed

- `google-analytics` 2.0.0: **breaking** - the Analytics MCP server takes its credentials file and Google Cloud project ID from plugin configuration; `GOOGLE_APPLICATION_CREDENTIALS` and `GOOGLE_CLOUD_PROJECT` are no longer read from the shell. A startup notice reminds you until they are set. The server is pinned to `analytics-mcp` 1.1.0.
- `google-analytics` 2.0.0: **rebuilt as guardrails, not a tutorial** - 5,800 lines of reference cut to about 700. The fourteen tutorial reference files are gone; in their place are a glossary, a table of where numbers come from and why reports, Explorations, the Data API and BigQuery disagree, the collection routes, one limits table, a pitfalls list grouped by task, what changed in 2025-2026, and links to Google's docs. Corrections along the way: event-name, item and data-stream limits; the renamed Admin sections; the attribution models removed in 2023; what a data deletion request removes; the Measurement Protocol consent payload; the Consent Mode v2 dates.
- `google-tagmanager` 2.0.0: **rebuilt as guardrails, not a tutorial** - 4,500 lines of reference cut to about 550. The ten tutorial reference files are gone; in their place are a glossary of the overloaded terms, the three JavaScript environments side by side with the regex dialect, a pitfalls list grouped by task, and a table of links to Google's docs. Every statement was checked against Google's documentation; what rests on field observation is marked. Corrections along the way: web-container regex is not documented as RE2, no container-level tag timeout exists, only the Live environment is built in, Shopify's documented route is a custom pixel, and regex is described per environment - JavaScript regex in web-container triggers, RE2 in server templates and in GA4 reports - where the old text called everything RE2. Custom HTML tags and Custom JavaScript variables are stated as ES5 only; templates accept `const`, `let` and arrow functions.
- `humanise` 4.7.0: 39 patterns (was 34), adding 2025-26 corpus studies of model tells to the Wikipedia source, with new `sources.md` and `voice-and-pulse.md` references. Sources last checked 2026-11-11.
- `model-id-upgrade` 1.0.1: treats a new ID in runtime code as an API migration - it flags call sites whose request parameters newer models reject and points to the migration guide. Mythos is listed as a family.
- MCP servers pinned to exact releases, so upstream updates arrive only with a plugin bump: `mcp-coingecko` 2.0.1, `mcp-n8n` 2.0.1, `mcp-open-meteo` 1.0.2, `mcp-perplexity` 2.0.1, `mcp-mikrotik` 2.0.1.
- `mcp-google-workspace` 3.0.0: **breaking** - loads only the Gmail, Drive and Calendar tools (38) where it used to load every Workspace service (about 120). Docs, Sheets, Slides, Forms, Tasks, Chat, Contacts and Apps Script tools are no longer available through this plugin; its README shows how to add the server yourself with the services you want. Pinned to `workspace-mcp` 2.4.0.
- Marketplace entries no longer repeat `mcpServers`, `lspServers` or `strict`: each plugin's own `.mcp.json` and `plugin.json` are the single source, which Claude Code loads by default (verified on 2.1.323).
- Skills tightened - steps first, a completion criterion per step, reference material behind conditional pointers: `message` 4.1.0 (preview internals moved to `references/preview.md`), `tampermonkey` 2.1.1, `documents` 2.0.1, `ffmpeg` 1.0.2, `developer` 4.0.1, `git-github` 1.0.1, `media-tools` 1.0.1, `quarto-revealjs` 1.0.1.

- Facts in every skill checked against vendor documentation and corrected, and duplicated reference material given a single owner:
  - `shopify-developer` 3.1.0: Hydrogen reference rewritten for the framework-agnostic Hydrogen that went generally available in October 2026, with the earlier API kept under a legacy heading and a migration table; the legacy samples checked against the 2026.4 skeleton and corrected (cart action, SEO `media`, Shop Pay domain, default query caching); Functions limits corrected.
  - `tampermonkey` 2.1.1: `@types/tampermonkey` 5.5.0, Manifest V3 wording, and about 400 lines of duplicated reference consolidated.
  - `quarto-revealjs` 1.0.1: PDF export - fragments print on one page by default, speaker notes use `show-notes: separate-page`.
  - `developer` 4.0.1: Compose `version:` is obsolete and warns; tracing goes over OTLP to Jaeger; pinned library versions updated or generalised; the PRP research reference cut to external research only.
  - `documents` 2.0.1: Ghostscript is no longer required from OCRmyPDF 17.
  - `ffmpeg` 1.0.2: container and codec wording, more GPU encoder names, and one owner each for `-c copy`, seeking and codec flags.
  - `google-ads-scripts` 1.1.1, `google-apps-script` 1.1.1, `typst` 1.0.1: dates and limits confirmed; duplication removed.

### Fixed

- `message`: the preview server answers only requests addressed to a loopback host name, and `/open` and the reload socket refuse another site's `Origin`, so a web page elsewhere can neither read a draft through DNS rebinding nor trigger an Open.
- README listed `/plugin update <name>`, which is not a session command.
- `google-analytics` `bigquery` and `quarto-revealjs`: a `$` before a digit in `SKILL.md`, which the skill loader replaced with a positional argument when the skill was invoked with arguments.
- `message`: the hook matcher no longer names the legacy `MultiEdit` tool, and the documented test command now matches `package.json`.
- `git-github`: `/release` uses the documented `Bash(git *)` permission form.
- `tampermonkey`: the skill may run `npm`, `pnpm`, `npx` and `node`, which its TypeScript reference tells it to use.

### Removed

- `scripts/install-claude-plugins.sh`, a personal machine-setup script that read like an official installer. Install plugins with `/plugin install`, and upgrade with `scripts/upgrade.sh`.
- The tutorial reference files in `google-tagmanager` and `google-analytics`, replaced by the glossary, pitfalls and links to Google's docs described above.
- `timezone-tools` 2.0.0 is **retired**: current Claude models convert timezones on their own. The final version only shows an uninstall notice.
- `codex`, `gemini`, `mcp-gemini-bridge`, `mcp-notion`, `mcp-cloudflare` and `mcp-fetch`, retired in 7.0.0, are deleted and mapped to `null` in the marketplace `renames`.

## [7.1.0] - 2026-11-13

Upgrading `message` to 4.0.0: its preview is now a destination picker titled Paste Ready, and new drafts go to `drafts/` unless your project's CLAUDE.md or AGENTS.md names a drafts directory. Fragments and every old shortcut keep working.

### Added

- `message` 4.0.0:
  - **22 destinations** in one picker - Email (Gmail, Mail app), Generic (Plain text, Markdown), Messaging (WhatsApp, Slack, Telegram, Discord, Teams, Signal, iMessage, Messenger) and Social (X, LinkedIn, Facebook, Instagram, Threads, Bluesky, Mastodon, Reddit, TikTok, YouTube) - driving one Copy and one Open button. The preview shows exactly what will be pasted, converted to each app's own markup by one dialect-driven converter. Research, limits and sources in `references/destinations.md`.
  - A length counter per destination (X uses its weighted count), red past the limit.
  - X Free / Premium toggle. On Free, a post over 280 becomes a numbered thread (` 1/3` ...) with one card per post; `C` copies the next post. Bluesky, Threads and Mastodon thread the same way.
  - Choose the destination with `channel:` / `tier:` frontmatter, `serve.ts --channel <id>`, a shorthand `--<id or alias>` flag, `--tier`, or a `?channel=` / `&tier=` query on the preview URL; `--list-channels` prints them all. Fragments without `channel` open on Gmail as before.
  - **Copy Plain Text** (shortcut `P`) copies the message as `text/plain` with all Markdown syntax stripped. Rules in `references/plaintext-formatting.md`.
  - Shortcuts `C` / `O` (copy / open the selected destination) and `[` / `]` (previous / next destination); `G`, `T`, `M`, `P`, `E`, `W` and `R` keep working.
  - In the Gmail and Rich Text payloads, a table column whose body cells are all numbers (amounts, currency, percentages, `k`/`m` suffixes) is right-aligned in a monospaced font with tabular figures, so figures line up. An explicit Markdown alignment wins, and a bracketed negative in such a column is written with a leading minus (`(1,200)` becomes `-1,200`, `AUD (1,200)` becomes `-AUD 1,200`); text columns keep their brackets. Rules in `references/formatting-rules.md`.

### Changed

- `message` 4.0.0:
  - `marked` 18.0.3 → 18.1.3, parser bug fixes including two catastrophic-backtracking fixes. Rendered output for the skill's formatting rules is unchanged.
  - To, CC, BCC and Subject are required and shown for email destinations only.
  - The preview page is redesigned around the destination picker, in light and dark, and is titled **Paste Ready** (was Message Preview).
  - A WhatsApp table wider than 24 display columns is stacked as one block per row, the first cell as a bold title and each other cell as `Header: value`, instead of wrapping on a small phone.
  - The default drafts directory is now `drafts/` (was `data/writing/email_drafts/`). A project that names its own drafts directory in CLAUDE.md or AGENTS.md is unaffected, and the hook previews a fragment wherever it lives.
  - Browser opening no longer goes through `cmd`: `rundll32` on Windows, and on WSL2 `wslview` or `rundll32.exe` found on PATH or the mounted Windows drive, so a URL's `&` is never cut.

### Fixed

- `message`:
  - `bun run test` ran from `scripts/` and found no test files; it now runs `../tests`.
  - The table examples in SKILL.md no longer contain a `$` before a digit, which the skill loader replaced with a positional argument when the skill was invoked with arguments. A test now guards it.
  - An open preview tab now keeps its server alive; the 30-minute idle clock starts when the last tab closes.
  - Text copies fall back to a hidden textarea when the Clipboard API is refused.
  - `/open` answers 502 when no handler could be launched, so the page falls back to `window.open`.
  - WhatsApp text keeps nested-list bullets and indents, one `> ` per quoted line, line breaks inside list items, and an ordered list's start number.

## [7.0.0] - 2026-10-04

Upgrading from 6.x: run `scripts/upgrade-v7.sh` or follow [MIGRATION.md](./MIGRATION.md).

### Added

- New plugins:
  - `git-github` 1.0.0: commit and workflow conventions, a live GitHub Actions version resolver (the actions-latest feed it used to read went empty on 2026-09-30), and a user-triggered `/release` that confirms before every push and publish.
  - `model-id-upgrade` 1.0.0: scans for stale Claude model IDs, separates historical records from live targets, and edits only after approval.
  - `typst` 1.0.0: Typst language reference, current to 0.15.1.
  - `quarto-revealjs` 1.0.0: Quarto reveal.js slide decks with templates and themes, current to Quarto 1.10.
  - `media-tools` 1.0.0: YouTube search and caption or audio download with yt-dlp, and local Whisper transcription.
- `documents` 2.0.0 gains `ocr` (OCRmyPDF) and `document-parse` (LiteParse and AILANG Parse).
- `google-analytics` 1.1.0 gains a `bigquery` skill for GA4 export querying through Google's official BigQuery MCP options.
- Startup notices, because plugin updates arrive without release notes:
  - each retired plugin's final version names its replacement and the uninstall command at every start
  - the five credential plugins say which command sets their values while any required setting is missing
  - `developer`, `documents` and `shopify-developer` list what moved, once per version
- `scripts/upgrade-v7.sh`:
  - updates the plugins you keep, uninstalls retired ones at user scope and installs their replacements, and prints the commands for project or local installs
  - fills in credential settings from your 6.x shell variables or a terminal prompt, keeping secrets out of process arguments and temporary files
  - lists suggestions for plugins that lost components
- `MIGRATION.md`, with a prompt you can hand to Claude instead of running the script.

### Removed

Retired plugins ship a final 2.0.0 that contains only a startup notice. A later release removes them from the marketplace.

- `codex` - use OpenAI's official plugin, `codex@openai-codex`.
- `gemini` and `mcp-gemini-bridge` - Gemini CLI stopped serving individual accounts on 2026-06-18. Google's successor is Antigravity CLI; there is no official Claude Code plugin for it.
- `mcp-notion` and `mcp-cloudflare` - use `notion` and `cloudflare` from `claude-plugins-official`, which connect to the same servers.
- `mcp-fetch` - the built-in WebFetch tool in Claude Code covers it.
- `documents` 2.0.0: the `docx` and `xlsx` skills. They were copies of Anthropic's skills under a licence this public repo may not redistribute. Use `document-skills@anthropic-agent-skills`.
- `developer` 4.0.0:
  - the `webapp-testing` skill - use `example-skills@anthropic-agent-skills`
  - the `devtools` skill - use `chrome-devtools-mcp`
  - the five bundled MCP servers - use the same-named official plugins
  - the `/generate-prp` command - use the `prp-generator` skill
- `shopify-developer` 3.0.0: the bulk Admin and Storefront API references. Use `shopify-ai-toolkit` for live API lookup.

### Changed

- **MCP credentials come from plugin configuration.** Secrets go in the keychain and these plugins no longer read shell variables. An existing install does not prompt on update - run `claude plugin configure <plugin>@wookstar-claude-plugins` or the upgrade script. Affected: `mcp-coingecko` 2.0.0, `mcp-perplexity` 2.0.0, `mcp-n8n` 2.0.0, `mcp-mikrotik` 2.0.0 and `mcp-google-workspace` 2.0.0.
- `mcp-alphavantage` 2.0.0 signs in with OAuth instead of carrying the API key in the URL.
- `mcp-currency-conversion` 1.1.0 and `google-tagmanager` 1.1.0 connect to their remote servers directly, without `mcp-remote`. `google-tagmanager` users sign in to Stape again through `/mcp`.
- `developer` 4.0.0:
  - `/containerize` and `/execute-prp` are now skills you invoke by name.
  - `containerize` follows current Docker practice.
  - `execute-prp` has a valid tool list.
- `react-best-practices` 1.1.0:
  - Resynced to Vercel's upstream 70 rules.
  - Notes for React Compiler and Next.js 16 caching.
- `shopify-developer` 3.0.0:
  - No pinned API version.
  - Scripts recorded as retired.
  - Covers the Hydrogen 2026.4 changes, the React Router app template and Polaris web components.
- `google-tagmanager` 1.1.0: adds server-side tagging and Consent Mode v2 guidance.
- `google-ads-scripts` 1.1.0:
  - The reference is rewritten against the current AdsApp and GAQL docs.
  - Templates default to dry run.
- `google-apps-script` 1.1.0:
  - V8 is the only runtime.
  - Retired services are flagged.
  - Quotas are corrected.
- `humanise` 4.6.0:
  - Synced to Wikipedia's Signs of AI writing as of 2026-10-04.
  - #20 catches recommended-usage disclaimers ("should be treated as X rather than Y").
  - #9 notes that ChatGPT and Claude now produce "X rather than Y", not only Grok.
  - #2 adds "was identified by" and the awards-and-recognition section as a structural sign.
  - A stored voice profile now counts as a calibration sample.
- `message` 3.0.2 tells Claude to edit fragments only with Write or Edit, since the preview hook ignores other tools.
- `timezone-tools` 1.2.0: `convert_time.py` takes an optional date, so conversions across a daylight-saving change use that date's offset.
- `tampermonkey` 2.1.0:
  - Covers the Allow User Scripts toggle that Tampermonkey 5.5.1 requires.
  - Sandbox facts are corrected.
- Skill descriptions rewritten in this release use one trigger per case and a Do NOT clause naming where else to go. The longest, tampermonkey's, drops from 1,037 characters to about 720.

### Fixed

- `mcp-mikrotik` 2.0.0:
  - The password no longer appears on the command line, where `ps` exposed it.
  - The port no longer defaults to a hard-coded 2200.
- `mcp-n8n` 2.0.0 no longer points every install at one hard-coded instance.
- `mcp-open-meteo` 1.0.1 and `mcp-n8n` add `-y` to `npx`, which could otherwise stall on an install prompt.
- `google-analytics` 1.1.0:
  - Measurement Protocol consent fields and the backdating window are corrected.
  - BigQuery export tiers and pricing are corrected.
  - The server config passes `GOOGLE_CLOUD_PROJECT`, empty when unset rather than a literal placeholder.
- `google-ads-scripts` 1.1.0: removes calls to methods that do not exist, and handles costs in account currency rather than micros.
- `documents` 2.0.0: `pdf-processing-pro` scripts run with `uv run` and no install step. Previously they needed a pip step that pointed at a missing `requirements.txt`.
- `message` 3.0.2: the preview hook no longer errors on every file write when bun is missing, and works from install paths with spaces.
- `documents`, `google-ads-scripts` and `google-apps-script` call their bundled scripts through `CLAUDE_SKILL_DIR`, so they run from any directory. `message` does the same through `CLAUDE_PLUGIN_ROOT`.
- `ffmpeg` 1.0.1: replaces `-vsync`, which FFmpeg 9.0 removed.
- `humanise` 4.6.0: the description now routes proofreading and translation elsewhere.
- LSP plugins (`lsp-bash`, `lsp-css`, `lsp-html` 1.0.2; `lsp-json`, `lsp-yaml` 1.1.2): the READMEs gave install commands for plugin names that do not exist.
- `timezone-tools` 1.2.0 warns when a time falls in a daylight-saving gap or overlap, and its scripts answer `--help`.
- `documents` 2.0.0: `pdf-extract` imports `pymupdf` instead of the deprecated `fitz` alias.
- `developer` 4.0.0: fifteen-factor examples no longer use end-of-life log4j 1.x, Springfox or OpenTracing.
