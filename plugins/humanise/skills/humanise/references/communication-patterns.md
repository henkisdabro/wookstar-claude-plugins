# Communication patterns (19-21, 27-28, 34)

Rewriting guidance for communication-level patterns. The index in SKILL.md says which apply.

---

## 19. Collaborative Communication Artifacts

**Words to watch:** I hope this helps, Of course!, Certainly!, You're absolutely right!, Would you like..., let me know, here is a..., [add/check/verify/confirm] ... before [publishing/submitting], drafting/editor/submission note, once confirmed/available, source audit

**Problem:** Text meant as chatbot correspondence gets pasted as content.

**Sub-pattern - drafting notes left behind** (Wikipedia, December 2026): the model leaves instructions to whoever publishes the text, or notes on its own sourcing, often long and with their own headings. Wikipedia now ranks these among the most common signs of new AI text. They hide where a rendered page does not show them, so check HTML and Markdown comments, document comments and speaker notes as well as the body. Boilerplate comments that came with a template are not the pattern.

**Before:**
> Here is an overview of the French Revolution. It began in 1789, when financial crisis and food shortages led to widespread unrest. I hope this helps! Let me know if you'd like me to expand on any section.

**After:**
> The French Revolution began in 1789 when financial crisis and food shortages led to widespread unrest.

**Before (drafting note):**
> `<!-- DRAFTING NOTE: confirm the 2019 figure before publishing. Add photo once available. -->`
> The centre treated 4,100 patients in 2019.

**After:**
> The centre treated 4,100 patients in 2019.

Tell the author what the note asked for: here, that the 2019 figure is unconfirmed and a photo is missing. Deleting it silently loses a real warning.

---

## 20. Hedging Disclaimers: Source Gaps, Recommended Usage and Corrective Framings

**Words to watch:** Up to my last training update, as of my last knowledge update, While specific details are limited/scarce..., not widely available/documented/disclosed, in the provided/available sources or search results, [claim] should be treated/presented as ... rather than ..., ... does not [by itself] establish that ..., based on available information, likely exists, probably documented

