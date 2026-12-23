# Tutor

Learn a topic with Claude and still know it months later. The tutor teaches a step, checks that you can use it, and brings it back days and weeks later to see whether it held.

![The tutor panel beside Claude: a lesson step with a question under it](./docs/panel-light.png)

- **Taught before tested.** New material comes as a short lesson from a source Claude has read. You are only tested on what you were taught, apart from a few questions at the start that find where to begin, and a mock test you ask for early.
- **Your reasoning is graded.** A right answer for a wrong reason counts as partly right. You also say how sure you are, and a lucky guess earns no credit.
- **Help comes in small steps.** First the smallest hint that could unblock you, then a repair that fits the miss: nothing came, two things mixed up, a slip, or a wrong idea.
- **Reviews are spaced.** An idea returns after 1, 3, 7, 16, 35 and 70 days. It counts as retained once you have recalled it without help on two later days.
- **Mock tests.** For a multiple-choice exam, sit timed papers marked against the exam's own pass rule, then go through every miss.

A script, not the model, keeps the dates, the schedule and the scores, so they stay right over many sessions.

## Two-minute start

You need Claude Code on macOS or Linux, and Python 3.9 or later.

**1. Install it.**

```
/plugin marketplace add henkisdabro/wookstar-claude-plugins
/plugin install tutor@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step: `/plugin install tutor --marketplace henkisdabro/wookstar-claude-plugins`

**2. Keep the answers off your screen.** Claude saves each question together with its marking notes, in one command. Without the settings below, Claude Code shows you that command and asks your permission, so you can read the answer before you have tried the question. Grey prompt suggestions can give it away too. Add this to `~/.claude/settings.json`, then restart Claude Code:

```json
{
  "env": {
    "CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION": "false"
  },
  "permissions": {
    "allow": [
      "Bash(tutorctl *)",
      "Read(~/tutor/**)",
      "Edit(~/tutor/**)",
      "Read(~/.claude/plugins/cache/wookstar-claude-plugins/tutor/**)"
    ]
  }
}
```

The four rules allow the tutor's own command, reading and editing your topics folder, and reading the tutor's instructions, so an ordinary turn also runs without stopping you. If you move the topics folder, change the two `~/tutor` rules to match. The `env` line turns prompt suggestions off in all your Claude Code sessions.

Claude still asks in two cases. It asks before it searches the web or opens a new site, mostly when a topic is new, so that you decide which sites it reads. And where a question needs real sums, it may ask to run the calculation, because a wrong number is worse than a prompt.

**3. Ask.**

> Teach me how tides work

Claude asks why you want to learn it, finds sources, asks a few questions to see where to start, and teaches the first step. Next time, say `what am I learning` or `/tutor:tutor <topic>`: the session opens on the reviews that are due.

Things you can say at any point: `hint`, `just tell me`, `teach me first`, `easier`, `harder`, `show progress`, `mock test`, `stop`.

## The same session, in the chat or in a panel

| | In any terminal | In the Herdr desktop app, with the panel |
|---|---|---|
| Lessons and questions | Printed in the chat as cards | Shown in a pane beside Claude |
| Answering | Type it in the chat | Type or click in the panel, and pick how sure you are |
| Mock tests | Claude asks four questions at a time | One question per screen, with a countdown, flags and a review at the end |
| Starting | Ask Claude | Ask Claude, or pick a topic in the Tutor tab |

Nothing is missing in the chat. This is a lesson and its question in a plain terminal:

![A lesson in the chat, with its question as a card](./docs/chat.png)

[Herdr](https://herdr.dev) is a desktop app that shows several terminals and agents side by side. The panel has a light and a dark theme; it follows Herdr's until you pick one.

![The panel in the dark theme](./docs/panel-dark.png)

### Turning the panel on or off

The first time you use the tutor inside Herdr, Claude asks once whether you want the panel. If you say yes, the plugin copies a Herdr mod to `~/.config/herdr-app/mods/tutor`, and only after Herdr's own check has passed. The panel runs Python for the tutor's script, `hc` to send your answers to Claude, `herdr-app` to open panes, and your shell, which starts `claude` (or your own `launch` command) from the Tutor tab.

Change your mind by telling Claude `panel on` or `panel off`. "Off" closes the panel and keeps later sessions in the chat; a session you started from the Tutor tab keeps its panel until it ends. To take the panel out of Herdr altogether, say `remove the panel`.

To open the Tutor tab, choose **Tutor: topics and practice** in Herdr's command palette. It lists your topics with what is due, and picking one starts Claude underneath it. The first time, Claude Code asks in that lower pane whether you trust the topics folder; answer it there.

If you already had a mod called `tutor`, it is left alone and Claude tells you.

## Your topics

Each topic is a folder of plain files in `~/tutor`:

| File | What it holds |
|---|---|
| `topic.md` | Why you are learning it, the sources, and the path through each skill. Yours to edit |
| `reference.md` | Your study notes, which grow as you learn |
| `state.json` | The questions, answers and review dates. Written by the script only |

Back the folder up, or keep it in git, like any other notes. Your own files in it are never listed as topics, moved or renamed. Two things leave your computer: what Claude reads in a session, and a page you ask it to publish.

## Settings

All optional. Create `~/.config/tutor/config.json` with the ones you want:

```json
{
  "root": "~/Documents/learning",
  "timezone": "Europe/Paris",
  "launch": "learn"
}
```

| Setting | What it does | If left out |
|---|---|---|
| `root` | The folder your topics are in | `~/tutor` |
| `timezone` | Where your day starts and ends, for review dates | The computer's own |
| `launch` | A shell command the Tutor tab runs to start a session, with the topic's name as its argument. It runs in zsh or bash, whichever is your shell, and in bash if yours is another | Plain `claude`, in the topics folder, with the four rules above allowed |

For `launch`, a function in your `~/.zshrc` or `~/.bashrc` works well. This one starts every session on Opus:

```bash
learn() { claude --model opus -- "/tutor:tutor $1"; }
```

A mistake in the file stops the tutor with a message that names the file and the problem.

## Updating

Claude Code does not update plugins from this marketplace by itself, unless you turn on auto-update for it (`/plugin`, **Marketplaces** tab). To update by hand, in your terminal:

```bash
claude plugin marketplace update wookstar-claude-plugins
claude plugin update tutor@wookstar-claude-plugins
```

Then restart Claude Code. If you use the panel, your next tutoring session updates it too, and Claude tells you. A panel you have edited, or added a file to that the new version also has, is left alone, and Claude tells you that instead.

## Uninstalling

1. In Herdr, close the Tutor tab if it is open.
2. Tell Claude: `remove the panel`. This takes out the panel, wherever it was installed, and the tutor's own state and cache, even if you never used the panel. Files you edited or added stay, and Claude lists them.
3. Remove the plugin:

   ```
   /plugin uninstall tutor@wookstar-claude-plugins
   ```

This stays until you remove it yourself:

| What | Where |
|---|---|
| Your topics | `~/tutor` |
| Your tutor settings | `~/.config/tutor` |
| The four rules and the `env` line | `~/.claude/settings.json` |
| The marketplace | `/plugin marketplace remove wookstar-claude-plugins`, which also uninstalls any other plugin you have from it |

## Limits

- claude.ai and Cowork do not install this plugin, because it ships a command in a `bin/` folder.
- Windows is not supported or tested.
- The tutor can be wrong. It cites a source for what it teaches and says "unverified" when it has none, so check anything that matters. For topics where a mistake can hurt someone, such as mains electricity or medication, it teaches the ideas and leaves the hands-on work to a professional.

## Credits

Built on two MIT-licensed skills, [`socratic-tutor`](https://github.com/janestreet/agent_skills) by Jane Street and [`teach`](https://github.com/mattpocock/skills) by Matt Pocock, with ideas from [LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist. The panel is set in Atkinson Hyperlegible Next by the Braille Institute. [NOTICE.md](./NOTICE.md) has the details and the licences.
