// Tutor panel: the learner's side of a tutoring session, beside the Claude terminal that runs it.
//
// The tutor skill's script (tutor.py) writes ~/.cache/tutor/<terminal>.json after every step: the lesson that
// comes before questions on new material (read, ask about it, then "Ready for questions"), or a single step
// kept on show above its check; the question being asked with any follow-ups since (`tutor.py followup`: the
// verdict and a hint, answered in the same box); a prediction, sent without a confidence word; the verdict on
// the last answer (kept above the next question, which arrives in the same step); the skill map, today's
// results and, at the start and end, every topic. It never writes a rubric, criterion or answer key, so this
// panel cannot show the answer. Claude's terminal keeps the full transcript; the learner reads and answers here.
//
// Three ways in:
// - { launcher: true }: the Tutor button in the layout's top bar. It shows (or opens) the Tutor tab.
// - { home: true }: the Tutor tab. Lists every topic (`tutor.py topics`); clicking one splits a Claude
//   session underneath (the command `tutor.py start` gives) and this pane becomes its panel.
//   When the session closes or its terminal ends, it comes back to the topics.
// - { terminal, file }: tutor.py's own split beside a session started any other way.
// With none of these it follows the most recently updated panel file. Answers go to Claude's terminal with
// `hc send`, as "<answer> (sure)". The tutor.py it runs is the copy installed beside this file, so an update of the
// plugin, which removes the old version's folder, cannot break it.
//
// A mock test (phase "mock") is sat here: prompts and options only, one question to a screen, with a countdown.
// Each pick, flag and move is saved through `tutor.py progress` (the sitting lives in the topic, so a closed panel
// or a new session resumes it); Finish submits every pick once through `tutor.py submit`, which publishes the
// result ("mock-result": the score, the pass rule, each part, each miss with its explanation). The result stays until
// the learner presses Continue, which tells Claude to start the debrief; through the rest of the day the footer's
// "Mock results" link reopens it above whatever is asked. A prompt ("prompt")
// is an ungraded question from Claude: buttons and free text. The first answer, here or in the chat, wins
// (`tutor.py answer`); only the panel of the session that asked can answer it.
//
// Wherever the panel waits on Claude with nothing to answer (a session opening, a verdict, an answered prompt, a mock result), a
// Continue button sends "continue", so the learner is never left without a way on.
//
// Keys outside the answer box: Enter on a lesson asks for questions, Enter on a mock result or a waiting screen continues, a-d pick an option, space shows the choices of a recall-first review, 1-3 set
// confidence, Enter sends, ? asks for a hint, v folds or unfolds the last verdict, m shows or hides the skills, Enter on the Tutor tab's closing screen goes back to the topics, and - = 0 make the panel smaller, larger and 100% again.
// In a mock: a-d pick, left and right move, f flags, Enter on the last question asks whether to finish. On a prompt: 1-4 choose. On the topics: 1-9 open one, n starts a new one.
// In the box every key is text: Enter sends, Shift+Enter is a new line, Esc leaves the box.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, TextView } from "gpui-base";
import { props, theme, home, appHome, hc, exec, readTextFile, watchFolder, checking, terminals, nextCommand, run, spaces,
  panes, focused, settings, shared, setShared } from "herdr";
import * as fs from "fs/promises";

// --- the look ---------------------------------------------------------------
// Two themes, one colour system. Indigo (`accent`) means "do this now": the live question, the selected option, the
// primary button, the deadline. Green, amber and red mean how it is going, the same way on answers (✓ ~ ×) and on
// tracked ideas (● retained, ◐ recalled once, ⚠ recheck); red also marks what is overdue. Grey is "not yet". Every
// colour comes with a shape or a word, so it reads in greyscale and with red-green colour blindness. Text is at
// least 4.5:1 on its ground in both themes.
const THEMES = {
  light: { // study paper
    page: "#faf7f0",    // the page
    card: "#ffffff",    // a card
    well: "#f2eee4",    // the boxes you type in
    hover: "#efeadf",   // under the pointer
    line: "#e2dccf",    // rules and outlines
    text: "#1e2230",    // text
    muted: "#4a5163",   // supporting text
    faint: "#5f6675",   // metadata, counts; an idea not yet recalled
    ink: "#ffffff",     // text on a filled accent, verdict or button
    accent: "#4338ca", accentSoft: "#eef0ff",
    good: "#15803d", mid: "#b45309", bad: "#b91c1c",
  },
  dark: { // deep navy
    page: "#111827", card: "#1a2233", well: "#0d1320", hover: "#222b3e", line: "#2c3547",
    text: "#f3f4f6", muted: "#c7cbd6", faint: "#9aa1b2", ink: "#111827",
    accent: "#8b8cf8", accentSoft: "#232a45",
    good: "#4ade80", mid: "#fbbf24", bad: "#f87171",
  },
};
// The colours of the theme on screen: render() fills it before it draws, and everything reads it while drawing.
const PALETTE = { ...THEMES.light };
// Which theme: the learner's pick (shared.json, so every panel agrees), else Herdr's own - light when the app's
// background is light.
const THEME_KEY = "tutor.theme";
const herdrLight = () => {
  const hex = (theme()?.background ?? "#000000").replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
};
const themePick = () => { const t = shared(THEME_KEY); return t === "light" || t === "dark" ? t : null; };
const themeNow = () => themePick() ?? (herdrLight() ? "light" : "dark");
// The type scale: font sizes in px, at app zoom 1 and panel zoom 100%. One family, shipped in fonts/: 400 for
// reading, 600 for prompts, 700 for labels and buttons, 800 for headings. Herdr loads a mod's fonts when it starts
// or re-reads its look, not when the mod is saved: after adding a font file, `touch ~/.config/herdr-app/settings.json`.
const FONT = "Atkinson Hyperlegible Next";
const MONO = "Menlo";
const TYPE = {
  hero: 45,     // a screen's title: the closing screen, the topics
  display: 39,  // the verdict
  heading: 32,  // the topic, a lesson's title
  title: 29.5,  // the question
  lead: 26.5,   // what a follow-up now asks; a topic on the home screen
  body: 21.5,   // lessons, explanations, options, answers
  label: 19.5,  // buttons, list rows, notes worth reading
  small: 18,    // name plates, hints, sources
  micro: 17,    // chips, counts, key hints
  key: 14.5,    // inside a keycap
};
// Spacing and fixed sizes, in the same px. Every length the panel draws is a TYPE or SPACE value, or a multiple of
// one; only the top-bar button, which belongs to the app's bar, is sized apart.
const SPACE = {
  // gaps and padding, smallest first
  hair: 2.8, nudge: 4.5, tight: 8, snug: 11, close: 14, base: 20, roomy: 25, wide: 34, deep: 42,
  column: 1200, // the page's width at most: all of a pane beside a terminal, and no wider in a wider pane
  control: 53,  // a button, a confidence pill
  link: 39,     // a footer link, a zoom button, an option's letter box
  plate: 34,    // a card's name plate
  keycap: 24,   // a key hint
  band: 87,     // a verdict's band, at least
  bar: 7,       // progress bars and title strokes
  stroke: 61,   // a title stroke's length
  gauge: 140,   // a progress bar in a list row
  count: 117,   // a count or a status in a list row
  when: 91,     // when a skill is next due
  radius: 20,   // corners: a card,
  corner: 14,   //   a row or a box inside one,
  pill: 999,    //   a pill
  frame: 2.8,   // outlines: a card,
  line: 2.1,    //   a row, a box or a pill,
  rule: 1.4,    //   a hairline rule
};
// The panel's own zoom: a percentage of TYPE and SPACE, on top of the app's zoom. It lives in Herdr's shared state
// (shared.json), so every tutor panel is the same size and a restart remembers it.
const ZOOM = { key: "tutor.zoom", steps: [80, 90, 100, 110, 125, 150, 175, 200] };
const zoomNow = () => {
  const pct = Number(shared(ZOOM.key));
  return ZOOM.steps.includes(pct) ? pct : 100;
};
// The step one smaller (-1) or larger (1), or 100% (0). Null past either end.
const zoomStep = (by) => (by === 0 ? 100 : ZOOM.steps[ZOOM.steps.indexOf(zoomNow()) + by] ?? null);
const atZoom = (table, pct) => Object.fromEntries(Object.entries(table).map(([name, px]) => [name, (px * pct) / 100]));
// TYPE and SPACE at the panel's zoom. render() sets both before it draws, and every length is read from them
// while it draws: a callback that runs later works a length out first, and never reads T or S itself.
let T = TYPE;
let S = SPACE;

const NEW_TOPIC = "(new)"; // `starting`, for a topic without a slug yet
const LETTERS = "abcd";
// How sure the learner is. The tutor marks with it: a guess earns no credit even when right, and a
// sure answer that is wrong becomes a misconception to repair.
const CONFIDENCE = [
  ["sure", "Sure", "You'd bet on it. If it's wrong, we fix the idea behind it."],
  ["think", "Think so", "Leaning this way, not certain."],
  ["guess", "Guessing", "No credit even if right: it comes back tomorrow."],
];
const HELP = [["Hint", "hint", "The smallest nudge that would unblock you. No credit; it comes back tomorrow."],
  ["Just tell me", "just tell me", "The answer and why. No credit; it comes back tomorrow."],
  ["Easier", "easier", "More support: worked examples to follow."],
  ["Harder", "harder", "Tougher questions: tricky and new cases."]];
// Each verdict: its mark (an SVG in this folder, so it does not depend on a fallback font) and its word.
const VERDICT = { pass: ["tick", "Correct"], partial: ["tilde", "Partly correct"], fail: ["cross", "Incorrect"],
  void: ["dash", "Set aside"], hint: ["star", "Hint"] };
// Two kinds of question the learner cannot fail: a prediction is a guess at a step not yet taught, and a
// diagnostic question finds where teaching starts.
const PREDICTED = { pass: ["tick", "Matched"], partial: ["tilde", "Partly matched"],
  fail: ["ring", "Different"], void: ["dash", "Set aside"] };
const PLACED = { pass: ["tick", "Correct"], partial: ["tilde", "Partly correct"], fail: ["ring", "Starting point"],
  void: ["dash", "Set aside"] };
// What kind of miss it was, in the learner's terms, and what comes next for it.
const MISS_NOTE = { blank: "Nothing came to mind: next, a new way to remember it.",
  mixup: "You mixed up two similar things: next, the two side by side.",
  slip: "Right idea, with a slip in the working.",
  model: "The idea itself was wrong: read the reason closely." };
const verdictOf = (result, purpose) => ({ predict: PREDICTED, diagnostic: PLACED }[purpose] ?? VERDICT)[result];
// Where one tracked idea stands: its mark (an SVG in this folder), its colour and its word. The same four in the
// key, the skills list and the chat map (● ◐ ○ !).
const IDEA = {
  retained: ["idea-retained", "good", "retained", "recalled without help on two separate days"],
  once: ["idea-once", "mid", "recalled once", "one credited review; one more day to retain it"],
  recheck: ["idea-recheck", "bad", "recheck", "missed at its last review; it comes back first"],
  new: ["idea-new", "faint", "not yet", "no credited review yet"],
};

// Each follow-up that asks something (a narrowing question, or a re-ask after teaching) is a fresh answer in the same
// card. A bare hint leaves the question, its options and the learner's draft as they were.
const asks = (q) => (q?.followups ?? []).filter((u) => u.question).length;
const questionKey = (d) => d?.question
  ? `${d.question.id ?? JSON.stringify([d.slug, d.question.prompt, d.question.pos])}#${asks(d.question)}`
  : null;
const KEY_ICONS = { "↵": "key-enter", "←": "key-left", "→": "key-right", "⇧": "key-shift" };
// The options to pick from: none once a follow-up asks something new, which is answered in words.
const choices = (q) => (asks(q) ? [] : q?.options ?? []);
// The box on screen to type in, if any.
const boxOf = (d) => d?.phase === "lesson" ? "lessonBox"
  : d?.phase === "question" && !choices(d.question).length ? "answer"
  : d?.phase === "prompt" && d.prompt?.free && !d.prompt.answer ? "promptBox" : null;
