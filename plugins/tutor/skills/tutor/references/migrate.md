# Migrate an older topic

Bring an older record into a topic folder without inventing evidence: claims from the old record become provisional, and the next sessions confirm them.

## Legacy single file (`<slug>.md` in the topics folder, the socratic-tutor format)

1. `init <slug> --topic '<topic>'`, then copy into `topic.md`: frontmatter `started`, the Brief verbatim, and a Mission drafted from it (confirm the Why with the learner).
2. For each skill-map row: `skill` with the same name. For a row above level 1, record the old level as provisional evidence: `ask --purpose diagnostic --skill <id>` with the prompt "legacy record" and rubric "level from the old file", then `grade --result partial --assist hint --evidence 'legacy level N, <date>'`. The skill shows *learning* until reviews confirm it; a row at level 0-1 or marked untested stays *untested*.
3. Each item under Demonstrated becomes an `item` (kind concept or procedure), due tomorrow, with `--source` naming the Brief's skill or reference it is checked against. Each open or corrected-but-not-retested misconception becomes an `item --kind misconception`.
4. The old Open question becomes the pending question: `ask --purpose new` with it verbatim.
5. Move the old file to `<slug>/legacy.md` and add a line under Notes in `topic.md` pointing at it.

## A `/teach` workspace (MISSION.md, RESOURCES.md, learning-records/, lessons/, reference/)

1. `init`, then copy MISSION.md into `topic.md`'s Mission and RESOURCES.md's entries into Sources.
2. Skills from the mission's success lines; each learning record that shows demonstrated understanding becomes an item due tomorrow, and each corrected misconception a misconception item. Records of stated prior knowledge become diagnostic questions for the first session.
3. Leave the workspace where it is; add its path under Notes so its lessons and reference pages stay reachable.
