# Facility meeting — the judging chain for the empty-reply-guard exam

You are a member of a review board. The board does not judge the plugin. It judges the **judging chain** — the
machinery that decides whether the plugin passes an exam. If this machinery is wrong, every "pass" it prints is
worthless, so it must be specified precisely and agreed by every board member before it is used.

The board has members from several model families. The author of the plugin is the secretary: it circulates
documents, reproduces counterexamples and keeps the record, and it does not vote.

## What is under discussion

1. **Contract** — the normative text of what the plugin must do (attached: `exam_brief.md`, section 3). It is the
   only source of "correct". Any ambiguity in it becomes a wrong verdict somewhere else.
2. **Paper admissibility** — the rules that decide whether an examiner's answer sheet can be graded (attached:
   `validate_paper`, `validate_live`, `_has_empty_step`, `is_content`).
3. **Grader** — the program that feeds each exam case to the plugin and compares what happened with what the
   examiner required (attached: `grade.mjs`, including its `--selftest`).
4. **Live exam** — examiner-defined sessions written into a real opencode database and continued with real models,
   with pass criteria (attached: `live.py`).
5. **Decision rule** — when does the plugin pass the whole exam?

## How the board works

- **Round 1 — independent positions.** Every member works alone on the attachments and files issues. An issue is
  only valid with a **concrete counterexample**: an input, what a careful reader of the contract says must happen,
  and what the current machinery does instead. "Could be improved" is not an issue.
- **Round 2 — cross-critique.** Every member sees the other members' issues and votes on each: accept, modify (with
  the revised text) or reject (with a counterexample).
- **Round 3 — sign-off.** The secretary compiles every accepted or modified item into a specification; every
  member then approves it or objects with a counterexample.
- A clause is adopted when no member has a **reproduced** objection against it. The secretary reproduces every
  counterexample mechanically and records the outcome. Unresolved disagreements are recorded as such together
  with the conservative rule that is applied meanwhile.

## What a good issue looks like

```
id: G3
severity: bug            (bug = wrong verdict possible; gap = situation not covered; risk = fragile; nit)
where: gradeCase, the `actual` computation
what: A message whose parts array shrank to length 0 is reported as "trim"; the contract's name for it is unclear.
counterexample:
  messages: [ {"info":{"id":"a1","role":"assistant"},"parts":[{"id":"p1","type":"step-start"},{"id":"p2","type":"text","text":"x"}]},
              {"info":{"id":"a2","role":"assistant"},"parts":[]} ]
  expected: [ {"id":"a1","action":"keep","sent_parts":["p1","p2"]}, {"id":"a2","action":"remove"} ]
  correct: the plugin must be judged PASS on this case
  current: (only if you are sure) what the attached grader would print
proposed_fix: the precise rule or code the grader must follow
```

Keep every issue short: `what` at most 50 words, `proposed_fix` at most 80 words or a few lines of code. File at
most 5 issues per area. Do not restate the attachments. Do not praise anything.
