# Tutor

Learn a topic with Claude and still know it months later. The tutor teaches a step, checks that you can use it, and brings it back days and weeks later to see whether it held.

![A lesson in Claude Code, with its question as a card](./docs/chat.png)

It runs in Claude Code, in the terminal you already use. There is no other app to install.

- **Taught before tested.** New material comes as a short lesson from a source Claude has read. You are only tested on what you were taught, apart from a few questions at the start that find where to begin, and a mock test you ask for early.
- **Your reasoning is graded.** A right answer for a wrong reason counts as partly right. You also say how sure you are, and a lucky guess earns no credit.
- **Help comes in small steps.** First the smallest hint that could unblock you, then a repair that fits the miss: nothing came, two things mixed up, a slip, or a wrong idea.
- **Reviews are spaced.** An idea returns after 1, 3, 7, 16, 35 and 70 days. It counts as retained once you have recalled it without help on two later days.
- **Mock tests.** For a multiple-choice exam, sit timed papers marked against the exam's own pass rule, then go through every miss.

A script, not the model, keeps the dates, the schedule and the scores, so they stay right over many sessions.

This is my opinionated take on how Claude should teach. It combines what I liked best in three projects - Jane Street's `socratic-tutor`, Matt Pocock's `teach` and Amos Blomqvist's LearnHarness - and adds the parts I was missing. [Where it comes from](#where-it-comes-from) says what I took from each, what is new, and when one of them suits you better.

## Two-minute start

You need Claude Code on macOS or Linux, and Python 3.9 or later. That is all.

**1. Install it.**

```
/plugin marketplace add henkisdabro/wookstar-claude-plugins
/plugin install tutor@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step: `/plugin install tutor --marketplace henkisdabro/wookstar-claude-plugins`

On a Claude Code older than 2.1.232 that already has this marketplace, first run `claude plugin marketplace update wookstar-claude-plugins` in your terminal.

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

Claude still asks in two cases. It asks before it searches the web or opens a new site, mostly when a topic is new, so that you decide which sites it reads. If you say no, Claude Code stops and waits for you: type `go on`, and the tutor carries on without that page. And where a question needs real sums, it may ask to run the calculation, because a wrong number is worse than a prompt.

**3. Ask.**

> Teach me how tides work

Claude asks why you want to learn it, finds sources, asks a few questions to see where to start, and teaches the first step. Next time, say `what am I learning` or `/tutor:tutor <topic>`: the session opens on the reviews that are due.

Lessons and questions appear in the chat, and you type your answers there. Things you can say at any point: `hint`, `just tell me`, `teach me first`, `easier`, `harder`, `show progress`, `mock test`, `stop`.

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
  "timezone": "Europe/Paris"
}
```

| Setting | What it does | If left out |
|---|---|---|
| `root` | The folder your topics are in | `~/tutor` |
| `timezone` | Where your day starts and ends, for review dates | The computer's own |

A mistake in the file stops the tutor with a message that names the file and the problem.

## If you already use Herdr

Skip this part if you don't. [Herdr](https://herdr.dev) is a separate desktop app for running several terminals and agents side by side. The tutor teaches the same way without it, and it is not worth installing just for this.

If you do use it, the tutor can show lessons and questions in a panel beside Claude, and you can answer there:

![The tutor panel beside Claude in Herdr, in the light theme](./docs/panel-light.png)

| | In the chat | In the panel |
|---|---|---|
| Answering | Type it, and say how sure you are | Type or click, and pick how sure you are |
| Mock tests | Four questions at a time | One question per screen, with a countdown and a button to mark one unsure |
| Choosing a topic | Ask Claude | Ask Claude, or pick one in the Tutor tab |

**To turn it on**, start Claude Code in a Herdr terminal and begin a session. Claude asks once whether you want the panel. The panel comes with the plugin: saying yes copies it into Herdr as a mod, to `~/.config/herdr-app/mods/tutor`, once Herdr's own check has passed. It runs Python for the tutor's script, `hc` to send your answers to Claude, `herdr-app` to open panes, and your shell, which starts `claude` from the Tutor tab. It was tested with Herdr 0.1.21.

**To change your mind**, tell Claude `panel on` or `panel off`. "Off" closes the panel and keeps later sessions in the chat; a session you started from the Tutor tab keeps its panel until it ends. To take the panel out of Herdr altogether, say `remove the panel`.

