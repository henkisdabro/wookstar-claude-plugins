# Tutor

Learn a topic with Claude and still know it months later. The tutor teaches a step, checks that you can use it, and brings it back days and weeks later to see whether it held.

![The tutor panel beside Claude: a lesson step with a question under it](./docs/panel-light.png)

- **Taught before tested.** New material comes as a short lesson from a source Claude has read. You are never quizzed on something you were not taught.
- **Your reasoning is graded.** A right answer for a wrong reason counts as partly right. You also say how sure you are, and a lucky guess earns no credit.
- **Help comes in small steps.** First the smallest hint that could unblock you, then a repair that fits the miss: nothing came, two things mixed up, a slip, or a wrong idea.
- **Reviews are spaced.** An idea returns after 1, 3, 7, 16, 35 and 70 days. It counts as retained once you have recalled it without help on two later days.
- **Mock tests.** For a multiple-choice exam, sit timed papers marked against the exam's own pass rule, then go through every miss.

A script, not the model, keeps the dates, the schedule and the scores, so they stay right over many sessions.

## Two-minute start

You need Claude Code on macOS or Linux, and Python 3.9 or later.

```
/plugin marketplace add henkisdabro/wookstar-claude-plugins
/plugin install tutor@wookstar-claude-plugins
```

On Claude Code 2.1.275 or later, in one step: `/plugin install tutor --marketplace henkisdabro/wookstar-claude-plugins`

Then ask:

> Teach me how tides work

Claude asks why you want to learn it, finds sources, asks a few questions to see where to start, and teaches the first step. Next time, say `what am I learning` or `/tutor:tutor <topic>`: the session opens on the reviews that are due.

Things you can say at any point: `hint`, `just tell me`, `teach me first`, `easier`, `harder`, `show progress`, `mock test`, `stop`.

### Fewer permission prompts

Claude Code asks before it runs a new command or edits a file, and a tutoring session does both on most turns. To have an ordinary turn run without a prompt, add these rules to `~/.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "Bash(tutorctl *)",
      "Edit(~/tutor/**)",
      "Read(~/.claude/plugins/cache/wookstar-claude-plugins/tutor/**)"
    ]
  }
}
```

They allow the tutor's own command, edits in your topics folder, and reading the tutor's instructions. If you move the topics folder, change the second rule to match. Claude still asks before it searches the web for sources, mostly when a topic is new.

## The same session, in the chat or in a panel

| | In any terminal | In the Herdr desktop app, with the panel |
|---|---|---|
| Lessons and questions | Printed in the chat as cards | Shown in a pane beside Claude |
| Answering | Type it in the chat | Type or click in the panel, and pick how sure you are |
| Mock tests | Claude asks four questions at a time | One question per screen, with a countdown, flags and a review at the end |
| Starting | Ask Claude | Ask Claude, or pick a topic in the Tutor tab |

Nothing is missing in the chat. This is the lesson and question from the picture above, in a plain terminal:

![The same lesson, with its question as a card, in the chat](./docs/chat.png)

[Herdr](https://herdr.dev) is a desktop app that shows several terminals and agents side by side. The panel has a light and a dark theme; it follows Herdr's until you pick one.

![The panel in the dark theme](./docs/panel-dark.png)

### Turning the panel on or off

The first time you use the tutor inside Herdr, Claude asks once whether you want the panel. If you say yes, the plugin copies a Herdr mod to `~/.config/herdr-app/mods/tutor`, and only after Herdr's own check has passed. The panel runs three programs: Python for the tutor's script, `hc` to send your answers to Claude, and `claude` to start sessions from the Tutor tab.

Change your mind by telling Claude `panel on` or `panel off`. After "off", the files stay where they are; delete the folder if you want the panel out of Herdr too.

To open the Tutor tab, choose **Tutor: topics and practice** in Herdr's command palette. It lists your topics with what is due, and picking one starts Claude underneath it. The first time, Claude Code asks in that lower pane whether you trust the topics folder; answer it there.

A plugin update also updates the panel, and says so in one line. If you have edited the panel, or already had a mod called `tutor`, your files are left alone and Claude tells you.

## Your topics

Each topic is a folder of plain files in `~/tutor`:

| File | What it holds |
|---|---|
| `topic.md` | Why you are learning it, the sources, and the path through each skill. Yours to edit |
| `reference.md` | Your study notes, which grow as you learn |
| `state.json` | The questions, answers and review dates. Written by the script only |

Back the folder up, or keep it in git, like any other notes. Nothing in it is sent anywhere, beyond what Claude reads during a session.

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
| `launch` | A shell command the Tutor tab runs to start a session, with the topic's name as its argument | Plain `claude`, in the topics folder, with the rules above allowed |

For `launch`, a function in your shell's startup file works well. This one starts every session on Opus:

```bash
learn() { claude --model opus -- "/tutor:tutor $1"; }
```

A mistake in the file stops the tutor with a message that names the file and the problem.

## Uninstalling

```
/plugin uninstall tutor@wookstar-claude-plugins
```

If you used the panel, remove its files too:

```bash
rm -r ~/.config/herdr-app/mods/tutor ~/.local/state/tutor ~/.cache/tutor
```

Your topics in `~/tutor` and your settings in `~/.config/tutor` stay until you delete them.

## Limits

- claude.ai and Cowork do not install this plugin, because it ships a command in a `bin/` folder.
- Windows is not supported or tested.
- The tutor can be wrong. It cites a source for what it teaches and says "unverified" when it has none, so check anything that matters. For topics where a mistake can hurt someone, such as mains electricity or medication, it teaches the ideas and leaves the hands-on work to a professional.

## Credits

Built on two MIT-licensed skills, [`socratic-tutor`](https://github.com/janestreet/agent_skills) by Jane Street and [`teach`](https://github.com/mattpocock/skills) by Matt Pocock, with ideas from [LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist. The panel is set in Atkinson Hyperlegible Next by the Braille Institute. [NOTICE.md](./NOTICE.md) has the details and the licences.
