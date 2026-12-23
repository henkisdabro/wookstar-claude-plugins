# Visuals

Draw when the idea is spatial or a process: a topology, a flow, a sequence, a structure, an anatomy. A sentence that says it faster wins. Every label on a drawing is a claim, sourced like any other (core rule 9).

1. **Pick the lightest form that shows the mechanism**, and label the arrows with what moves along them.
   - **Text diagram**: box-drawing characters in a code block, at most 70 columns so it fits a phone. Up to about eight parts.
   - **Chart**: figures over time or across categories, drawn with `mcp__easel__chart` where that tool exists.
   - **HTML figure**: more than eight parts, a path that needs colour to stand out, or an exact layout. One self-contained page with an inline SVG (`viewBox`, `currentColor`, the studied path in one colour, a caption stating what the figure shows), saved as `visuals/<name>.html` in the topic folder and opened in the browser. Publish it, as a private artifact, only when the learner asks for that (read the claude-artifacts `guide` first, then `publish_files`).
2. **Simulator**, only when operating it is the exercise (drop a link, change a setting, watch the effect): an HTML page as above. The question goes through `ask`, graded as usual.
3. **Printable sheet**, for a lesson longer than a phone screen or once a brain dump is corrected: copy [../assets/sheet.html](../assets/sheet.html), keep its style and section types, and replace the content with the lesson or the learner's sheet, adding a figure when the skill has a mechanism. Save as `visuals/lesson-<skill-id>-<n>.html` or `visuals/sheet-<skill-id>.html` and open it as above.
