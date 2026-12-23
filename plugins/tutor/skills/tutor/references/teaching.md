# Teaching

How new material reaches the learner: the skill the mission needs next (Session step 5), a due item that was never taught, or "teach me first". A skill the diagnostic showed the learner already has starts at [Skills under way](#skills-under-way); every other skill starts at step 1.

1. **Path.** Save the skill's *path*, the fewest steps from what the learner already holds (the diagnostic, passed items) to the skill's outcome: `path <slug> --skill <id> --gist '...' --step '...' --step '...'`. The gist comes first and is all the learner sees: two full sentences on where the skill is going, with nothing in them that answers a coming question. Done when each step is one move on from the last and the first rests on something the learner has shown. When an answer shows a step is missing, or already held, save the path again.
2. **Teach the next step of the path** by the method its material calls for. Where it needs a source `topic.md` lacks, look for one first and record it with `note` ([new-topic.md](new-topic.md), Sources); a page or search the learner declines is their answer here too, so teach on through the script, on what you know, marked *unverified*.
   - **A reason** (how something works, why a rule exists, a judgement): the *step cycle*.
     1. *Predict*: `ask --purpose predict` points at the problem the step solves and lets the learner guess. It is a free guess: grade it like any answer, without `--miss`, and the script keeps it apart from the session's count and the schedule. Where the learner has just guessed at this step (a diagnostic miss on it), that guess is the prediction: go straight to the step.
     2. *Step*: `lesson` in two short parts - what the learner predicted against what is true, then the step itself, resting on something they already hold, with its source.
     3. *Check*: `ask --purpose new --keep-lesson`, in the same command as the lesson, so the step stays on show above it. The check applies the step to a new case, and each wrong answer it allows names one wrong idea.

     Done when the check is passed without help; a missed check gets its repair (Misses in SKILL.md) before the next step.
   - **Arbitrary facts** (names, dates, numbers, terms: what cannot be reasoned out): a *lesson* of one chunk of the source, seven facts at most, as a table or plain sentences, each with its page, and a memory hook for each. Near-twin facts go side by side, with what each one counts; a fact that follows from a reason rides in that reason's step. Keep it plain: while material is new, difficulty is the enemy. The learner says when they are ready ("ready for questions" from the panel). Done when they have recalled each fact in new words, with the lesson out of sight.
   - **A procedure**: a *worked example*, then a *faded example* the learner completes, then an independent problem. Done when the independent problem is solved without help.
3. **Bank it.** Each step or fact the mission needs retained becomes one `item` once taught, recalled or not, added in the same command as the grade that ends its teaching; a detail that only supports it rides in that item's criterion. Its facts go into `reference.md` under the skill's heading at the close, once the last question of the session is answered, so the learner has a study sheet from the first day; leave out what answers a question still open.

[visuals.md](visuals.md) when an idea is spatial or a process (draw the mechanism), or a lesson runs longer than a phone screen (a page from the printable-sheet template).

## Skills under way

- **Learning** status: *Socratic* questions. Make the learner predict an outcome, explain why, spot the flaw in a plausible claim, apply the idea to a new case, or connect two ideas.
- **Independent** status: edge cases, *devil's advocate* where a plausible competing explanation exists, and *transfer tasks*: real work from the mission, checked on the actual output (run the query, read the file) rather than a description of it. The learner also writes the skill's reference sheet from memory (a *brain dump*); correct it against the sources and put it in `reference.md` in place of the lesson notes (terms to its Glossary section). Render it as a printable sheet ([visuals.md](visuals.md)) when the learner asks.
