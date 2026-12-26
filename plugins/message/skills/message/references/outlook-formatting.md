# Mail App Formatting Reference (Outlook, Apple Mail, Thunderbird)

> **Note:** For auditing `scripts/transform-outlook.ts`, which decides what the build emits; the snippets here show its output. For the fragment format, see SKILL.md.

Every element carries inline styles, because Outlook's Word engine strips `<style>`.

**Paste results, tested 20261201** (macOS Mail, Outlook on the web): both keep quotes,
nested lists, tables with numeric alignment and links. Outlook on the web drops the font on a
`<div>` (so a code block carries its mono font on the inner `<code>`). Its default paste mode
("Paste text and merge format") keeps bold, italic and underline but drops every strikethrough
form - except from a paste its editor (roosterjs) takes for Word desktop. So a draft with a
strikethrough goes on the clipboard as a Word desktop document (`mailAppHtml()` in
`scripts/client/clipboard.js`); that path keeps the strike but doubles the gap around lists and
loosens line spacing in Outlook on the web, which is why other drafts are copied as they are.

## Paragraphs

### Body Text

```html
<p style="font-family: Aptos, Calibri, Arial, sans-serif; font-size: 11pt; color: #000000; margin: 0; mso-line-height-rule: exactly; line-height: 115%;">Text content here.</p>
```

### Blank Line (Spacing)

```html
<p style="font-family: Aptos, Calibri, Arial, sans-serif; font-size: 11pt; color: #000000; margin: 0;">&nbsp;</p>
```

**Spacing rules (as enforced by the transform):**

- Single blank line (`&nbsp;` spacer paragraph) between consecutive paragraphs -
  paragraphs carry `margin: 0`, so the spacer is the only source of the gap
  (this is also what separates the sign-off "Best,/Alex" from the paragraph
  above it)
- Single blank line before headings; NO blank line after a heading - the text
  under a heading sits flush
- Single blank line before and after tables, bullet/numbered lists, blockquotes
  and code blocks - one spacer per boundary, and none of these carries its own
  margin, so a list followed by a table still gets exactly one blank line

## Headings

### Main Heading (14pt)

```html
<p style="font-family: Aptos, Calibri, Arial, sans-serif; font-size: 14pt; font-weight: bold; color: #000000; margin: 0; mso-line-height-rule: exactly; line-height: 115%;">Heading Text</p>
```

### Sub-heading (12pt)

```html
<p style="font-family: Aptos, Calibri, Arial, sans-serif; font-size: 12pt; font-weight: bold; color: #000000; margin: 0; mso-line-height-rule: exactly; line-height: 115%;">Sub-heading Text</p>
```

A level 3 to 6 heading is a bold 11pt line.

## Tables

### Table Structure

```html
<table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse; border: 1px solid #999999; font-family: Aptos, Calibri, Arial, sans-serif; font-size: 11pt;">
```

Every cell, header or body, has `border: 1px solid #999999; padding: 8pt` and the body font;
a header cell adds `font-weight: bold; background-color: #f2f2f2`.

### Numeric columns

Detected and restyled as in Gmail: `references/formatting-rules.md` ("Tables: numeric columns").

The cell swaps its Aptos font for
`font-family: Consolas, 'SF Mono', Menlo, 'Liberation Mono', 'Courier New', monospace;
font-size: 10pt; font-variant-numeric: tabular-nums;` (`OUTLOOK_MONO`). The font has to be
on the cell itself, because the Word engine ignores inherited and `<style>` fonts, and
10pt Consolas matches 11pt Aptos optically.

## Lists

```html
<ul style="margin: 0; padding-left: 20pt; font-family: Aptos, Calibri, Arial, sans-serif; font-size: 11pt; color: #000000;">
<li style="margin: 0; font-family: Aptos, Calibri, Arial, sans-serif; font-size: 11pt; color: #000000; mso-line-height-rule: exactly; line-height: 115%;">Item</li>
</ul>
```

A numbered list is the same with `<ol>`.

## Everything else

- **Links:** `color: #0563c1; text-decoration: underline`
- **Quotes:** a `<div>` with `border-left: 3px solid #999999; padding-left: 10pt`
- **Code:** `'Courier New', Consolas, monospace` at 10pt on `#f4f4f4`
- **Horizontal rules** are stripped
- **Colours beyond these** (a highlighted row, a warning line) are the author's own raw HTML. An
  element with a `style` attribute is left as written.
