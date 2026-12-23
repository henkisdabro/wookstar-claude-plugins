# Notice

The tutor plugin is MIT-licensed, like the rest of this repository. It adapts two MIT-licensed skills, ships one font, and borrows ideas from a third project.

## Adapted under the MIT licence

| Skill | From | What was adapted |
|---|---|---|
| `socratic-tutor` | [janestreet/agent_skills](https://github.com/janestreet/agent_skills) | Asking "quick answer or proper session?" first, the Socratic questioning, strict evidence for a grade, devil's advocate, tracked misconceptions, the final check and the progress map |
| `teach` | [mattpocock/skills](https://github.com/mattpocock/skills) | The mission, trusted sources, retrieval with spacing and interleaving, knowledge before questions, reference sheets and a glossary |

Both were rewritten for this plugin. The script that owns the state and the review schedule, the cards, the mock tests and the Herdr panel are its own.

Copyright (c) 2026 Jane Street Group, LLC (`socratic-tutor`)
Copyright (c) 2026 Matt Pocock (`teach`)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Font

The Herdr panel ships Atkinson Hyperlegible Next, Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors, under the SIL Open Font License 1.1. The licence is beside the font files, in [`herdr/tutor/fonts/`](./herdr/tutor/fonts/LICENSE-AtkinsonHyperlegibleNext.txt).

## Ideas only

[LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist (AGPL-3.0) gave ideas, and no text or code: predict, teach one step, then check it; writing the path before teaching; a starting check that begins high; a repair matched to the kind of miss; the smallest hint first; and aiming for four answers in five right without help. They are put into this plugin's own words and code.