// The script's label ("QUESTION 2 of 3") in sentence case, for a card's name plate.
const sentence = (s) => s.charAt(0) + s.slice(1).toLowerCase();
// Markdown as runs of text, tables and code. A table is its rows of cells, the header row first and every row as wide.
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|[\s:|-]+\|\s*$/;
const FENCE = /^\s*```/;
function blocks(markdown) {
  const lines = markdown.split("\n");
  const starts = (i) => TABLE_ROW.test(lines[i]) && TABLE_RULE.test(lines[i + 1] ?? "");
  const cells = (row) => row.trim().slice(1, -1).split("|").map((c) => c.trim());
  const out = [];
  for (let i = 0; i < lines.length;) {
    let end = i + 1;
    if (FENCE.test(lines[i])) {
      while (end < lines.length && !FENCE.test(lines[end])) end++;
      out.push({ code: lines.slice(i + 1, end).join("\n") });
      end++; // the closing fence
    } else if (starts(i)) {
      end = i + 2;
      while (TABLE_ROW.test(lines[end] ?? "")) end++;
      const rows = [lines[i], ...lines.slice(i + 2, end)].map(cells);
      out.push({ rows: rows.map((row) => rows[0].map((_head, c) => row[c] ?? "")) });
    } else {
      while (end < lines.length && !starts(end) && !FENCE.test(lines[end])) end++;
      const text = lines.slice(i, end).join("\n").trim();
      if (text) out.push({ text });
    }
    i = end;
  }
  return out;
}
// A question or option with Markdown marks in it. Anything else is drawn as plain text, so "a_b" or "<div>" stays as written.
const MARKED = /`|\*\*|^\s*\|.*\|\s*$/m;
// The same text on one quiet line: its words, without the marks.
const plain = (s) => (s ?? "").replace(/^```.*$/gm, "").replace(/\*\*|`/g, "").replace(/\s*\n\s*/g, " ").trim();
// What goes into Claude's prompt: a first character that Claude Code reads as a command (! runs a shell, / a slash
// command, # and @ and & and ? have meanings of their own) is kept as text by a word in front of it.
const asText = (s) => (/^[!/#@&?]/.test(s) ? `My answer: ${s}` : s);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const retainedLine = (retained, tracked) => !tracked ? "no tracked ideas yet" : `${retained ?? 0} of ${plural(tracked, "tracked idea")} retained`;
const mmss = (sec) => { const t = Math.floor(Math.abs(sec)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
// The script: the copy installed beside this file, or the plugin's own where this folder is a link into a checkout.
const tutorPy = async () => {
  const mod = `${appHome()}/mods/tutor`;
  // Read, not fs.exists: that one is refused when Herdr's folder is outside the home folder.
  return (await readTextFile(`${mod}/tutor.py`)) !== null ? `${mod}/tutor.py` : `${mod}/../../skills/tutor/scripts/tutor.py`;
};
const runTutor = async (...args) => exec("python3", [await tutorPy(), ...args], { timeout: 20_000 });
const ago = (days) => days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
// What a script that failed said last: its own message, without what led to it.
const lastLine = (r) => r.stderr.trim().split("\n").pop();

// The Tutor tab: shown if it exists, else opened in the current space.
function openTutorTab() {
  for (const sp of spaces()) {
    const tab = (sp.tabs ?? []).find((x) => x.name === "Tutor");
    if (tab) { run("space.select", { id: sp.id }); run("tab.select", { id: tab.id }); return; }
  }
  run("tab.new", { name: "Tutor", mod: "tutor", props: { home: true } });
}

export default class Tutor extends View {
  init(_props, cx) {
    this.data = null;
    this.file = null;
    this.selected = null;     // option letter
    this.confidence = null;
    this.revealed = false;    // a recall-first review's choices are on show
    this.sent = null;         // what was sent, until the panel file moves on
    this.sendError = null;
    this.seen = null;         // `updated` of the snapshot on screen
    this.showMap = null;      // null: follow the phase
    this.showLast = false;    // the previous verdict, unfolded
    this.showResult = false;  // today's mock result, reopened from the footer over what is asked
    this.error = null;
    this.nudge = false;       // Send pressed before the answer was complete
    this.typing = false;      // the answer box has the keyboard: shortcuts stand aside
    this.handle = cx.focus_handle();
    const p = props() ?? {};
    this.launcher = Boolean(p.launcher);
    this.home = Boolean(p.home);
    this.topicList = null;    // home: every topic
    this.starting = null;     // home: slug being started
    this.session = this.home ? JSON.parse(localStorage.getItem("session") ?? "null") : null; // {terminal, pane, slug}
    this.settling = 0;        // home: until when a session's terminal may still be missing from Herdr's list
    if (this.launcher) return;
    this.answer = this.textBox("Your answer, and why…", 3, 10, (cx) => this.send(cx));
    this.lessonBox = this.textBox("Ask about anything that isn't clear…", 2, 8, (cx) => this.askAboutLesson(cx));
    this.note = null;         // after a question about a lesson: where the reply is
    this.mock = null;         // the sitting on screen: { key, picks, flags, pos, confirm, busy, error, timeNoted }
    this.saving = false;      // a save of the sitting is on its way; `saveAgain`: another change came meanwhile
    this.saveAgain = false;
    this.promptBox = this.textBox("Answer in your own words…", 2, 6, (cx) => this.answerPrompt(this.promptBox.value().trim(), cx));
    this.promptBusy = false;
    this.promptError = null;
    if (checking()) return;
    cx.timer.every(1_000, (cx) => { // a sitting's clock; at the limit, a save freezes the answers so far as the timed result
      const m = this.data?.phase === "mock" ? this.data.mock : null;
      if (!m?.started || !this.mock) return;
      if (Date.now() / 1000 >= m.deadline && !m.time_up && this.mock.timeNoted !== this.mock.key) {
        this.mock.timeNoted = this.mock.key;
        this.saveMock(cx);
      }
      cx.notify();
    });
    // Claude finished its turn without a new screen here (it answered in its own pane): the panel frees itself, the
    // draft still in its box.
    cx.timer.every(1_000, (cx) => {
      if (!this.sent) return;
      const status = this.claude()?.status;
      if (status === "working") this.sent.working = true;
      this.sent.quiet = !status || (this.sent.working && ["idle", "done"].includes(status)) ? (this.sent.quiet ?? 0) + 1 : 0;
      if (this.sent.quiet >= (status ? 3 : 60)) { // a Claude that reports no status gets a minute
        this.sent = null;
        this.note = "Claude answered in its own pane. Carry on here when you are ready.";
      }
      cx.notify();
    });
    const dir = props()?.file?.replace(/\/[^/]*$/, "") ?? `${home()}/.cache/tutor`;
    if (this.home) {
      cx.timer.every(60_000, (cx) => cx.spawn(async (cx) => { await this.loadTopics(); cx.notify(); }));
      cx.timer.every(2_000, (cx) => { // the Claude session ended (exit, closed pane): back to the topics
        if (this.session && terminals().length && !this.alive()) this.finish(cx);
      });
    }
    cx.spawn(async (cx) => {
      for (;;) {
        const watch = watchFolder(dir); // started before the read: no change slips between
        if (this.home && !this.session) await this.loadTopics();
        await this.load();
        cx.notify();
        try { await watch; } catch { await exec("sleep", ["3"]).catch(() => {}); } // no watch: poll
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "focus") {
          if (["answer", "promptBox"].includes(boxOf(this.data))) this[boxOf(this.data)].focus();
          else this.handle.focus();
          cx.notify();
        }
      }
    });
  }

  // A box to type in, `rows` high and growing to `most`. While it has the keyboard, the shortcuts stand aside.
  textBox(placeholder, rows, most, onSubmit) {
    const box = TextareaState.new({ placeholder, rows });
    box.set_auto_grow(rows, most);
    box.on("submit", (_e, cx) => onSubmit(cx));
    box.on("change", (_e, cx) => cx.notify());
    box.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    box.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    return box;
  }

  async close() { this.answer?.release(); this.lessonBox?.release(); this.promptBox?.release(); }

  terminal() {
    const p = props() ?? {};
    if (this.home) return this.session?.terminal ?? null;
    return p.terminal ?? (this.file ? this.file.split("/").pop().replace(/\.json$/, "") : null);
  }

  // Claude's terminal, as Herdr sees it now. In the Tutor tab its own pane must still show it: a pane's id is never
  // used again, while a terminal's address can come back after a restart as somebody else's.
  claude() {
    const address = this.terminal();
    if (this.home && !panes().some((x) => x.pane === this.session?.pane && x.terminal === address)) return undefined;
    return terminals().find((x) => x.address === address);
  }

  // Its session is there, or so new that Herdr has yet to list its terminal.
  alive() {
    return Boolean(this.claude()) || Date.now() < this.settling;
  }

  // A dialog in Claude's terminal (a permission, say) that only the learner can answer.
  blockedNote() {
    return this.claude()?.status === "blocked" ? "Claude needs your OK in its own pane." : null;
  }

  // --- home: topics and sessions ------------------------------------------------

  async loadTopics() {
    try {
      const r = await runTutor("topics");
      if (r.code === 0) { this.topicList = JSON.parse(r.stdout); this.error = null; }
      else this.error = lastLine(r);
    } catch (e) { this.error = String(e); }
  }

  setSession(s) {
    this.session = s;
    localStorage.setItem("session", JSON.stringify(s));
  }

  // Claude underneath, in the topics folder; this pane is its panel. The script gives the command, from the settings.
  // `slug`: none starts a new topic, which Claude asks about.
  start(slug, cx) {
    if (this.session || this.starting) return;
    const me = panes().find((x) => x.mod === "tutor" && x.focused)?.pane ?? focused()?.pane;
    if (!me) { this.error = "Click inside the Tutor pane first."; cx.notify(); return; }
    const height = (this.height ?? 0) / (settings().zoom ?? 1); // before the split; sizes come in window px
    this.starting = slug ?? NEW_TOPIC;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const start = await runTutor("start", ...(slug ? [slug] : []));
        if (start.code !== 0) throw new Error(lastLine(start));
        const split = { direction: "down", pane: me, argv: JSON.parse(start.stdout) };
        const r = await exec("herdr-app", ["do", "pane.split", JSON.stringify(split)]);
        const made = JSON.parse(r.stdout || "{}");
        if (!made.terminal) throw new Error(made.error ?? (r.stderr.trim() || "no terminal"));
        this.settling = Date.now() + 10_000; // Herdr takes a moment to list a new terminal
        this.setSession({ terminal: made.terminal, pane: made.pane, slug });
        run("pane.resize", { pane: me, direction: "down", px: Math.round(height / 6) }); // from half to two thirds
        this.data = null;
        this.seen = null;
      } catch (e) {
        this.error = `Could not start the session: ${e.message ?? e}`;
      }
      this.starting = null;
      cx.notify();
    });
  }

  // Back to the topics: end the Claude session if it is still running.
  finish(cx) {
    const s = this.session;
    if (s && this.alive()) run("terminal.kill", { terminal: s.terminal });
    this.setSession(null);
    this.data = null;
    this.mock = null; // another window may save later picks: they are read again when it comes back
    this.sent = null;
    cx.spawn(async (cx) => { await this.loadTopics(); cx.notify(); });
  }

  async load() {
    try {
      let file = props()?.file;
      if (this.home) {
        if (!this.session) { this.data = null; return; }
        file = `${home()}/.cache/tutor/${this.session.terminal}.json`;
      } else if (!file) { // newest panel file
        const dir = `${home()}/.cache/tutor`;
        let best = null;
        for (const name of (await fs.exists(dir)) ? await fs.readdir(dir) : []) {
          if (!name.endsWith(".json")) continue;
          const d = JSON.parse((await readTextFile(`${dir}/${name}`)) ?? "null");
          if (d && (!best || d.updated > best.d.updated)) best = { file: `${dir}/${name}`, d };
        }
        file = best?.file;
      }
      const text = file ? await readTextFile(file) : null;
      const data = text ? JSON.parse(text) : null;
      if (data && (file !== this.file || data.updated !== this.seen)) {
        if (data.phase === "question" && questionKey(data) !== questionKey(this.data)) {
          this.selected = null;
          this.confidence = null;
          this.revealed = false;
          this.nudge = false;
          this.showLast = Boolean(data.last); // it arrives with the next question: open until the learner folds it
          this.showResult = false; // a new question is never behind the reopened mock result
          this.answer.set_value(""); // focus stays where the learner left it
        }
        if (data.phase === "lesson" && data.lesson?.title !== this.data?.lesson?.title) {
          this.lessonBox.set_value("");
          this.showLast = Boolean(data.last);
        }
        if (data.phase === "mock" && data.mock && this.mock?.key !== `${data.slug}/${data.mock.id}`) {
          const m = data.mock; // a sitting arrives, or comes back: the panel picks up where it was left
          this.mock = { key: `${data.slug}/${m.id}`, picks: [...m.picks], flags: [...m.flags], pos: m.pos,
            confirm: false, busy: false, error: null, timeNoted: null };
        }
        if (data.phase === "prompt" && data.prompt?.id !== this.data?.prompt?.id) {
          this.showLast = Boolean(data.last); // the verdict just given stays open above the prompt
          this.promptBox.set_value("");
          this.promptError = null;
          this.promptBusy = false;
        }
        if (data.phase === "closed" && data.phase !== this.data?.phase) this.showLast = Boolean(data.last); // the final verdict, open
        if (data.phase !== this.data?.phase) { this.showMap = null; this.showSure = false; this.showResult = false; }
        if (this.typing && boxOf(data) !== boxOf(this.data)) { // the box that had the keyboard has gone from the screen
          this.typing = false;
          if (boxOf(data)) this[boxOf(data)].focus(); else this.handle.focus();
        }
        this.sent = null;
        this.sendError = null;
        this.note = null;
        this.seen = data.updated;
      }
      this.file = file;
      this.data = data;
      this.error = null;
    } catch (e) {
      this.error = `Could not read the session: ${e}`;
    }
  }

  // Type a message into Claude's terminal; whether it got there.
  async tell(text) {
    if (!this.claude()) return false;
    try { return (await hc(["send", this.terminal(), "--", asText(text)])).code === 0; } catch { return false; }
  }

  // Send Claude a message and wait for the next screen. One at a time; a failure keeps the draft for a retry.
  // `box`: emptied once the message is there.
  // `wait`: what the panel says while Claude has it.
  say(text, cx, { box, wait = "Waiting for Claude…" } = {}) {
    if (this.sent) return;
    if (!this.claude()) {
      this.sendError = "The Claude session for this panel isn't running. Your answer is still here.";
      cx.notify();
      return;
    }
    const request = { text, wait };
    this.sent = request;
    this.sendError = null;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const there = await this.tell(text);
      if (this.sent !== request) return;
      if (there) box?.set_value("");
      else { this.sent = null; this.sendError = "That didn't reach Claude. Try again."; }
      cx.notify();
    });
  }

  choicesHidden() {
    const q = this.data?.question;
    return this.data?.phase === "question" && q?.purpose === "review" && Boolean(choices(q).length) && !this.revealed;
  }

  hasAnswer() {
    return choices(this.data?.question).length ? Boolean(this.selected) : Boolean(this.answer.value().trim());
  }

  // A prediction is a guess: it carries no confidence word.
  predicting() {
    return this.data?.question?.purpose === "predict";
  }

  canSend() {
    return this.data?.phase === "question" && !this.sent && (this.predicting() || Boolean(this.confidence)) && this.hasAnswer();
  }

  send(cx) {
    if (this.sent) return; // Enter can arrive twice (key and the box's submit)
    if (!this.canSend()) { this.nudge = true; cx.notify(); return; }
    this.nudge = false;
    const q = this.data.question;
    const body = choices(q).length ? `${this.selected}) ${q.options[LETTERS.indexOf(this.selected)]}` : this.answer.value().trim();
    this.say(this.predicting() ? body : `${body} (${this.confidence})`, cx, { wait: "Claude is marking…" });
  }

  askAboutLesson(cx) {
    const text = this.lessonBox.value().trim();
    if (text && this.data?.phase === "lesson") this.say(text, cx, { box: this.lessonBox });
  }

  ready(cx) {
    if (this.data?.phase === "lesson") this.say("ready for questions", cx);
  }

  // Nothing here to answer: ask Claude for the next step. The button stays, in case Claude answers only in the chat.
  waitingOnClaude() {
    const phase = this.data?.phase;
    return ["open", "feedback", "map"].includes(phase) || (phase === "prompt" && Boolean(this.data.prompt?.answer))
      || (phase === "mock-result" && !this.showResult);
  }

  carryOn(cx) {
    if (this.waitingOnClaude()) this.say("continue", cx);
  }

  // The Continue row: a line on what comes next, then the button.
  continueRow(text, primary = true) {
    const line = this.sendError ?? this.blockedNote()
      ?? (this.sent ? "Sent. Claude puts the next step here." : this.note ?? text);
    return h_flex().gap(S.close).items_center().flex_wrap().pt(S.hair)
      .child(div().flex_1().min_w(T.small * 8).text_size(T.small).text_color(this.sendError ? PALETTE.bad : PALETTE.muted).child(line))
      .child(this.keycap("↵"))
      .child(this.button("continue", "Continue", { primary, disabled: Boolean(this.sent),
        onClick: (cx) => this.carryOn(cx) }));
  }

  // tutor.py, writing this session's panel file: the panel's own process has no HC_TERMINAL_ID of its own.
  async script(args) {
    return exec("env", [`HC_TERMINAL_ID=${this.terminal()}`, "python3", await tutorPy(), ...args], { timeout: 20_000 });
  }

  // --- a mock sitting -----------------------------------------------------------

  // Save the picks, flags and place after each change, one save at a time; the newest change always lands.
  saveMock(cx) {
    if (this.saving) { this.saveAgain = true; return; }
    const d = this.data;
    const m = this.mock;
    if (!m || d?.phase !== "mock") return;
    this.saving = true;
    cx.spawn(async (cx) => {
      do {
        this.saveAgain = false;
        try {
          const r = await this.script(["progress", d.slug, d.mock.id, "--picks", m.picks.join(","),
            "--flags", m.flags.join(","), "--pos", String(m.pos)]);
          m.error = r.code === 0 ? null : `Not saved: ${lastLine(r)}`;
        } catch (e) { m.error = `Not saved: ${e}`; }
      } while (this.saveAgain);
      this.saving = false;
      cx.notify();
    });
  }

  startMock(cx) {
    const d = this.data;
    const m = this.mock;
    if (!m || m.busy) return;
    m.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await this.script(["progress", d.slug, d.mock.id, "--start"]);
        m.error = r.code === 0 ? null : lastLine(r);
      } catch (e) { m.error = String(e); }
      m.busy = false;
      cx.notify();
    });
  }

  pickMock(letter, cx) {
    const m = this.mock;
    if (!m || m.busy || LETTERS.indexOf(letter) >= this.data.mock.questions[m.pos].options.length) return;
    m.picks[m.pos] = m.picks[m.pos] === letter ? "" : letter; // the same letter again takes the pick back
    this.saveMock(cx);
  }

  flagMock(cx) {
    const m = this.mock;
    const n = m.pos + 1;
    m.flags = m.flags.includes(n) ? m.flags.filter((f) => f !== n) : [...m.flags, n].sort((a, b) => a - b);
    this.saveMock(cx);
  }

  onLastQuestion() {
    return this.mock?.pos === this.data?.mock?.questions.length - 1;
  }

  goMock(pos, cx) {
    const m = this.mock;
    const to = Math.max(0, Math.min(pos, this.data.mock.questions.length - 1));
    if (to === m.pos && !m.confirm) return;
    m.pos = to;
    m.confirm = false;
    this.saveMock(cx);
  }

  // Every pick goes once: an unanswered question is sent as skipped. Then Claude hears it is done.
  submitMock(cx) {
    const d = this.data;
    const m = this.mock;
    if (!m || m.busy) return;
    m.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await this.script(["submit", d.slug, d.mock.id, "--picks", m.picks.map((p) => p || "x").join(",")]);
        if (r.code !== 0) throw new Error(lastLine(r));
        if (!(await this.tell(`Mock ${d.mock.id} submitted in the panel [panel]`))) this.error = "Marked. Tell Claude in the chat that the mock is submitted.";
      } catch (e) { m.error = `Not submitted: ${e.message ?? e}`; }
      m.busy = false;
      cx.notify();
    });
  }

  // --- a prompt -------------------------------------------------------------------

  promptOpen() {
    const p = this.data?.phase === "prompt" ? this.data.prompt : null;
    return Boolean(p) && !p.answer && p.terminal === this.terminal() && !this.promptBusy;
  }

  answerPrompt(text, cx) {
    if (!text || !this.promptOpen()) return;
    const p = this.data.prompt;
    this.promptBusy = true;
    this.promptError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await this.script(["answer", p.id, `--text=${text}`, "--via", "panel"]);
        if (r.code !== 0) throw new Error(lastLine(r));
        if (!(await this.tell(`${text} [panel answer ${p.id}]`))) this.promptError = "Recorded, but it didn't reach Claude: say it in the chat.";
      } catch (e) { this.promptError = e.message ?? String(e); }
      this.promptBusy = false;
      cx.notify();
    });
  }

  // The panel's zoom keys: - smaller, = (or +) larger, 0 back to 100%. The app's own zoom is cmd with the same keys.
  zoomKey(k, m) {
    const by = { "-": -1, "=": 1, "+": 1, "0": 0 }[k];
    if (by === undefined || m.platform || m.control || m.alt) return false;
    const to = zoomStep(by);
    if (to) setShared(ZOOM.key, to);
    return true;
  }

  key(e, cx) {
    const k = (e.key || "").toLowerCase();
    if (!this.typing && this.zoomKey(k, e.modifiers ?? {})) { cx.stop_propagation(); return; } // in a box they are text
    if (this.home && !this.session) { // 1-9 start the topic with that number, n a new one
      if (k === "n" && !e.modifiers?.platform && !e.modifiers?.control) { this.start(null, cx); cx.stop_propagation(); return; }
      const n = Number(k);
      const topic = Number.isInteger(n) && n > 0 ? this.topicList?.[n - 1] : null;
      if (!topic || e.modifiers?.platform || e.modifiers?.control) return;
      this.start(topic.slug, cx);
      cx.stop_propagation();
      return;
    }
    if (this.typing) { // every key is text, except Esc (leave the box) and Enter (send; Shift+Enter is a new line)
      if (k === "escape") { this.answer.blur(); this.lessonBox.blur(); this.promptBox.blur(); this.handle.focus(); }
      else if (k === "enter" && !e.modifiers?.shift) {
        const phase = this.data?.phase;
        if (phase === "lesson") this.askAboutLesson(cx);
        else if (phase === "prompt") this.answerPrompt(this.promptBox.value().trim(), cx);
        else this.send(cx);
      }
      else return;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const m = e.modifiers ?? {};
    if (e.is_held || m.platform || m.control || m.alt) return; // leave chords to Herdr
    if (this.data?.phase === "mock" && this.mock) {
      const mk = this.mock;
      if (!this.data.mock.started) { if (k !== "enter") return; this.startMock(cx); }
      else if (mk.confirm) {
        if (k === "escape") mk.confirm = false;
        else if (k === "enter") this.submitMock(cx);
        else return;
      }
      else if (LETTERS.includes(k)) this.pickMock(k, cx);
      else if (k === "f") this.flagMock(cx);
      else if (k === "left") this.goMock(mk.pos - 1, cx);
      else if (k === "right") this.goMock(mk.pos + 1, cx);
      else if (k === "enter" && this.onLastQuestion()) mk.confirm = true;
      else return;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (k === "v" && this.data?.last && !this.showResult) {
      this.showLast = !this.showLast;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (this.data?.phase === "prompt" && !this.waitingOnClaude()) {
      if (k === "enter" && this.promptOpen() && this.data.prompt.free) { this.promptBox.focus(); cx.stop_propagation(); return; }
      const opt = this.data.prompt?.options?.[Number(k) - 1];
      if (!opt) return;
      this.answerPrompt(opt, cx);
      cx.stop_propagation();
      return;
    }
    if (this.showResult) { // the reopened result: Enter or Esc goes back to what is asked
      if (k !== "enter" && k !== "escape") return;
      this.showResult = false;
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const q = this.data?.question;
    const asking = this.data?.phase === "question" && !this.sent;
    if (k === "m") this.showMap = !this.mapShown();
    else if (asking && (k === "?" || k === "/")) this.say("hint", cx); // one key: / is ? without its shift
    else if (this.data?.phase === "closed" && this.home && k === "enter") this.finish(cx);
    else if (this.waitingOnClaude() && k === "enter") this.carryOn(cx);
    else if (this.data?.phase === "lesson" && !this.sent && k === "enter") this.ready(cx);
    else if (asking && this.choicesHidden() && (k === "space" || k === "enter")) this.revealed = true;
    else if (asking && !this.choicesHidden() && choices(q).length && LETTERS.slice(0, choices(q).length).includes(k)) this.selected = k;
    else if (asking && !this.predicting() && ["1", "2", "3"].includes(k)) this.confidence = CONFIDENCE[Number(k) - 1][0];
    else if (asking && k === "enter" && boxOf(this.data) && !this.hasAnswer()) this.answer.focus();
    else if (asking && k === "enter") this.send(cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  mapShown() {
    return this.showMap ?? !["question", "feedback", "lesson"].includes(this.data?.phase);
  }

  // --- pieces ---------------------------------------------------------------

  // How it went: green, amber, red, always beside its mark (✓ ~ × –) and word. A prediction or a starting check
  // cannot be failed, so a miss there is neutral, not red.
  tone(result, purpose) {
    if ((purpose === "predict" || purpose === "diagnostic") && result !== "pass") return PALETTE.muted;
    return { pass: PALETTE.good, partial: PALETTE.mid, fail: PALETTE.bad }[result] ?? PALETTE.faint;
  }

  // A full bar means at target, never a rounded 99.5%.
  bar(id, share, colour, { full = false } = {}) {
    const pct = full ? 100 : Math.min(99, Math.floor(share * 100));
    return div().h(S.bar).w_full().rounded(S.bar).bg(PALETTE.line).child(
      div().id(id).h(S.bar).rounded(S.bar).bg(colour).w(`${Math.max(share > 0 ? 2 : 0, pct)}%`)
        .transition("width", { duration: 450, easing: "ease-out" }));
  }

  // A topic's share of tracked ideas retained: one stated fraction, so a continuous bar.
  retainedBar(id, x) {
    return this.bar(id, x.tracked ? x.retained / x.tracked : 0, PALETTE.good, { full: x.tracked > 0 && x.retained === x.tracked });
  }

  chip(text, colour) {
    return div().flex_none().px(S.close).py(S.hair).rounded(S.pill).border(S.line).border_color(colour).text_size(T.micro)
      .font_weight(600).text_color(colour).child(text);
  }

  // Arrow and Enter glyphs come from a fallback font that sits off-centre, so those keys are drawn as icons.
  keycap(k) {
    const cap = h_flex().flex_none().h(S.keycap).min_w(S.keycap).px(S.tight).gap(S.hair).items_center().justify_center()
      .rounded(S.tight).border(S.line).border_color(PALETTE.line).text_color(PALETTE.faint);
    const icons = [...k.replace(/ /g, "")].map((c) => KEY_ICONS[c]);
    if (icons.every(Boolean)) return cap.children(icons.map((name) => this.mark(name, PALETTE.faint, T.key)));
    return cap.text_size(T.key).font_weight(600).child(k);
  }

  // A primary button is filled with the accent (or `tint`) and `ink` text; any other is an outline. A disabled button keeps readable text.
  button(id, text, { primary = false, disabled = false, tint, tip, onClick }) {
    tint = tint ?? PALETTE.accent;
    const filled = primary && !disabled;
    return h_flex().id(id).flex_none().h(S.control).px(S.roomy).items_center().justify_center().rounded(S.pill).border(S.line)
      .border_color(filled ? tint : PALETTE.line).bg(filled ? tint : PALETTE.page)
      .text_color(filled ? PALETTE.ink : disabled ? PALETTE.faint : PALETTE.muted)
      .text_size(T.label).font_weight(700)
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.9)))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_click((_e, cx) => { if (!disabled) onClick(cx); })
      .child(text);
  }

  mark(name, colour, size) {
    return svg(`mods/tutor/${name}.svg`).flex_none().size(size).text_color(colour);
  }

  spinner(colour, size = T.body) {
    return div().flex_none().text_size(size).text_color(colour).frames(["◐", "◓", "◑", "◒"], 160);
  }

  // A line that waits on Claude: it pulses, and stays readable at its faintest.
  waiting(text) {
    return div().text_size(T.small).text_color(PALETTE.muted).loop("opacity", { from: 0.7, to: 1, period: 1500 }).child(text);
  }

  // What was sent, while Claude has it.
  sentRow(colour) {
    return h_flex().gap(S.close).items_center().pt(S.hair)
      .child(this.spinner(colour))
      .child(div().flex_1().min_w(0).truncate().text_size(T.small).text_color(PALETTE.muted).child(this.sent.text))
      .child(this.waiting(this.blockedNote() ?? this.sent.wait));
  }

  // The box you type in. `tint`: its card's colour, shown while the box has the keyboard.
  box(state, tint) {
    return Textarea.new(state).px(S.base).py(S.close).rounded(S.corner).border(S.line)
      .border_color(this.typing ? tint : PALETTE.line).bg(PALETTE.well).text_size(T.body).text_color(PALETTE.text);
  }

  // A screen's title, over one accent stroke.
  hero(text) {
    return v_flex().gap(S.close)
      .child(div().text_size(T.hero).line_height(1.15).font_weight(800).child(text))
      .child(div().w(S.stroke).h(S.bar).rounded(S.bar).bg(PALETTE.accent));
  }

  // Smaller, back to 100%, larger: the panel's own zoom, on top of the app's.
  zoomControl() {
    const zoom = zoomNow();
    const part = (id, label, tip, to) => {
      const live = to !== null && to !== zoom;
      return h_flex().id(id).h(S.link).px(S.close).items_center().justify_center().rounded(S.pill).tooltip(tip)
        .text_size(T.small).font_weight(700).text_color(live || to === zoom ? PALETTE.muted : PALETTE.faint)
        .when(live, (el) => el.cursor_pointer().hover((st) => st.bg(PALETTE.hover).text_color(PALETTE.text)))
        .on_click(() => { if (live) setShared(ZOOM.key, to); })
        .child(label);
    };
    return h_flex().flex_none().rounded(S.pill).border(S.line).border_color(PALETTE.line)
      .child(part("zoom-out", "−", "Smaller (-)", zoomStep(-1)))
      .child(part("zoom-reset", `${zoom}%`, "Back to 100% (0)", zoomStep(0)))
      .child(part("zoom-in", "+", "Larger (=)", zoomStep(1)));
  }

  // Light or dark. It follows Herdr's own theme until the learner picks one; clicking the theme already picked goes
  // back to following Herdr. Kept in shared.json, so every tutor panel agrees.
  themeControl() {
    const pick = themePick();
    const now = themeNow();
    const part = (mode, icon, name) => {
      const on = now === mode;
      const tip = pick === mode ? `${name}, your pick: click to follow Herdr again`
        : on ? `${name}, following Herdr: click to keep ${name.toLowerCase()}` : `Switch to ${name.toLowerCase()}`;
      return h_flex().id(`theme-${mode}`).h(S.link).w(S.link).items_center().justify_center().rounded(S.pill).tooltip(tip)
        .cursor_pointer().when(on, (el) => el.bg(PALETTE.accentSoft))
        .hover((st) => st.bg(PALETTE.hover))
        .on_click(() => setShared(THEME_KEY, pick === mode ? "follow" : mode))
        .child(this.mark(icon, on ? PALETTE.accent : PALETTE.faint, T.body));
    };
    return h_flex().flex_none().rounded(S.pill).border(S.line).border_color(PALETTE.line)
      .child(part("light", "sun", "Light")).child(part("dark", "moon", "Dark"));
  }

  // A card with its name plate inside the top edge: what every card but a verdict is drawn as.
  // The outline is a layer of its own, drawn first: a border is painted over an element's own children, and the
  // plate row has to sit on it. The row is part of the card, so in a narrow pane it wraps and the card grows.
  frame(colour, label, body, { dashed = false, note, skill } = {}) {
    const cut = (text, tone, weight) => h_flex().min_h(S.plate).min_w(0).px(S.snug).text_size(T.small)
      .font_weight(weight).text_color(tone).child(text);
    return v_flex().relative()
      .child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(S.radius).border(S.frame).border_color(colour)
        .bg(PALETTE.card).when(dashed, (el) => el.border_dashed()))
      .child(h_flex().items_center().flex_wrap().gap_x(S.snug).mx(S.wide).pt(S.roomy)
        .child(h_flex().flex_none().h(S.plate).px(S.close).rounded(S.pill).bg(colour).text_size(T.small).font_weight(700)
          .text_color(PALETTE.ink).child(label))
        .when(Boolean(note), (el) => el.child(cut(note, PALETTE.muted, 600)))
        .child(div().flex_1())
        .when(Boolean(skill), (el) => el.child(cut(skill, PALETTE.faint, 400))))
      .child(body);
  }

  // Markdown, at the size and weight of its place: a lesson's or a verdict's unless told otherwise. Tables and code
  // are drawn here (TextView's code is a fixed small size); text is set to the panel's colour, as TextView would use
  // the app theme's.
  prose(id, markdown, { size = T.body, weight = 400, leading = 1.6, colour = PALETTE.text, selectable = true } = {}) {
    const text = (key, source) => TextView.markdown(key, source).raw_html(false).selectable(selectable).text_color(colour);
    return v_flex().gap(S.close).text_size(size).line_height(leading).font_weight(weight).children(blocks(markdown).map((b, n) => {
      if (b.text) return text(`${id}-${n}`, b.text);
      if (b.code !== undefined) {
        return div().id(`${id}-${n}`).px(S.base).py(S.close).rounded(S.corner).bg(PALETTE.well).font_family(MONO).font_weight(400)
          .text_size(T.label).line_height(1.5).text_color(PALETTE.text).child(b.code);
      }
      const widest = b.rows[0].map((_head, c) => Math.min(40, Math.max(8, ...b.rows.map((row) => row[c].length))));
      const total = widest.reduce((a, w) => a + w, 0);
      return v_flex().rounded(S.corner).border(S.line).border_color(PALETTE.line).children(b.rows.map((row, r) =>
        div().flex().flex_row().when(r > 0, (el) => el.border_t(S.rule).border_color(PALETTE.line))
          .when(r === 0, (el) => el.font_weight(700))
          .children(row.map((cell, c) => div().w(`${(widest[c] / total) * 100}%`).px(S.close).py(S.snug)
            .when(c > 0, (el) => el.border_l(S.rule).border_color(PALETTE.line))
            .child(text(`${id}-${n}-${r}-${c}`, cell))))));
    }));
  }

  // A question, an option or a hint: plain text, or Markdown when it has any, with a line break kept as one. Text in a
  // clickable row is not selectable, so the row keeps the click.
  rich(id, text, { size, weight = 400, leading = 1.45, colour = PALETTE.text, selectable = false }) {
    if (MARKED.test(text)) {
      return this.prose(id, text.replace(/([^\n])\n(?=[^\n])/g, "$1  \n"), { size, weight, leading, colour, selectable });
    }
    return div().text_size(size).line_height(leading).font_weight(weight).text_color(colour).child(text);
  }

  // The topic, then one line of plain counts: tracked ideas retained, skills fully retained, today's graded answers.
  // No composite percentage: it weighted a one-idea skill like an eleven-idea one.
  header(d) {
    const chips = [];
    if (d.deadline) chips.push(this.chip(d.deadline.days ? `${plural(d.deadline.days, "day")} to ${d.deadline.label}` : `${d.deadline.label} today`, PALETTE.accent));
    if (d.streak > 1) chips.push(this.chip(`${d.streak}-day streak`, PALETTE.muted));
    const graded = d.today ?? [];
    const facts = [
      ...(d.tracked ? [retainedLine(d.retained, d.tracked)] : []),
      `${d.at_target} of ${plural(d.skills.length, "skill")} ${d.target_word ?? "fully retained"}`,
      ...(graded.length ? [`${graded.filter((r) => r === "pass").length} correct of ${graded.length} graded today`] : [])];
    return v_flex().w_full().border_b(S.rule).border_color(PALETTE.line).bg(PALETTE.page).child(
      v_flex().w_full().max_w(S.column).mx_auto().gap(S.close).px(S.wide).pt(S.roomy).pb(S.base)
        .child(h_flex().items_center().flex_wrap().gap_x(S.snug).gap_y(S.tight) // chips and zoom drop under a long topic
          .child(div().flex_1().min_w(T.heading * 6).text_size(T.heading).line_height(1.25).font_weight(800).child(d.topic))
          .children(chips)
          .child(this.themeControl())
          .child(this.zoomControl()))
        .child(h_flex().items_center().flex_wrap().gap_x(S.roomy).gap_y(S.nudge).text_size(T.small).text_color(PALETTE.muted)
          .children(facts.map((f) => div().child(f))))
        .when(Boolean(d.readiness), (el) => el.child(this.readinessLine(d.readiness))));
  }

  // Exam readiness, apart from memory: timed, unseen papers at the learner's target, one a day. An untimed paper
  // is listed but never counts.
  readinessLine(r) {
    return h_flex().items_center().flex_wrap().gap_x(S.snug).gap_y(S.nudge).text_size(T.small)
      .child(div().font_weight(700).text_color(PALETTE.text).child(r.line))
      .children(r.papers.map((x, i) => div().id(`paper-${i}`).text_color(x.at_target && x.timed ? PALETTE.muted : PALETTE.faint)
        .child(`${x.date}: ${x.score}${x.at_target ? " ✓" : ""}${x.timed ? "" : " (untimed, doesn't count)"}`)));
  }

  // The verdict on the last answer, above the lesson or question that arrived with it: open, until the learner
  // folds it. (Never a prediction's: the step that follows a prediction resolves it.)
  lastVerdict(d) {
    const last = d.last?.feedback;
    if (!last) return null;
    const fold = (_e, cx) => { this.showLast = !this.showLast; cx.notify(); };
    const asked = { prompt: d.last.prompt, purpose: d.last.purpose };
    if (this.showLast) return this.feedbackCard({ feedback: last, question: asked }, fold);
    const shown = last.as ?? last.result;
    const c = this.tone(shown, asked.purpose);
    const [mark, word] = verdictOf(shown, asked.purpose) ?? ["dash", last.verdict];
    return h_flex().id("last").gap(S.close).items_center().pl(S.tight).pr(S.base).h(S.control).rounded(S.pill).border(S.line)
      .border_color(c).cursor_pointer().on_click(fold)
      .child(h_flex().flex_none().h(S.plate).px(S.close).gap(S.tight).items_center().rounded(S.pill).bg(c)
        .child(this.mark(mark, PALETTE.ink, T.small))
        .child(div().text_size(T.small).font_weight(700).text_color(PALETTE.ink).child(word)))
      .child(div().flex_1().min_w(0).truncate().text_size(T.small).text_color(PALETTE.muted).child(plain(asked.prompt) || "Last question"))
      .child(div().flex_none().text_size(T.micro).text_color(PALETTE.faint).child("last answer"));
  }

  // A question is an accent frame: the thing to do now. A prediction is a dashed one: a guess, not yet settled.
  questionCard(d) {
    const q = d.question;
    const predict = q.purpose === "predict";
    const kind = predict ? PALETTE.muted : PALETTE.accent;
    const tag = q.tag?.toLowerCase() === q.label.toLowerCase() ? null : q.tag; // "Predict · Predict" says it once
    const opts = choices(q);
    const ups = q.followups ?? [];
    const live = ups.findLastIndex((u) => u.question);
    const moved = live >= 0; // a follow-up asks something new: the first question steps back
    const card = v_flex().gap(S.roomy).px(S.wide).pt(S.roomy).pb(S.wide)
      .child(this.rich("q", q.prompt, { size: moved ? T.body : T.title, leading: 1.4, weight: 600,
        colour: moved ? PALETTE.muted : PALETTE.text, selectable: true }))
      .when(moved && Boolean(q.options?.length), (el) => el.child(v_flex().gap(S.nudge).children(q.options.map((o, i) => // to refer to, no longer to pick
        h_flex().items_start().gap(S.snug).child(div().flex_none().text_size(T.label).font_weight(700).text_color(PALETTE.faint).child(LETTERS[i].toUpperCase()))
          .child(div().flex_1().min_w(0).child(this.rich(`was-${i}`, o, { size: T.label, colour: PALETTE.muted })))))));
    // The tutor's turns since the question: the verdict, what it explained, then the question now asked.
    ups.forEach((u, i) => {
      const [mark, word] = VERDICT[u.result] ?? ["dash", u.verdict];
      const c = this.tone(u.result);
      const now = i === live;
      card.child(v_flex().id(`up-${i}`).gap(S.snug).pl(S.base).border_l(S.nudge).border_color(c)
        .child(h_flex().gap(S.tight).items_center().child(this.mark(mark, c, T.small))
          .child(div().text_size(T.small).font_weight(700).text_color(c).child(word)))
        .children((u.paragraphs ?? []).map((p, n) => this.rich(`up-${i}-${n}`, p, { size: T.label, leading: 1.55, colour: PALETTE.muted, selectable: true })))
        .when(Boolean(u.question), (el) => el.child(this.rich(`up-${i}-q`, u.question, { size: now ? T.lead : T.body, leading: 1.4,
          weight: 600, colour: now ? PALETTE.text : PALETTE.muted, selectable: true }))));
    });
    const label = predict ? "Prediction" : sentence(q.pos ? `${q.label} ${q.pos}` : q.label);
    const framed = (body) => this.frame(kind, label, body, { dashed: predict, note: tag, skill: q.skill });
    if (this.choicesHidden()) { // recall first: the choices give away the shape of the answer
      return framed(card.child(h_flex().gap(S.close).items_center().flex_wrap()
        .child(div().flex_1().min_w(T.label * 8).text_size(T.label).text_color(PALETTE.muted)
          .child("Try to recall the answer before you look at the choices."))
        .child(this.button("reveal", "Show choices", { primary: true, onClick: (cx) => { this.revealed = true; cx.notify(); } }))
        .child(this.keycap("space"))));
    }
    if (opts.length) {
      card.child(v_flex().gap(S.snug).children(opts.map((o, i) => this.optionRow(`opt-${LETTERS[i]}`, LETTERS[i], o,
        this.selected === LETTERS[i], (cx) => { if (!this.sent) { this.selected = LETTERS[i]; this.nudge = false; cx.notify(); } }))));
    } else {
      card.child(this.box(this.answer, kind).when(predict, (el) => el.border_dashed()));
    }
    return framed(card.child(this.answerBar(d, kind)));
  }

  // `kind`: the card's colour.
  answerBar(d, kind) {
    const noteColour = this.sendError ? PALETTE.bad : this.nudge ? PALETTE.accent : null;
    if (this.sent) return this.sentRow(kind);
    if (this.predicting()) {
      const note = this.sendError ?? (this.nudge ? "Write your prediction first." : this.note ?? "A guess is fine: say what you expect, and why.");
      return h_flex().gap(S.close).items_center().flex_wrap().pt(S.hair)
        .child(div().flex_1().min_w(T.small * 8).text_size(T.small).text_color(noteColour ?? PALETTE.muted).child(note))
        .child(this.button("send", "Send my prediction", { primary: true, tint: kind, disabled: !this.canSend(), onClick: (cx) => this.send(cx) }));
    }
    const chosen = CONFIDENCE.find(([v]) => v === this.confidence);
    const note = this.sendError ? this.sendError
      : this.nudge ? (!this.hasAnswer() ? (choices(d.question).length ? "Pick an answer first." : "Write your answer first.") : "Say how sure you are, then send.")
      : this.note ? this.note
      : chosen ? chosen[2] : "How sure are you? It decides how this answer counts.";
    const pills = h_flex().gap(S.tight).flex_wrap().children(CONFIDENCE.map(([v, label, tip], i) => {
      const on = this.confidence === v;
      return h_flex().id(`conf-${v}`).h(S.control).pl(S.base).pr(S.close).gap(S.snug).items_center().rounded(S.pill).cursor_pointer()
        .border(S.line).border_color(on ? PALETTE.accent : PALETTE.line).bg(on ? PALETTE.accentSoft : PALETTE.card)
        .hover((st) => st.bg(on ? PALETTE.accentSoft : PALETTE.hover)).tooltip(tip)
        .on_click((_e, cx) => { this.confidence = v; this.nudge = false; cx.notify(); })
        .child(div().text_size(T.label).font_weight(on ? 700 : 400).text_color(on ? PALETTE.accent : PALETTE.muted).child(label))
        .child(this.keycap(String(i + 1)));
    }));
    return v_flex().gap(S.close).pt(S.hair)
      .child(h_flex().gap(S.close).items_center().flex_wrap()
        .child(pills)
        .child(div().flex_1())
        .child(this.button("send", "Check my answer", { primary: true, disabled: !this.canSend(), onClick: (cx) => this.send(cx) })))
      .child(div().text_size(T.small).text_color(noteColour ?? PALETTE.faint).child(note));
  }

  // The verdict: a band in the result's colour with its mark (✓ ~ × –) and word, the reasons underneath. `fold`: this is the last
  // verdict, kept open above what comes next - so it is quieter than the live question: an outline, a smaller word.
  feedbackCard(d, fold) {
    const f = d.feedback;
    const shown = f.as ?? f.result; // a guessed or helped diagnostic answer is shown as partly there
    const quiet = Boolean(fold);
    const c = this.tone(shown, d.question?.purpose);
    const ink = PALETTE.ink;
    const [mark, word] = verdictOf(shown, d.question?.purpose) ?? ["dash", f.verdict];
    // The part worth noticing: how the answer sat with the learner's confidence, or what kind of miss it was.
    const alone = f.result === "pass" && !["hint", "taught"].includes(f.assist);
    const calibration =
      alone && f.confidence === "guess" && d.question?.purpose === "diagnostic" ? "A good guess. Teaching will make it stick."
      : alone && f.confidence === "guess" ? "A lucky guess: it earns no credit and comes back tomorrow."
      : alone && f.confidence === "think" ? "You weren't sure, and you were right. Trust this one a little more."
      : alone && f.confidence === "sure" ? "Sure and right: that's knowledge holding."
      : f.result !== "pass" && f.confidence === "guess" ? "You said it was a guess: good instinct. Here's the piece to learn."
      : MISS_NOTE[f.miss] ?? "";
    const body = v_flex().gap(S.base).px(S.wide).pt(S.roomy).pb(S.wide)
      .when(Boolean(calibration), (el) => el.child(div().text_size(T.label).font_weight(700).text_color(PALETTE.text).child(calibration)))
      .when(Boolean(d.question?.prompt), (el) => el.child(div().text_size(T.small).text_color(PALETTE.muted).line_height(1.45)
        .child(plain(d.question.prompt))));
    const paras = f.paragraphs ?? [];
    paras.forEach((p, i) => {
      const source = /^source:/i.test(p.trim());
      body.child(source
        ? div().text_size(T.small).text_color(PALETTE.faint).pt(S.close).border_t(S.rule).border_color(PALETTE.line).child(plain(p))
        : this.prose(`fb-${i}`, p));
    });
    if (!paras.length) body.child(div().text_size(T.label).text_color(PALETTE.muted).child(
      f.result === "void" ? "This one doesn't count either way." : "The explanation is in Claude's own pane."));
    // The band and the outline are one fill, the card's own, with the body laid over it: drawn as a border and a
    // band, the two left a seam where the border's arc crossed the band's corners.
    return v_flex().rounded(S.radius).p(S.frame).bg(c)
      .child(h_flex().items_center().flex_wrap().gap_x(S.close).gap_y(S.nudge).px(S.wide).py(S.close).min_h(quiet ? S.control : S.band)
        .text_color(ink)
        .child(h_flex().min_w(0).gap(S.close).items_center()
          .child(this.mark(mark, ink, quiet ? T.body : T.heading))
          .child(div().min_w(0).text_size(quiet ? T.lead : T.display).line_height(1.2).font_weight(800).child(word))
          .when(quiet, (el) => el.child(div().text_size(T.small).font_weight(600).text_color(ink).child("last answer"))))
        .child(div().flex_1())
        .when(Boolean(f.review_on), (el) => el.child(this.chip(`next review ${f.review_on}`, ink)))
        .when(Boolean(fold), (el) => el.child(h_flex().id("last-hide").px(S.tight).cursor_pointer().text_size(T.small).font_weight(700)
          .on_click(fold).child("hide"))))
      .child(body.rounded_b(S.radius - S.frame).bg(PALETTE.card));
  }

  // New material comes as a lesson before any question on it: read it, ask about it, then ask for questions.
  // `still`: one step, kept on show above the check that applies it. Either way, a muted frame.
  lessonCard(d, still = false) {
    const l = d.lesson;
    const card = v_flex().gap(S.roomy).px(S.wide).pt(S.roomy).pb(S.wide)
      .child(v_flex().gap(S.close)
        .child(div().text_size(T.heading).line_height(1.3).font_weight(800).child(l.title))
        .child(div().w(S.stroke).h(S.bar).rounded(S.bar).bg(PALETTE.muted)))
      .children((l.parts ?? []).map((p, i) => this.prose(`lesson-${i}`, p)))
      .when(Boolean(l.source), (el) => el.child(div().text_size(T.small).text_color(PALETTE.faint).pt(S.close).border_t(S.rule)
        .border_color(PALETTE.line).child(l.source)));
    const framed = (body) => this.frame(PALETTE.muted, still ? "Step" : "Lesson", body, { skill: l.skill });
    if (still) return framed(card);
    if (this.sent) return framed(card.child(this.sentRow(PALETTE.muted)));
    const asking = Boolean(this.lessonBox.value().trim());
    return framed(card.child(v_flex().gap(S.close).pt(S.hair)
      .child(this.box(this.lessonBox, PALETTE.accent))
      .child(h_flex().gap(S.close).items_center().flex_wrap()
        .child(div().flex_1().min_w(T.small * 8).text_size(T.small).text_color(this.sendError ? PALETTE.bad : PALETTE.faint)
          .child(this.sendError ?? this.note ?? "Read it through. Ask about anything unclear, then start the questions."))
        .when(asking, (el) => el.child(this.button("lesson-ask", "Ask", { onClick: (cx) => this.askAboutLesson(cx) })))
        .child(this.button("ready", "Ready for questions", { primary: !asking, onClick: (cx) => this.ready(cx) })))));
  }

  wins(d) {
    return (d.changes ?? []).flatMap((c, i) => {
      if (c.to !== "independent" && c.to !== "transferred") return [];
      const text = c.to === "transferred" ? `${c.skill}: you used it on a real task.` : `${c.skill}: every tracked idea retained.`;
      return [h_flex().id(`win-${i}`).gap(S.close).items_center().px(S.base).py(S.close).rounded(S.corner).border(S.frame)
        .border_color(PALETTE.good)
        .child(this.mark("star", PALETTE.good, T.lead))
        .child(div().flex_1().min_w(0).text_size(T.label).font_weight(600).child(text))];
    });
  }

  // In a pane too narrow for one line, a list row's bar and counts drop under its name.
  topics(d) {
    if (!d.topics?.length) return null;
    return v_flex().gap(S.snug)
      .child(div().text_size(T.label).font_weight(800).child("Your topics"))
      .children(d.topics.map((x, i) => {
        const here = x.slug === d.slug;
        return h_flex().id(`topic-${i}`).items_center().flex_wrap().gap_x(S.base).gap_y(S.nudge).px(S.base).py(S.close)
          .rounded(S.corner).border(here ? S.frame : S.line).border_color(here ? PALETTE.accent : PALETTE.line)
          .child(div().flex_1().min_w(S.gauge).text_size(T.label).font_weight(here ? 700 : 400).child(x.topic))
          .child(div().w(S.gauge).flex_none().child(this.retainedBar(`topic-bar-${i}`, x)))
          .child(div().w(S.count * 1.6).flex_none().text_size(T.micro).text_color(PALETTE.muted).child(retainedLine(x.retained, x.tracked)))
          .child(div().w(S.count).flex_none().text_size(T.micro).text_color(x.due ? PALETTE.text : PALETTE.faint).child(x.due ? `${x.due} due` : "nothing due"));
      }));
  }

  stage(d) {
    if (d.phase === "mock" && d.mock && this.mock) return this.mockStage(d);
    if (d.phase === "mock-result" && d.result) return this.resultStage(d);
    if (this.showResult && d.result) return this.resultStage(d, true);
    const last = this.lastVerdict(d);
    if (d.phase === "prompt" && d.prompt) return v_flex().gap(S.base).when(Boolean(last), (el) => el.child(last)).child(this.promptStage(d));
    if (d.phase === "lesson" && d.lesson) {
      return v_flex().gap(S.base).when(Boolean(last), (el) => el.child(last)).child(this.lessonCard(d));
    }
    if (d.phase === "question" && d.question) {
      return v_flex().gap(S.base).when(Boolean(last), (el) => el.child(last))
        .when(Boolean(d.lesson), (el) => el.child(this.lessonCard(d, true)))
        .child(this.questionCard(d));
    }
    if (d.phase === "feedback" && d.feedback) {
      return v_flex().gap(S.base).children(this.wins(d)).child(this.feedbackCard(d))
        .child(this.continueRow("Claude sends the next question here. If nothing comes, continue.", false));
    }
    if (d.phase === "closed") { // the closing screen: the last verdict, then the summary card
      const next = d.upcoming?.[0];
      const list = (title, colour, mark, rows, id) => v_flex().gap(S.snug)
        .child(h_flex().gap(S.snug).items_center().flex_wrap()
          .child(div().text_size(T.label).font_weight(800).text_color(colour).child(title))
          .child(h_flex().h(S.keycap).px(S.snug).rounded(S.pill).bg(colour).text_size(T.micro).font_weight(700)
            .text_color(PALETTE.ink).child(String(rows.length))))
        .children(rows.map((h, i) => h_flex().id(`${id}-${i}`).gap(S.close).items_center()
          .child(this.mark(mark, colour, T.body))
          .child(div().flex_1().min_w(0).text_size(T.body).line_height(1.5).child(h))));
      return v_flex().gap(S.base).when(Boolean(last), (el) => el.child(last)).child(
        v_flex().gap(S.roomy).p(S.wide).rounded(S.radius).border(S.line).border_color(PALETTE.line).bg(PALETTE.card)
        .child(this.hero("Session complete"))
        .children(this.wins(d))
        .when(Boolean(d.summary), (el) => el.child(div().text_size(T.body).line_height(1.6).child(d.summary)))
        .when(Boolean(d.held?.length), (el) => el.child(list("Recalled today without help", PALETTE.good, "tick", d.held, "held")))
        .when(Boolean(d.practised?.length), (el) => el.child(list("Worked on with help today: tested again at the next review",
          PALETTE.mid, "star", d.practised, "practised")))
        .when(Boolean(d.next?.length), (el) => el.child(list("Next time", PALETTE.accent, "key-right", d.next, "next")))
        .when(d.due > 0 || Boolean(next), (el) => el.child(div().text_size(T.label).text_color(PALETTE.muted).child(
          [d.due > 0 ? `${plural(d.due, "review")} waiting for the next session.` : "",
            next ? `Next review date: ${next}.` : ""].filter(Boolean).join(" "))))
        .when(Boolean(d.result), (el) => el.child(h_flex().gap(S.close).items_center().flex_wrap().pt(S.nudge)
          .child(this.button("closed-result", "Today's mock result", { onClick: (cx) => { this.showResult = true; cx.notify(); } }))))
        .when(this.home, (el) => el.child(h_flex().gap(S.close).items_center().pt(S.nudge).child(this.keycap("↵")).child(this.button("back", "Back to topics", {
          primary: true, onClick: (cx) => this.finish(cx) })))));
    }
    const due = d.due ? `${plural(d.due, "review")} due today, then new work.` : "No reviews due: straight to new work.";
    return v_flex().gap(S.close).p(S.wide).rounded(S.radius).border(S.frame).border_color(PALETTE.line)
      .child(div().text_size(T.heading).font_weight(800).child(d.phase === "open" ? "Session open" : d.topic))
      .child(div().text_size(T.body).text_color(PALETTE.muted).child(due))
      .when(d.phase === "open", (el) => el.child(this.waiting("Preparing the first question…")))
      .child(this.continueRow("If nothing comes, continue.", false));
  }

  // An option to pick, in a question card or a mock. `on`: it is the pick.
  optionRow(id, letter, text, on, onClick) {
    return h_flex().id(id).gap(S.base).items_center().px(S.base).py(S.close).rounded(S.corner).cursor_pointer()
      .border(S.line).border_color(on ? PALETTE.accent : PALETTE.line).bg(on ? PALETTE.accentSoft : PALETTE.card)
      .hover((st) => st.bg(on ? PALETTE.accentSoft : PALETTE.hover)).on_click((_e, cx) => onClick(cx))
      .child(h_flex().w(S.link).h(S.link).flex_none().rounded(S.snug).justify_center().border(S.line)
        .border_color(on ? PALETTE.accent : PALETTE.faint).bg(on ? PALETTE.accent : PALETTE.card)
        .text_color(on ? PALETTE.ink : PALETTE.muted).text_size(T.small).font_weight(700).child(letter.toUpperCase()))
      .child(div().flex_1().min_w(0).child(this.rich(`${id}-text`, text, { size: T.body })));
  }

  // A mock, sat like the live test: a start screen, then one question to a screen with a numbered navigator,
  // then a check before the picks go. No hint, verdict or key appears until the result.
  mockStage(d) {
    const m = d.mock;
    const me = this.mock;
    const n = m.questions.length;
    const errorLine = me.error ? div().text_size(T.small).text_color(PALETTE.bad).child(me.error) : null;
    if (!m.started) {
      return this.frame(PALETTE.accent, `Mock test ${m.id}`, v_flex().gap(S.roomy).px(S.wide).pt(S.roomy).pb(S.wide)
        .child(div().text_size(T.title).line_height(1.4).font_weight(600).child(`${plural(n, "question")}, ${m.minutes} minutes`))
        .child(div().text_size(T.body).line_height(1.6).text_color(PALETTE.muted).child(
          "One question per screen, like the real test. You can go back, change answers and mark any you're unsure of. "
          + "Nothing is marked until you finish; then you see why each answer is right or wrong. When time runs out, "
          + "your answers so far count, and you can keep going as practice."))
        .when(Boolean(errorLine), (el) => el.child(errorLine))
        .child(h_flex().gap(S.close).items_center().child(div().flex_1()).child(this.keycap("↵"))
          .child(this.button("mock-start", "Start the test", { primary: true, disabled: me.busy, onClick: (cx) => this.startMock(cx) }))));
    }
    const left = m.deadline - Date.now() / 1000;
    const over = left <= 0;
    const answered = me.picks.filter(Boolean).length;
    if (me.confirm) {
      const open = me.picks.map((p, i) => (p ? null : i + 1)).filter(Boolean);
      const lines = [open.length ? `Unanswered: ${open.join(", ")}. They count as wrong.` : `All ${n} answered.`,
        ...(me.flags.length ? [`Marked unsure: ${me.flags.join(", ")}.`] : []), "Answers can't change once you finish."];
      return this.frame(PALETTE.accent, "Finish the test?", v_flex().gap(S.base).px(S.wide).pt(S.roomy).pb(S.wide)
        .children(lines.map((l) => div().text_size(T.body).line_height(1.5).child(l)))
        .when(Boolean(errorLine), (el) => el.child(errorLine))
        .child(h_flex().gap(S.close).items_center().flex_wrap()
          .child(this.button("mock-back", "Back to the test", { onClick: (cx) => { me.confirm = false; cx.notify(); } }))
          .child(div().flex_1())
          .child(me.busy ? this.spinner(PALETTE.accent) : this.keycap("↵"))
          .child(this.button("mock-submit", "Finish", { primary: true, disabled: me.busy, onClick: (cx) => this.submitMock(cx) }))));
    }
    const q = m.questions[me.pos];
    const flagged = me.flags.includes(me.pos + 1);
    const card = v_flex().gap(S.roomy).px(S.wide).pt(S.roomy).pb(S.wide)
      .child(this.rich("mq", q.prompt, { size: T.title, leading: 1.4, weight: 600, selectable: true }))
      .child(v_flex().gap(S.snug).children(q.options.map((o, i) =>
        this.optionRow(`mopt-${i}`, LETTERS[i], o, me.picks[me.pos] === LETTERS[i], (cx) => { this.pickMock(LETTERS[i], cx); cx.notify(); }))))
      .child(h_flex().gap(S.close).items_center().flex_wrap()
        .child(this.button("mock-prev", "← Back", { disabled: me.pos === 0, onClick: (cx) => { this.goMock(me.pos - 1, cx); cx.notify(); } }))
        .child(this.button("mock-flag", flagged ? "Marked unsure" : "Mark unsure", { primary: flagged,
          onClick: (cx) => { this.flagMock(cx); cx.notify(); } }))
        .child(div().flex_1())
        .child(!this.onLastQuestion()
          ? this.button("mock-next", "Next →", { primary: true, onClick: (cx) => { this.goMock(me.pos + 1, cx); cx.notify(); } })
          : h_flex().gap(S.close).items_center().child(this.keycap("↵"))
            .child(this.button("mock-finish", "Finish test", { primary: true, onClick: (cx) => { me.confirm = true; cx.notify(); } }))));
    const clock = over ? `Time's up · practice ${mmss(left)}` : `${mmss(left)} left`;
    const nav = h_flex().gap(S.tight).flex_wrap().children(m.questions.map((_q, i) => {
      const done = Boolean(me.picks[i]);
      const here = i === me.pos;
      const flag = me.flags.includes(i + 1);
      return h_flex().id(`nav-${i}`).w(S.link).h(S.link).flex_none().justify_center().items_center().rounded(S.snug)
        .cursor_pointer().border(here ? S.frame : S.line)
        .border_color(here ? PALETTE.accent : flag ? PALETTE.muted : PALETTE.line)
        .bg(done ? PALETTE.card : PALETTE.page).text_size(T.small).font_weight(done ? 700 : 400)
        .text_color(flag ? PALETTE.muted : done ? PALETTE.text : PALETTE.faint)
        .tooltip(`${done ? "Answered" : "Not answered"}${flag ? ", marked unsure" : ""}`)
        .on_click((_e, cx) => { this.goMock(i, cx); cx.notify(); })
        .child(String(i + 1));
    }));
    return v_flex().gap(S.base)
      .when(over, (el) => el.child(div().p(S.base).rounded(S.corner).border(S.line).border_color(PALETTE.muted)
        .text_size(T.label).line_height(1.5).text_color(PALETTE.muted)
        .child(`Time's up: your answers at ${m.minutes}:00 count. Keep going as practice, or finish.`)))
      .child(this.frame(PALETTE.accent, `Question ${me.pos + 1} of ${n}`, card, { note: clock, skill: `Mock test ${m.id}` }))
      .child(v_flex().gap(S.close)
        .child(nav)
        .child(h_flex().gap(S.close).items_center().flex_wrap()
          .child(div().text_size(T.small).text_color(PALETTE.muted).child(`${answered} of ${n} answered · ${me.flags.length} unsure`))
          .child(div().flex_1())
          .when(!this.onLastQuestion(), (el) => el.child(this.button("mock-finish-any", "Finish test", { onClick: (cx) => { me.confirm = true; cx.notify(); } }))))
        .when(Boolean(errorLine), (el) => el.child(errorLine)));
  }

  // The result, after the picks are marked: the score against the pass rule, each part, each miss and why.
  // `reopened`: brought back from the footer during the debrief, over the question being asked.
  resultStage(d, reopened = false) {
    const r = d.result;
    const c = r.passed === true ? PALETTE.good : r.passed === false ? PALETTE.bad : PALETTE.accent; // with its word
    const word = r.passed === null || r.passed === undefined ? "" : r.passed ? "Pass" : "Did not pass";
    const must = r.parts.filter((g) => g.all_right);
    const tally = [`${r.right} of ${r.total} overall`, ...must.map((g) => `${g.right} of ${g.total} ${g.name}`)].join(" · ");
    const body = v_flex().gap(S.base).px(S.wide).pt(S.roomy).pb(S.wide)
      .child(div().text_size(T.body).font_weight(700).child(tally))
      .when(Boolean(r.rule), (el) => el.child(div().text_size(T.label).text_color(PALETTE.muted).child(`The rule: ${r.rule}.`)))
      .when(Boolean(r.target), (el) => el.child(div().text_size(T.label).font_weight(700)
        .text_color(r.target?.met ? PALETTE.good : PALETTE.mid)
        .child(`Your target (${r.target?.mark}): ${r.target?.met ? "reached" : "not yet"}.`)))
      .when(Boolean(r.readiness), (el) => el.child(this.readinessLine(r.readiness)))
      .when(Boolean(r.overtime), (el) => el.child(div().text_size(T.label).text_color(PALETTE.muted).child(
        `After time ran out (practice only): ${r.overtime?.right} of ${r.total}, with ${plural(r.overtime?.changed ?? 0, "answer")} changed.`)))
      .child(v_flex().gap(S.snug).children(r.parts.map((g, i) => h_flex().id(`part-${i}`).items_center().flex_wrap().gap_x(S.base).gap_y(S.nudge)
        .child(div().flex_1().min_w(S.gauge).text_size(T.label).child(g.name + (g.all_right ? " (all must be right)" : "")))
        .child(div().w(S.gauge).flex_none().child(this.bar(`part-bar-${i}`, g.right / g.total,
          g.right === g.total ? PALETTE.good : g.all_right ? PALETTE.bad : PALETTE.mid, { full: g.right === g.total })))
        .child(div().w(S.count).flex_none().text_size(T.small).text_color(PALETTE.muted).child(`${g.right} of ${g.total}`)))));
    // One card per question: what was picked, the answer, and the rule that decides it (always last, so a miss ends
    // on the correction).
    const card = (x, id, kind) => {
      return v_flex().id(id).gap(S.snug).p(S.base).rounded(S.corner)
        .border(kind === "miss" ? S.frame : S.line).border_color(kind === "miss" ? PALETTE.bad : kind === "unsure" ? PALETTE.mid : PALETTE.line)
        .child(div().text_size(T.micro).text_color(PALETTE.faint)
          .child(`Question ${x.n} · ${x.part}${x.unsure ? " · marked unsure" : ""}`))
        .child(this.rich(`${id}-q`, x.prompt, { size: T.body, weight: 600, selectable: true }))
        .when(x.picked === "x", (el) => el.child(div().text_size(T.label).font_weight(700).text_color(PALETTE.bad).child("Not answered")))
        // A miss with no tracked idea behind it schedules nothing until the debrief adds one.
        .when(kind === "miss" && !(x.items ?? []).length, (el) => el.child(div().text_size(T.small).text_color(PALETTE.muted)
          .child("No recall check scheduled yet: the debrief adds this idea to your reviews.")))
        // Every option, as on the test: the answer in green, a wrong pick in red and dashed, the rest plain.
        .child(v_flex().gap(S.tight).children(x.options.map((o, i) => {
          const l = LETTERS[i];
          const isKey = l === x.key;
          const isPick = l === x.picked;
          const c = isKey ? PALETTE.good : isPick ? PALETTE.bad : PALETTE.line;
          const note = isKey && isPick ? "your pick: right" : isKey ? "the answer" : isPick ? "your pick" : "";
          return h_flex().id(`${id}-opt-${l}`).gap(S.base).items_center().px(S.base).py(S.snug).rounded(S.corner)
            .border(isKey ? S.frame : S.line).border_color(c).when(isPick && !isKey, (el) => el.border_dashed())
            .child(h_flex().w(S.link).h(S.link).flex_none().rounded(S.snug).justify_center().items_center()
              .bg(isKey || isPick ? c : PALETTE.page).border(S.line).border_color(isKey || isPick ? c : PALETTE.faint)
              .text_size(T.small).font_weight(700).text_color(isKey || isPick ? PALETTE.ink : PALETTE.muted).child(l.toUpperCase()))
            .child(div().flex_1().min_w(0).child(this.rich(`${id}-opt-${l}-text`, o,
              { size: T.label, colour: isKey || isPick ? PALETTE.text : PALETTE.muted })))
            .when(Boolean(note), (el) => el.child(h_flex().flex_none().gap(S.tight).items_center()
              .child(this.mark(isKey ? "tick" : "cross", c, T.small))
              .child(div().text_size(T.small).font_weight(700).text_color(c).child(note))));
        })))
        .child(this.prose(`${id}-why`, x.explanation));
    };
    const misses = r.misses.map((x, i) => card(x, `miss-${i}`, "miss"));
    const unsure = (r.unsure ?? []).map((x, i) => card(x, `unsure-${i}`, "unsure"));
    const sure = r.sure ?? [];
    const heading = (text) => div().text_size(T.label).font_weight(800).pt(S.snug).child(text);
    return v_flex().gap(S.base)
      .child(v_flex().rounded(S.radius).p(S.frame).bg(c)
        .child(h_flex().items_center().flex_wrap().gap_x(S.close).px(S.wide).py(S.close).min_h(S.band).text_color(PALETTE.ink)
          .child(div().text_size(T.display).line_height(1.2).font_weight(800).child(`Mock ${r.id}: ${r.right} of ${r.total}`))
          .child(div().flex_1())
          .when(Boolean(word), (el) => el.child(div().text_size(T.heading).font_weight(800).child(word))))
        .child(body.rounded_b(S.radius - S.frame).bg(PALETTE.card)))
      .child(heading(r.misses.length ? `Wrong: ${r.misses.length}` : "None wrong."))
      .children(misses)
      .when(unsure.length > 0, (el) => el.child(heading(`Right, but marked unsure: ${unsure.length}`))
        .child(div().text_size(T.small).text_color(PALETTE.muted).child("Read why each one is right, so a lucky guess turns into knowledge."))
        .children(unsure))
      .when(sure.length > 0, (el) => el.child(h_flex().items_center().gap(S.base).pt(S.snug)
          .child(div().text_size(T.label).font_weight(800).child(`Right: ${sure.length}`))
          .child(this.button("show-sure", this.showSure ? "Hide them" : "Show them",
            { onClick: (cx) => { this.showSure = !this.showSure; cx.notify(); } })))
        .when(Boolean(this.showSure), (el2) => el2.children(sure.map((x, i) => card(x, `sure-${i}`, "sure")))))
      .child(reopened
        ? h_flex().gap(S.close).items_center().pt(S.hair).child(div().flex_1()).child(this.keycap("↵"))
          .child(this.button("result-back", d.phase === "closed" ? "Back to the summary" : "Back to the question", { primary: true, onClick: (cx) => { this.showResult = false; cx.notify(); } }))
        : this.continueRow(r.misses.length || unsure.length
          ? "Read them through. Continue, and Claude goes over the wrong ones, then the unsure ones, with you."
          : "Read them through, then continue."));
  }

  // A question from Claude that is not graded: which topic, how long, ready for the mock.
  promptStage(d) {
    const p = d.prompt;
    const open = this.promptOpen();
    const mine = p.terminal === this.terminal();
    const status = p.answer ? `Answered ${p.via === "panel" ? "here" : "in the chat"}: ${plain(p.answer)}`
      : !mine ? "This question belongs to another session." : this.promptBusy ? "Sending…" : null;
    const card = v_flex().gap(S.roomy).px(S.wide).pt(S.roomy).pb(S.wide)
      .child(this.rich("pq", p.question, { size: T.title, leading: 1.4, weight: 600, selectable: true }))
      .when(p.options.length > 0, (el) => el.child(v_flex().gap(S.snug).children(p.options.map((o, i) => h_flex().id(`pick-${i}`).gap(S.base).items_center().px(S.base).py(S.close)
        .rounded(S.corner).border(S.line).border_color(p.answer === o ? PALETTE.muted : PALETTE.line)
        .bg(p.answer === o ? PALETTE.card : PALETTE.page)
        .when(open, (el) => el.cursor_pointer().hover((s) => s.bg(PALETTE.hover)))
        .on_click((_e, cx) => this.answerPrompt(o, cx))
        .child(this.keycap(String(i + 1)))
        .child(div().flex_1().min_w(0).child(this.rich(`pick-${i}-text`, o, { size: T.body, colour: open || p.answer === o ? PALETTE.text : PALETTE.faint })))))))
      .when(Boolean(p.free) && open, (el) => el.child(v_flex().gap(S.close)
        .child(this.box(this.promptBox, PALETTE.muted))
        .child(h_flex().child(div().flex_1()).child(this.button("prompt-send", "Send", {
          primary: Boolean(this.promptBox.value().trim()), disabled: !this.promptBox.value().trim(),
          onClick: (cx) => this.answerPrompt(this.promptBox.value().trim(), cx) })))))
      .when(Boolean(status), (el) => el.child(div().text_size(T.label).font_weight(700).text_color(p.answer ? PALETTE.good : PALETTE.muted).child(status)))
      .when(Boolean(p.answer), (el) => el.child(this.continueRow("Claude takes it from here. If nothing comes, continue.", false)))
      .when(Boolean(this.promptError), (el) => el.child(div().text_size(T.small).text_color(PALETTE.bad).child(this.promptError)));
    return this.frame(PALETTE.muted, "From your tutor", card, { note: "not marked" });
  }

  // The goal, then the skills. Each skill row: its name and when its earliest idea is next reviewed, then one mark
  // per tracked idea (the four in IDEA: shape and colour) and how many are retained. Fixed columns, so nothing moves.
  skillMap(d) {
    const shown = this.mapShown();
    const head = h_flex().id("map-toggle").items_center().flex_wrap().gap_x(S.close).gap_y(S.nudge).cursor_pointer()
      .on_click((_e, cx) => { this.showMap = !shown; cx.notify(); })
      .child(div().text_size(T.label).font_weight(800).child("Skills"))
      .child(div().text_size(T.small).text_color(PALETTE.muted)
        .child(retainedLine(d.retained, d.tracked)))
      .child(div().flex_1())
      .child(div().text_size(T.small).text_color(PALETTE.faint).child(shown ? "hide" : "show"))
      .child(this.keycap("m"));
    const goal = d.mission ? h_flex().gap(S.close).items_start().p(S.base).rounded(S.corner).border(S.line).border_color(PALETTE.muted)
      .child(this.mark("star", PALETTE.accent, T.lead))
      .child(v_flex().flex_1().min_w(0).gap(S.hair)
        .child(div().text_size(T.micro).font_weight(700).text_color(PALETTE.muted).child("YOUR GOAL"))
        .child(div().text_size(T.label).line_height(1.5).text_color(PALETTE.text).child(d.mission.charAt(0).toUpperCase() + d.mission.slice(1)))) : null;
    if (!shown) return v_flex().gap(S.snug).when(Boolean(goal), (el) => el.child(goal)).child(head);
    const right = S.when * 2.6; // the right-hand column, on both lines
    const ideaMark = (st, size) => { const [svgName, role] = IDEA[st] ?? IDEA.new; return this.mark(svgName, PALETTE[role], size); };
    const rows = d.skills.map((s, i) => {
      const gap = s.due_in;
      const late = gap !== null && gap < 0;
      const review = gap === null ? "" : late ? `overdue by ${plural(-gap, "day")}` : gap === 0 ? "due today"
        : gap === 1 ? "due tomorrow" : `due in ${gap} days`;
      return v_flex().id(`skill-${i}`).gap(S.tight).py(S.snug).when(i > 0, (el) => el.border_t(S.rule).border_color(PALETTE.line))
        .child(h_flex().gap(S.base).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(T.label).font_weight(600).child(s.name))
          .child(h_flex().w(right).flex_none().justify_end().text_size(T.small).font_weight(late ? 700 : 400)
            .text_color(late ? PALETTE.bad : PALETTE.faint).child(review)))
        .child(h_flex().gap(S.base).items_center()
          .child(s.idea_states?.length
            ? h_flex().flex_1().flex_wrap().gap(S.tight).children(s.idea_states.map((st, n) =>
              h_flex().id(`idea-${i}-${n}`).flex_none().tooltip(`${IDEA[st]?.[2]}: ${IDEA[st]?.[3]}`).child(ideaMark(st, T.body))))
            : div().flex_1().text_size(T.small).text_color(PALETTE.faint).child(
              s.by_mocks ? "Scored from timed mock papers, not ideas" : "No ideas yet: they come with its first lesson"))
          .child(h_flex().w(right).flex_none().justify_end().text_size(T.small).text_color(PALETTE.muted)
            .child(s.tracked ? `${s.retained} of ${s.tracked} retained` : "")));
    });
    // The key, in the same marks.
    const legend = h_flex().flex_wrap().gap_x(S.roomy).gap_y(S.nudge).items_center().text_size(T.small).text_color(PALETTE.muted)
      .child(div().text_color(PALETTE.faint).child("One mark per tracked idea:"))
      .children(Object.entries(IDEA).map(([k, [, , word, tip]]) => h_flex().id(`key-${k}`).gap(S.tight).items_center().tooltip(tip)
        .child(ideaMark(k, T.body)).child(word)));
    return v_flex().gap(S.snug).when(Boolean(goal), (el) => el.child(goal)).child(head)
      .child(legend)
      .child(v_flex().children(rows));
  }

  footerBar(inner) {
    return h_flex().w_full().border_t(S.rule).border_color(PALETTE.line).bg(PALETTE.page).child(inner);
  }

  actions() {
    const d = this.data;
    const live = Boolean(d) && d.phase !== "closed" && !this.sent;
    const asking = live && d.phase === "question";
    const link = (id, label, tip, enabled, onClick) => h_flex().id(id).px(S.close).h(S.link).items_center().rounded(S.pill)
      .text_size(T.small).font_weight(600).text_color(enabled ? PALETTE.muted : PALETTE.faint).tooltip(tip)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(PALETTE.hover).text_color(PALETTE.text)))
      .on_click((_e, cx) => { if (enabled) onClick(cx); })
      .child(label);
    const lesson = live && d.phase === "lesson";
    if (["mock", "mock-result", "prompt"].includes(d?.phase)) { // no hints in a test or its result; a prompt is answered above
      const pick = d.prompt?.options?.length;
      const keys = { prompt: this.waitingOnClaude() ? [["↵", "continue"]] : [...(pick ? [[`1–${pick}`, "choose"]] : []),
        ...(d.prompt?.free ? [["↵", "write"]] : [])], "mock-result": [["↵", ""]] }[d.phase]
        ?? [["A–D", "answer"], ["← →", "move"], ["F", "unsure"],
          ...(this.onLastQuestion() ? [["↵", "finish"]] : [])];
      return this.footerBar(
        h_flex().w_full().max_w(S.column).mx_auto().gap(S.tight).px(S.wide).py(S.close).items_center().flex_wrap()
          .text_size(T.micro).text_color(PALETTE.faint)
          .when(this.home, (el) => el.child(link("topics", "Topics", "Leave without closing: back to your topics.", true, (cx) => this.finish(cx))))
          .child(div().flex_1())
          .children(keys.flatMap(([k, what], i) => [this.keycap(k), div().pr(i < keys.length - 1 ? S.tight : 0).child(what)]))
          .when(d.phase === "mock-result", (el) => el.child(this.button("footer-continue", "Continue", { primary: true,
            disabled: Boolean(this.sent), onClick: (cx) => this.carryOn(cx) })))); // always in sight, however long the list
    }
    const keys = lesson ? (this.typing ? [["↵", "ask"], ["Esc", "leave box"]] : [["↵", "ready for questions"]])
      : this.typing
      ? [["↵", "send"], ["⇧↵", "new line"], ["Esc", "shortcuts"]]
      : [...(this.choicesHidden() ? [["space", "choices"]] : choices(d?.question).length ? [["A–D", "answer"]] : []),
        ...(this.predicting() ? [] : [["1–3", "how sure"]]), ["↵", boxOf(d) && !this.hasAnswer() ? "write" : "send"]];
    if (!this.typing) keys.push(...(asking ? [["?", "hint"]] : []), ...(d?.last ? [["V", "last answer"]] : []));
    // A link's word, not its hover shape, lines up with the cards: the row gives up a link's side padding, and the
    // key hints take the same padding, so both rows keep to the column's edges when the hints wrap under the links.
    return this.footerBar(
      h_flex().w_full().max_w(S.column).mx_auto().gap_x(S.hair).gap_y(S.tight).px(S.wide - S.close).py(S.close).items_center().flex_wrap()
        .when(d?.phase !== "closed", (el) => el // a closed session has nothing to ask for help on, or to end
          .children(HELP.map(([label, text, tip], i) => link(`help-${i}`, label, tip, asking, (cx) => this.say(text, cx))))
          .child(link("end", "End session", "Close the session: summary and next review dates.", live, (cx) => this.say("stop", cx))))
        .when(Boolean(d?.result), (el) => el.child(link("results", this.showResult ? "Hide mock results" : "Mock results",
          "Today's mock: the score, and why each answer is right or wrong.", true, (cx) => { this.showResult = !this.showResult; cx.notify(); })))
        .when(this.home, (el) => el.child(link("topics", "Topics", "Leave without closing: back to your topics.", true, (cx) => this.finish(cx))))
        .child(div().flex_1())
        .when((asking || lesson) && !this.showResult, (el) => el.child(h_flex().gap(S.tight).px(S.close).items_center().flex_wrap().text_size(T.micro).text_color(PALETTE.faint)
          .children(keys.flatMap(([k, what], i) => [this.keycap(k), div().pr(i < keys.length - 1 ? S.tight : 0).child(what)])))));
  }

  // The top bar is the app's, so the strip keeps the theme's colours and the button the size of its neighbours:
  // it does not grow with the panel's zoom. The button itself is a piece of the board.
  launcherView() {
    const t = theme();
    return h_flex().id("tutor-launch").size_full().items_center().justify_center().bg(t.chrome)
      .border_b_1().border_color(t.border).child(
        h_flex().id("tutor-open").h(26).px(10).gap(6).items_center().rounded(99).cursor_pointer()
          .bg(PALETTE.page).border(1.5).border_color(PALETTE.line).hover((s) => s.border_color(PALETTE.text))
          .font_family(FONT).text_size(13).font_weight(700).text_color(PALETTE.text)
          .tooltip("Tutor: your topics and practice sessions")
          .on_click(() => openTutorTab())
          .child(svg("mods/tutor/tutor.svg").size(14).text_color(PALETTE.accent))
          .child("Tutor"));
  }

  homeView(root) {
    const list = this.topicList;
    const card = (x, i) => {
      const busy = this.starting === x.slug;
      const dueChip = x.due ? this.chip(`${x.due} due`, PALETTE.mid) // a finished topic has reviews too
        : x.finished ? this.chip("finished", PALETTE.good) : x.tracked ? this.chip("up to date", PALETTE.good) : this.chip("just started", PALETTE.muted);
      const facts = [retainedLine(x.retained, x.tracked),
        ...(x.skills ? [`${x.at_target} of ${plural(x.skills, "skill")} ${x.target_word ?? "fully retained"}`] : []),
        x.days_since === null ? "not practised yet" : `last practised ${ago(x.days_since)}`];
      return v_flex().id(`home-${x.slug}`).gap(S.close).p(S.roomy).rounded(S.radius).border(S.frame).border_color(PALETTE.line)
        .cursor_pointer().hover((s) => s.border_color(PALETTE.accent))
        .on_click((_e, cx) => this.start(x.slug, cx))
        .child(h_flex().items_center().gap(S.snug)
          .child(div().flex_1().min_w(0).text_size(T.lead).font_weight(700).child(x.topic))
          .child(dueChip))
        .child(this.retainedBar(`home-bar-${i}`, x))
        .child(h_flex().items_center().flex_wrap().gap_x(S.base).gap_y(S.nudge).text_size(T.micro).text_color(PALETTE.faint)
          .children(facts.map((f) => div().child(f)))
          .when(Boolean(x.deadline), (el) => el.child(div().text_color(PALETTE.accent).child(`${plural(x.deadline.days, "day")} to ${x.deadline.label}`)))
          .child(div().flex_1())
          .child(busy ? this.spinner(PALETTE.accent)
            : h_flex().gap(S.tight).items_center().child(this.keycap(String(i + 1)))
              .child(div().text_size(T.label).font_weight(700).text_color(PALETTE.accent).child("Practise →"))));
    };
    const due = (list ?? []).reduce((n, x) => n + x.due, 0);
    return root.child(v_flex().id("home").flex_1().min_h(0).overflow_y_scrollbar().child(
      v_flex().w_full().max_w(S.column).mx_auto().px(S.wide).py(S.deep).gap(S.base)
        .child(h_flex().items_start().flex_wrap().gap(S.close).child(this.hero("Tutor")).child(div().flex_1()).child(this.themeControl()).child(this.zoomControl()))
        .child(div().text_size(T.label).text_color(PALETTE.muted).pt(S.nudge).pb(S.tight).child(
          !list ? (this.error ? "Your topics could not be read. You can still start a new one." : "Loading your topics…") : !list.length ? "No topics yet. Start your first one below."
            : due ? `${plural(due, "review")} waiting across your topics. Pick one to practise.` : "Nothing is due. Pick a topic to go further."))
        .when(Boolean(this.error), (el) => el.child(div().text_size(T.small).text_color(PALETTE.bad).child(this.error)))
        .children((list ?? []).map(card))
        .when(Boolean(list || this.error), (el) => el.child(h_flex().gap(S.close).items_center().pt(S.nudge)
          .child(this.button("new-topic", "Learn something new", { primary: !list?.length, disabled: Boolean(this.starting),
            onClick: (cx) => this.start(null, cx) }))
          .child(this.starting === NEW_TOPIC ? this.spinner(PALETTE.accent) : this.keycap("n"))))
        .child(div().pt(S.snug).text_size(T.micro).text_color(PALETTE.faint)
          .child("A session opens Claude underneath this pane. Ending it brings you back here."))));
  }

  render() {
    Object.assign(PALETTE, THEMES[themeNow()]);
    if (this.launcher) return this.launcherView();
    const zoom = zoomNow();
    T = atZoom(TYPE, zoom);
    S = atZoom(SPACE, zoom);
    const d = this.data;
    const root = v_flex().id("tutor").on_size_change((size) => { this.height = size.height; }).track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().bg(PALETTE.page).text_color(PALETTE.text).font_family(FONT).text_size(T.body);
    if (this.home && !this.session) return this.homeView(root);
    if (this.home && !d) {
      return root.items_center().justify_center().gap(S.close).p(S.deep)
        .child(this.spinner(PALETTE.accent, T.title))
        .child(div().text_size(T.label).text_color(PALETTE.muted).child("Starting Claude and opening your session…"))
        .child(div().text_size(T.small).text_color(PALETTE.faint).child("If Claude asks you something in its own pane, answer it there."))
        .child(this.button("cancel", "Cancel", { onClick: (cx) => this.finish(cx) }));
    }
    if (!d) {
      return root.items_center().justify_center().gap(S.snug).p(S.deep)
        .child(div().text_size(T.heading).font_weight(800).child("Tutor"))
        .child(div().text_size(T.small).text_color(this.error ? PALETTE.bad : PALETTE.muted)
          .child(this.error ?? "Waiting for a tutoring session. Start one with /tutor:tutor <topic>."));
    }
    const term = this.terminal();
    const gone = term && term !== "default" && terminals().length && !this.alive();
    const topics = ["open", "closed", "map"].includes(d.phase) ? this.topics(d) : null;
    const page = v_flex().w_full().max_w(S.column).mx_auto().px(S.wide).py(S.roomy).gap(S.wide)
      .when(Boolean(gone), (el) => el.child(h_flex().child(this.chip("The Claude session for this panel has ended.", PALETTE.muted))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(T.small).text_color(PALETTE.bad).child(this.error)))
      .child(this.stage(d))
      .when(d.phase !== "mock", (el) => el.child(this.skillMap(d)))
      .when(Boolean(topics), (el) => el.child(topics));
    return root
      .when(Boolean(d.slug), (el) => el.child(this.header(d))) // a prompt before any topic has no header
      .child(v_flex().id("body").flex_1().min_h(0).overflow_y_scrollbar().child(page))
      .child(this.actions());
  }
}