**Eras (Wikipedia):** knowledge-cutoff statements are 2022-23 and historical, didactic disclaimers 2023-24 (see #31), source-gap statements 2024-25.

**Mid-2026 onward - "corrective framings":** chatbots now often correct how a source should be read. As of December 2026 Wikipedia ranks these among the most common signs of newly generated text. Graphite's data matches: "does not establish" is 275 times as common in GPT-6 Astra as in Claude Opus 5.5, and an editor reports the phrasing spiked with GPT-5.6 and eased slightly with GPT-6. It is mainly a GPT-family tell. There are three known forms: (a) "should be treated as [speculative or subjective] rather than [definitive]"; (b) a caution that the information does not establish some firm conclusion; (c) "should not be confused with", which is the least reliable of the three. Wikipedia says these were close to unheard-of before about July 2026, so an older text carrying them is far less likely to be AI.

**Not a signal:** bare "as of [date]". It is ordinary dating language that humans and templates produce constantly. Only the self-referential versions - "as of my last knowledge update", "up to my last training update" - point at a model.

**Problem:** Three related behaviours: (1) AI disclaimers about incomplete information get left in text; (2) RAG-enabled models speculate about undocumented information as if it probably exists somewhere - pairing hedges with "likely" or "probably" claims about sources that may not exist at all; (3) since 2026, models append a disclaimer telling the reader how to use a claim or source, usually as a "should be treated as X rather than Y" negative parallelism (#9, subtype C). Wikipedia files this third one as the current-model successor to the 2022-24 didactic disclaimers (#31), and its example was disclosed as ChatGPT or Claude output.

**Before (cutoff disclaimer):**
> While specific details about the company's founding are not extensively documented in readily available sources, it appears to have been established sometime in the 1990s.

**After:**
> The company was probably founded in the 1990s.

**Before (source-gap speculation):**
> While the full details are not available in the provided sources, documentation likely exists within the company's internal records confirming the 1994 founding date.

**After:**
> The company was founded in 1994.

**Before (recommended-usage disclaimer):**
> Local accounts say the stone has hung unsupported for centuries, though such claims should be treated as religious tradition rather than as an archaeological explanation.

**After:**
> Local tradition holds that the stone has hung unsupported for centuries.

Attribution already marks the claim as tradition; the appended instruction to the reader is the model hedging its own sentence. Where the distinction matters, state it once as fact ("No archaeological study has examined the stone") if the source supports that - never invent it.

---

## 34. Procedural Self-Congratulation in Change Summaries

**Words to watch:** refined, enhanced, enriched, streamlined, improved clarity/flow, ensured that X adheres to, in compliance with, revised for tone, preserved/preserving, retained/retaining, avoided/avoiding, aimed to, added verified/sourced content, with independent/reliable/peer-reviewed sources, improved attribution

**Problem:** When a model describes work it has just done - a commit message, a pull request description, a changelog line, a handover note, a "here is what I changed" paragraph - it narrates process virtue in place of substance. It reports that the change was careful rather than saying what changed. A second half of the same habit is volunteering what was *not* done: what it preserved, retained, avoided or was careful about, when nobody raised the question.

This is the fastest-growing section of the Wikipedia source. As of September 2026 it carries four separate subsections on edit summaries alone, because the tell survives even where a model's prose has been edited into shape by a human - the summary of the work is written last and gets least attention.

**Rewrite rule:** name what changed, in the words someone would use to search for it later. Drop every claim about the quality of your own process. If preservation genuinely mattered, say what was preserved and why it was at risk; otherwise cut it.

**Before:**
> Refined the export module for improved clarity and flow, ensuring the implementation adheres to project conventions while preserving existing behaviour and avoiding regressions.

**Known from the change itself:** export used to hold the whole file in memory, 2GB for the annual report.

**After:**
> Export now streams rows instead of buffering the whole file. Same output, no longer holds 2GB in memory on the annual report.

**Before:**
> Enhanced the client onboarding documentation with additional detail and improved structure, retaining all original content.

**Supplied by the author:** the new text is the credential handover steps. Nobody had written them down, and the last two engagements stalled on them.

**After:**
> Added the credential handover steps to the onboarding doc. They were only in my head and the last two engagements both stalled on them.

**Note:** ordinary changelog verbs are not the pattern. "Fixed", "added", "removed", "renamed" describe the change. "Refined", "streamlined", "enhanced" describe how the author would like the change to be regarded. A short, vague summary ("made the tone a bit more neutral") and a brief mention of a source ("added a source for Kismet") are both normal in human summaries; the tell is the long justification.

---

## 21. Sycophantic/Servile Tone

**Problem:** Overly positive, people-pleasing language.

**Before:**
> Great question! You're absolutely right that this is a complex topic. That's an excellent point about the economic factors.

**After:**
> The economic factors you mentioned are relevant here.

---

## 27. Subject Lines Pasted into Content

**Problem:** Email-style subject lines or message headers get pasted directly into body text, typically when AI-generated email/message content is used without cleanup.

**Before:**
> Subject: Follow-up on Q3 Budget Discussion
>
> Hi team, I wanted to follow up on our earlier conversation about the Q3 budget allocations.

**After:**
> Hi team, I wanted to follow up on our earlier conversation about the Q3 budget allocations.

---

## 28. Placeholder Text and Templates

**Words to watch:** [Name], [Your Name], [Company], [Date], 2025-XX-XX, [Insert X here], citations pointing at example.com

**URL placeholders:** generated citations sometimes link to `example.com` or its subpages and then describe them as if they were real sources (Wikipedia, October 2026). Templates and forms use example.com legitimately as a default value, so the tell is a described source behind the placeholder link, not the domain alone.

**Home-page links** (Wikipedia, December 2026): a complete-looking citation, with title and access date, whose link goes only to the site's front page (`https://youtube.com` for a named video). Flag it to the author and ask for the exact page; never guess the URL.

**Problem:** AI chatbots leave unfilled Mad Libs-style blanks, template markers, or malformed placeholder dates in generated text. These are dead giveaways of unreviewed AI output.

**Before:**
> Dear [Recipient Name], I am writing to express my interest in the [Position Title] role at [Company Name]. With my experience in [Relevant Field], I believe I would be a strong fit.

**Supplied by the author:** the recipient (Sarah), the role (Senior Analyst), the company (Acme Corp), and six years in financial modelling.

**After:**
> Dear Sarah, I am writing to express my interest in the Senior Analyst role at Acme Corp. With six years of experience in financial modelling, I believe I would be a strong fit.
