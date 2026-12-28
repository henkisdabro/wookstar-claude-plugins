# Sources and model eras

Evidence behind the patterns, and which models produce which tells. Read when you need to justify a flag, date a text, or update the skill. Last checked 2026-12-28.

## Primary sources

| Source | What it is | Supports |
|---|---|---|
| [Wikipedia: Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing), with its [Style](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing/Style) and [Markup](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing/Markup) subpages | Field guide kept by WikiProject AI Cleanup, built from thousands of real examples. Strongest on encyclopedic and biographical text | Most of #1-35; the historical/era labels; signs of human writing; ineffective indicators |
| [Graphite, "AI Tells"](https://graphite.io/five-percent/research/ai-tells) (16 September 2026), [Opus 5.5 update](https://graphite.io/five-percent/research/ai-tells-opus-5-5-update) (1 October 2026), [Gemini 4 Argon update](https://graphite.io/five-percent/research/ai-tells-gemini-4-argon-update) (21 October 2026) | 10,000 pre-ChatGPT web articles against articles on the same topics from each of up to eleven models. Data downloadable under a Creative Commons licence. A company report, not peer-reviewed; web articles only, so chat replies and edit summaries are not covered. No per-model update after 21 October 2026 (checked 28 December 2026) | 2026 vocabulary (#7), corrective framing (#9, #20), #33, #36-39, em dash rates (#13), human-side signs |
| [Anthropic, Prompting Claude Fable 5.1](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1) | Vendor guidance naming "mannered prose" and denser prose as known habits of its own model | #36, #39 |
| [Anthropic, Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) (model released 9 November 2026) | Vendor guidance for final reports: a "communicating clearly" prompt (plain words, no terms coined during the work, short sentences) made reports less dense and cut semicolons in Anthropic's testing. Does not repeat the mannered-prose warning. Warns that a hard limit such as 20 words a sentence makes its prose choppy | #39 (final reports and handovers) |
| [Anthropic, Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) | Vendor guidance: more concise than Opus 5.5, in rare cases too terse, and it wrote more naturally once rules to drop grammar for brevity were removed. Names no new tell | Rhythm: a clipped rewrite is not a human one |
| [Reinhart et al., "Do LLMs write like humans?", PNAS 2025](https://www.pnas.org/doi/10.1073/pnas.2422455122) | Biber-feature comparison of human and model text across genres | #3 (participial clauses 2-5x), #39 (nominalisations 1.5-2x), instruction tuning as the cause |
| [Rallapalli et al., Findings of EMNLP 2026](https://aclanthology.org/2026.findings-emnlp.1375.pdf) | Biber features across 11 older models and 8 genres. Prompting for human-like text barely moved the main differences, and genre shaped style more than the source did | #3, #39; judge a text against its own genre |
| [Systematic analysis of linguistic features, arXiv 2606.04177](https://arxiv.org/abs/2606.04177) (revised October 2026) | 284 features, 30 models, 10 domains. Many proposed indicators depend on model and domain; only lexical-richness measures held up throughout | Clusters, not single hits |
| [Beyond "AI Language", arXiv 2608.06589](https://arxiv.org/abs/2608.06589) (August 2026) | The same prompts given to 2024 and 2026 models: a shift between generations, plus a separate profile for each model. Contractions run from 1,200 to over 30,000 per million words among 2026 models | Model-specific tells; contractions as a weak human sign |
| [StoryScope, arXiv 2604.03136](https://arxiv.org/abs/2604.03136) (revised August 2026) | 61,608 stories. AI fiction can be told apart by plot choices alone: it over-explains themes and prefers tidy, single-track plots | Fiction only; no pattern here covers it |
| [Kobak et al., "Delving into LLM-assisted writing in biomedical publications through excess vocabulary", Science Advances 2025](https://www.science.org/doi/10.1126/sciadv.adt3813) | Excess-word analysis of 15 million PubMed abstracts, 2010-2024 | #7 (2023-24 vocabulary); [word list](https://github.com/berenslab/llm-excess-vocab) |
| [Juzek and Ward, "Why Does ChatGPT 'Delve' So Much?", COLING 2025](https://arxiv.org/abs/2412.11385) | Traces lexical overuse to learning from human feedback | #7 (why the words exist, and why they shift between versions) |
| [Freeburg, "The Last Fingerprint: How Markdown Training Shapes LLM Prose", arXiv 2026](https://arxiv.org/abs/2603.27006) | Suppression experiment across twelve models | #13 (em dash as Markdown leakage and fine-tuning fingerprint) |
| [Russell, Karpinska and Iyyer, ACL 2025](https://aclanthology.org/2025.acl-long.267/) | People who use ChatGPT heavily detect AI text accurately; they key on vocabulary, formulaic structure and lack of originality | The skill's premise: clusters of style tells are detectable |
| [The Economist, "How to spot AI writing" (30 July 2026)](https://www.economist.com/culture/2026/07/30/how-to-spot-ai-writing) | Paywalled; cited by Wikipedia | #10, #13 (its em dash finding now predates Opus 5.5) |

## What the 2026 evidence changes

- **Tells move between versions; they do not go away.** 65% of Graphite's tells belong to one model family, and 55-72% change between consecutive versions of a family. Opus 5.5 still has 2,548 tells, only 4% fewer than Opus 5. A word list keyed to one model misses the next.
- **The classic list is fading.** The strength of eleven well-known tells (delve, landscape and similar) fell 21-50% across families. Their presence now dates a text more than it detects one.
- **Structural tells outlast vocabulary.** Corrective framing (#9, #20), announced significance (#33), participial clauses (#3) and low variation in sentence length all persist across versions, and corrective framing is still rising in GPT models.
- **Closer to human is not the same as human.** Claude's word distribution moved 19% closer to human writing from Opus 5 to 5.5, while GPT-6 Astra moved 8% further away than GPT-5.6 Sol.

## Model fingerprints (late 2026)

| Family | Leans towards | Has dropped |
|---|---|---|
| GPT (GPT-5.6 Sol, GPT-6 Astra) | Corrective framing (#9, #20), hedging with "may" (#23), evaluative adjectives (dependable, practical), "matters because" (#33), trade-off denial (#37) | Em dashes (88% below human), marketing verbs (unlock, elevate, streamline) |
| Claude (Opus 5, Opus 5.5) | "less like X, more like Y" and "rather than merely" (#9), superlative framing (#38), mannered prose (#36), "this matters" (#33), concrete-sounding numbers and timeframes (twenty minutes, a dozen) | Em dashes (Opus 5.5: over 99% below Opus 5), hype words (groundbreaking, paramount), "is genuinely" |
| Gemini (3.1 Pro, 4 Argon) | Intensifiers (#38), formal transitions (furthermore, additionally), stock phrases, mannered prose (highest of the three), `<mark>` and `[cite: n]` markup (#30) | Contractions (3.1 Pro); em dashes mostly (Argon 38% below human, but five times Astra's rate) |
| Grok | causal, empirical, correlate, underscore; "X rather than Y" | - |

The concrete-numbers drift in Claude is worth knowing for the never-invent rule: a model that likes "twenty minutes" and "a dozen" will happily produce them without a source.

## Softened or removed

- **Pro-authoritarian bias** - removed from Wikipedia on 10 November 2026 after talk-page agreement that it cannot tell writing from model output. Gone from this skill.
- **Online presence ("active social media presence")** - split out on Wikipedia and briefly flagged for a move to historical; the flag was lifted on 18 November 2026 after new examples. Still current (#2).
- **#5, #7, #8** - Wikipedia tagged their examples as outdated (none from 2026) on 10 November 2026, and the tags still stand. Still valid, but weaker evidence than the 2026 patterns. #1 and #2 lost the tag between 13 and 15 November 2026 once 2026 examples were added; #1 got it back on 22 December 2026. #5 gained a July 2026 example on 14 December and kept the tag. Wikipedia withdrew its own GPT-6 word list (#7) on 23 December 2026, because the cited source did not contain the words.
- **Superlatives and intensifiers as signs of human writing** - qualified, because Claude and Gemini now overuse them (#38).
- **Em dashes** - Opus 5.5 removes the last major model that still out-dashed human writers.

## Watching, not adopted

Raised on the Wikipedia talk page in October-December 2026 but not yet in the article or measured elsewhere. Do not flag on these:

- Teaser framing: "and here's the crazy part", "this is the part they don't tell you about", "something nobody expected", "No one asked." Seen in video narration, rare in written text so far. A talk-page reply (19 November 2026) points to an essay listing "Here's the thing", "The truth is" and "This is where it gets interesting". On 22 December 2026 an editor added two more from narrated videos: "And honestly? That's scary." and a descriptor cut off as its own sentence, "The bill arrived in the mail. Monthly." Overlaps #33.
- Agentification of inanimate nouns (talk page, 26-28 November 2026): an inanimate thing as the subject doing the verb, "A trigger holds only when its condition truly holds", "Most of the biography now rests on the NDB entry". Editors suspect Claude and name "hold", "carry" and "remember" as common verbs. Seen mostly outside article text; editors have asked for examples.
- Clipped process descriptions (same thread): short, pithy accounts of what a tool or agent does and what it avoids, "Nothing is saved unless the editor approves that specific edit." Suspected Claude habit, anecdotal. Overlaps #34's "what was not done" half.
- Comma before a trailing adverb for emphasis, "The cook stirred the pot, vigorously." (talk page, 6 December 2026, one editor).
- Abstract-noun evasion: summarising a concrete dispute as "a disputed authorship claim" or "a typical source-attribution disclaimer", one level more abstract than a person would put it. Suspected Claude habit, anecdotal.