**The Tutor tab** lists your topics with what is due, and picking one starts Claude underneath it. Choose **Tutor: topics and practice** in Herdr's command palette. The first time, Claude Code asks in that lower pane whether you trust the topics folder; answer it there.

For a button that opens the tab, add this block to the row in your Herdr layout where you want it, such as the one that holds the tabs:

```json
{ "id": "tutor-launch", "type": "block", "size": { "px": 84 }, "content": { "mod": "tutor", "props": { "launcher": true } } }
```

To start those sessions your own way, add `"launch"` to the settings file: a shell command that gets the topic's name as its argument. It runs in zsh or bash, whichever is your shell, and in bash if yours is another. Left out, the tab runs plain `claude` in the topics folder, with the four rules above allowed. A function in your `~/.zshrc` or `~/.bashrc` works well; with `"launch": "learn"`, this one starts every session on Opus:

```bash
learn() { claude --model opus -- "/tutor:tutor $1"; }
```

| If | Then |
|---|---|
| Claude never asks about the panel | Run `herdr-app --version` and `hc --version` in that terminal. If either is not found, add `~/.local/bin` to your PATH, open a new tab in Herdr and start Claude there |
| The panel's letters look plain | Restart Herdr, which then loads the panel's own typeface |
| You already had a mod called `tutor` | It is left alone, and Claude tells you |

The panel has a light and a dark theme. It follows Herdr's until you pick one:

![The panel in the dark theme](./docs/panel-dark.png)

## Updating

Claude Code does not update plugins from this marketplace by itself, unless you turn on auto-update for it (`/plugin`, **Marketplaces** tab). To update by hand, in your terminal:

```bash
claude plugin marketplace update wookstar-claude-plugins
claude plugin update tutor@wookstar-claude-plugins
```

Then restart Claude Code. If you use the panel, your next tutoring session updates it too, and Claude tells you. A panel you have edited, or added a file to that the new version also has, is left alone, and Claude tells you that instead.

## Uninstalling

1. If you use Herdr, close the Tutor tab.
2. Tell Claude: `remove the panel`, even if you never used it. This takes out the tutor's own state and cache, and the panel wherever it was installed. Files you edited or added stay, and Claude lists them. Make it the last thing you ask the tutor, because it writes its cache again the next time you use it.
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
| Two small leftovers | Claude Code's own cached copy of the plugin, which it clears by itself, and Herdr's `~/.config/herdr-app/data/tutor` |

## Limits

- claude.ai and Cowork do not install this plugin, because it ships a command in a `bin/` folder.
- Windows is not supported or tested.
- The tutor can be wrong. It cites a source for what it teaches and says "unverified" when it has none, so check anything that matters. For topics where a mistake can hurt someone, such as mains electricity or medication, it teaches the ideas and leaves the hands-on work to a professional.

## Where it comes from

I used two skills for teaching with Claude, studied a third project, and wanted one tutor with the best of each.

| Project | What I took from it | Choose it instead when |
|---|---|---|
| [`socratic-tutor`](https://github.com/janestreet/agent_skills) by Jane Street | Questions that make you predict and explain, strict grading, devil's advocate, tracked misconceptions, a map of your skills and a final check | You want pure questioning in the chat, with one small skill and nothing to set up |
| [`teach`](https://github.com/mattpocock/skills) by Matt Pocock | Your mission first, lessons from trusted sources, knowledge before questions, reference sheets | You want a library of well-designed lesson pages to keep and come back to |
| [LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist | Ideas only, no text or code: predict, learn one step, then use it; a repair for each kind of miss; the smallest hint first | You want an app made for learning, with a knowledge graph and flashcards |

What this one adds:

- **The books are kept by a script.** The model judges your answers. Dates, credit and the review schedule are worked out in code, so they do not drift over weeks, and a new session picks up where the last one stopped.
- **Knowing it later is what counts.** An idea is retained only once you have recalled it without help on two separate later days. A hint, a guess or a pick from a list never earns that.
- **How sure you are matters.** You say "sure", "think" or "guess" with each answer, so a lucky guess is not taken for knowledge.
- **Exams get real rehearsals.** Timed mock papers, marked against your exam's own pass rule, with every miss explained and brought back.
- **A panel, for people who use Herdr.** One lesson and one question at a time, beside Claude. Optional: everything works in the chat.

The panel is set in Atkinson Hyperlegible Next by the Braille Institute. [NOTICE.md](./NOTICE.md) has the licences and the full credits.
