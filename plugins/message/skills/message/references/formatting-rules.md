# Gmail Email Formatting Rules - Complete Reference

> **Note:** What Gmail's own HTML looks like, for auditing `scripts/transform-gmail.ts`, which decides what the build emits. For the fragment format, see SKILL.md. For the mail-app payload, see outlook-formatting.md.

## CSS Styling (Gmail Exact Match)

```css
body {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  line-height: 19.5px;
  color: rgb(34, 34, 34);
}
```

The preview uses these values for Gmail's body text (`templates/shell.html`). They were read from Gmail's compose window.

## Spacing Rules

Gmail wraps each line in a `<div>` and writes a blank line as `<div><br></div>`. The
transform emits the same (it is what separates two paragraphs), with no CSS margins.

- One blank line between paragraphs, and before a heading
- NO blank line after a heading: the text under it sits flush. The spacer decision is
  made on marked's semantic output, before headings and paragraphs are both
  flattened to `<div>`

```html
<div>Previous paragraph text</div>
<div><br></div>
<div><font size="4"><b>Project Title - $2,500</b></font></div>
<div>Description starts here on the next line...</div>
```

### Around Lists

- Gmail: NO spacer before or after `<ul>`/`<ol>`. Gmail's compose applies
  its own ~1em list margins on paste, so a `<div><br></div>` spacer would
  double the gap (confirmed by real-paste testing 2026-07-12).
- Mail app: one `&nbsp;` spacer paragraph before and after the list -
  its lists carry inline `margin: 0`, so the spacer IS the gap there.

### Line Breaks Within a Paragraph

- A single newline in the Markdown source is a real line break (`<br>`) in
  every destination (`marked` runs with `breaks: true`). Sign-offs like
  `Best,` / `Alex` stay on two lines.
- Multi-line code blocks keep their line breaks as `<br>` and their indentation
  as `&nbsp;` inside the monospace `<div>` - a literal `\n` would render as a
  space, and leading or repeated spaces would collapse.

## Tables: numeric columns

Columns whose body cells are all numbers are handled automatically by
`applyNumericColumns()` in `scripts/numeric-columns.ts`, shared with the other
email payload. Body cells are right-aligned in a monospaced font with tabular
figures; the header cell is right-aligned but keeps the normal font.

- **What counts as numeric:**
  - plain numbers, decimals and thousands separators: `1,200.50`
  - currency symbols or codes: `$6,000`, `A$90`, `AUD 1,200`, `1,200 AUD`
  - negatives: `-12`, `-$1,200`. Accounting brackets count as negatives and are
    rewritten with a leading minus that goes before any symbol or code:
    `(1,200)` becomes `-1,200`, `($1,200)` becomes `-$1,200`, `(12%)` becomes `-12%`,
    `(AUD 1,200)` and `AUD (1,200)` become `-AUD 1,200`, and `(1,200) AUD` becomes
    `-1,200 AUD`. A cell holding markup, and every text column, is left as written.
  - percentages: `+4.5%`
  - unit suffixes: `45k`, `$1.2m`, `3.4bn`
- **How the column is judged:** only the body cells decide, not the header. Empty cells
  and a lone `-` are skipped. One text cell in the column keeps it a text column.
- **Alignment marks win:** an explicit Markdown alignment (`:--`, `:-:`, `--:`) on a
  numeric column is used instead of right alignment, and the mono font still applies.
- **Left alone:** a text column takes only its own alignment mark, and a table you styled
  by hand is not touched.

Each Gmail body cell gets
`font-family: ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', 'Courier New', monospace;
font-size: 12px; font-variant-numeric: tabular-nums;` (`GMAIL_MONO`). 12px mono matches
Gmail's 13px Arial body optically.

## Structure Rules

### Avoid Auto-Generated Appearance

- NO horizontal rules (`<hr>`)
- NO numbered headings (1. 2. 3.)
- NO `<h1>`, `<h2>`, etc. tags - a heading is `<b>`, inside `<font size="6">` (h1) or
  `<font size="4">` (h2), which is what Gmail's own size menu writes
- NO excessive structure - let prose flow naturally

### When to Use Bullet Lists

Use bullet lists ONLY when genuinely listing:

- Feature sets
- Multiple distinct options
- Requirements or deliverables

Do NOT use bullets for:

- General information that reads as prose
- Single items
- Sequential steps (use prose instead)

## Lists, Quotes, and Formatting (Critical for Gmail Paste)

Gmail's paste handler requires proper HTML elements. Using `&bull;` entities or manual `1. 2. 3.` numbering with `<br>` tags will paste as **plain text**, not formatted lists.

**Important:** the transform leaves `<ul>`, `<ol>` and `<li>` bare. Gmail strips inline styles on them, and any `<style>` block, and applies its own defaults. The proper HTML tags are what matters for paste.

### Bullet Lists

```html
<ul>
<li>First item</li>
<li>Second item</li>
</ul>
```

### Numbered Lists

```html
<ol>
<li>First step</li>
<li>Second step</li>
</ol>
```

### Quote Blocks

Use `<blockquote>` with Gmail's exact `gmail_quote` class and styling:

```html
<blockquote class="gmail_quote" style="margin: 0px 0px 0px 0.8ex; border-left: 1px solid rgb(204, 204, 204); padding-left: 1ex;">
Quoted text here.
</blockquote>
```

This is Gmail's **native** quote format - extracted directly from the compose window.

### Indented Text (no border)

Different from quotes - uses `<blockquote>` with left margin only:

```html
<blockquote style="margin: 0 0 0 40px; border: none; padding: 0px;">
Indented text here.
</blockquote>
```

### Strikethrough

```html
<strike>Struck-through text</strike>
```

### Links

Use `<a>` with Gmail's default blue:

```html
<a href="https://example.com" style="color: rgb(17, 85, 204);">Link text</a>
```

### Font Sizes (rarely needed in professional emails)

Gmail uses the HTML `<font size>` attribute:

```html
<font size="1">Small</font>     <!-- ~10px -->
<font size="4">Large</font>     <!-- ~18px -->
<font size="6">Huge</font>      <!-- ~32px -->
```

Default body text has no size attribute (renders at 13px with our CSS).

### Bold, Italic, Underline

```html
<b>Bold text</b>
<i>Italic text</i>
<u>Underlined text</u>
```

### What NOT to Use

| Wrong | Right |
|-------|-------|
| `&bull; Item<br>` | `<ul><li>Item</li></ul>` |
| `1. Step one<br>` | `<ol><li>Step one</li></ol>` |
| `> Quote text` | `<blockquote class="gmail_quote" ...>text</blockquote>` |
| Plain URL text | `<a href="..." style="color: rgb(17, 85, 204);">text</a>` |
| `<del>text</del>` | `<strike>text</strike>` |

## Tone Guidelines

### Natural Writing

- Vary sentence structure
- Use contractions where appropriate
- Match the recipient's tone
- Avoid corporate jargon

### Avoid Repetition

When replying to an email thread:

- Read the previous emails
- Do NOT reuse the same phrases
- Find fresh ways to express similar sentiments

## File Organisation

### Naming Convention

```
YYYY-MM-DD_recipient_subject.fragment.md     (source - Claude writes/edits)
YYYY-MM-DD_recipient_subject.html            (output - build script writes)
```

### Save Location

```
drafts/
```

This is the default; a project overrides it by naming its own drafts directory in CLAUDE.md or AGENTS.md.
