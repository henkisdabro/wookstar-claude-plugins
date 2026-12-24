# Final check

The script prints "Ready for the final check" when every skill is at the target status and every item has survived a 7-day review gap. A mock skill (`exam --mock-skill`) is at target by its own criterion: the qualifying papers and an explained trap.

1. **Build the check** from the mission's success lines: one fresh question per skill (no wording seen before), in mixed order, each saved with `ask --purpose transfer --skill <id>`. Then one integrative task: real work from the mission that needs several skills at once, saved with `ask --purpose final`. An unaided pass on it finishes the topic.
2. **A miss** becomes an `item` (a misconception item when the idea itself was wrong) and goes back into the loop; run the check again when the script next reports ready.
3. **On a pass**: show the final map; name the two weakest areas from the grading evidence; point to the brain-dumped `reference.md` as the thing to keep. The topic is now in maintenance: reviews keep arriving at growing gaps (up to 70 days), each a few minutes; `map` shows when they are due, and `list` how many are due today.
