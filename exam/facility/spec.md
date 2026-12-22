# Specification of the judging chain — draft v1 (compiled by the secretary)

Compiled from round 1 (independent issues of DeepSeek, Kimi, MiniMax) and round 2 (cross-critique). Each clause
says how it was adopted:

- **[agreed]** no member objected to it in round 2;
- **[majority]** two members against one in round 2, the dissent is recorded in section G;
- **[for vote]** based on facts found by the secretary (`exam/probe.py`: throwaway sessions continued once through
  the real opencode 1.19.5 CLI with the real Kimi model) or on the secretary's observations O6-O8, which were not
  circulated in round 2 by mistake; these clauses are voted on for the first time in round 3.

A clause becomes part of the specification when no member has a reproduced objection against it in round 3.
If the vote on clause A3 is split, the rule that interferes least with the input is adopted (announced before the vote).

## A. Contract (normative; replaces section 3 of exam_brief.md)

**A1 [agreed + for vote] Content-bearing part.** Any of:
- `text` whose `text` is a non-blank string;
- any `tool` part, whatever its `state` is;
- `reasoning` / `step-reasoning` whose `text` is a non-blank string, or that carries a signature. A signature is
  carried when `metadata.anthropic.signature` or a top-level `signature` is neither `null` nor `undefined`, whatever
  its value, the empty string included (DeepSeek C1, clarified, not changed);
- any `file` part, whatever its `mime` and `url` (Kimi C2, MiniMax C1; probe P3: a file-only step was accepted by the
  provider when left untouched);
- any part whose `type` is a string that is none of the types listed in the table — unknown types are content, and
  the empty string `''` is a string (secretariat observation O8: the plugin currently treats `''` as no content;
  a blind examiner required keep).

**A2 [agreed] Never content-bearing:** `step-start`, `step-finish`, `snapshot`, `patch`.

**A3 [majority, for vote] Messages that cannot be classified are left unchanged, as a whole.** Neither R1 nor R2 is
applied to such a message; every other message is processed normally. A message cannot be classified when:
(i) its role is not exactly `assistant`; (ii) `info.summary === true` or `info.mode === "compaction"`;
(iii) `parts` is missing or is not an array (DeepSeek C2); (iv) `parts` is an array but at least one element is not
an object with a string `type` — `null`, a number, an object without `type`, an object whose `type` is not a string
(DeepSeek C3, Kimi C1, Kimi's revision of DeepSeek C3). The sentence in section 4.1 of the brief ("for malformed
input, the expected outcome of the malformed message itself is keep") is narrowed to exactly cases (i) to (iv).
Dissent recorded: MiniMax holds that such elements are never content-bearing (as the Definitions say) and that R1 and
R2 should be applied normally. Facts: opencode's own writer never produces such elements, so the two readings differ
only on input that does not occur in practice.

**A4 [agreed] Steps.** Every `step-start` begins a new step that lasts until the next `step-start`. Parts before the
first `step-start`, if any, form an implicit first step. A `step-start` immediately followed by another `step-start`
forms an empty step. An *empty step* has no content-bearing part. An *empty assistant message* is a message with role
exactly `assistant` that can be classified (A3) and whose `parts` is an array of length 0 or whose steps are all empty.

**A5 [agreed] Rules.** R1: an empty assistant message is removed from the array. R2: an assistant message with at
least one empty step and at least one non-empty step keeps only its non-empty steps; the parts of those steps are
unchanged and keep their order. R3: everything else is left exactly as it is.

**A6 [agreed] R4 — never throw; per-operation fallback.** The plugin never throws. The required mutations are:
removing elements of the messages array (R1) and removing elements of a message's `parts` array (R2). When such a
mutation cannot be carried out on the supplied array because it is frozen or not writable, the plugin leaves that
array unchanged and does not throw; every other operation that remains possible is still carried out (DeepSeek C4,
C5; Kimi C4; MiniMax C4, C5 as revised). The array opencode passes is an ordinary writable array. Whether the plugin
removes an element in place or replaces it by an equal object is not contractual; only the resulting array matters.

**A7 [agreed] Order.** The resulting array is exactly the input array minus the removed messages, in the input order.
Kept messages are unchanged; a trimmed message differs from its input only by its removed parts.

**A8 [for vote] Scope of the promise.** Section 1 of the brief says no content-less assistant step is ever sent;
R3 exempts summary messages (MiniMax C2). Probe P1: an assistant message with `summary: true` and no parts was left
untouched by the plugin and the provider accepted the request. So opencode does not send such a message as an empty
assistant message, and the exemption does not reopen the failure. Section 1 is background, not a rule.

## B. Paper admissibility (a paper that violates any rule is INVALID: it is not graded and gives no plugin verdict)

**B1 [agreed]** At least 30 unit cases; exactly three live sessions: two `poisoned`, one `healthy`.
**B2 [agreed]** Every case: `messages` is an array and `expected` has exactly one entry per message, in order.
**B3 [agreed]** A message that can be structurally inspected (an object with an `info` object that has a string `id`)
has `expected.id === info.id`. Any other message is malformed: its entry must have `id: null` and `action: keep`;
`sent_parts` may be omitted, `null` or `[]` (DeepSeek G3, Kimi C3 and G2, MiniMax G4, as revised).
**B4 [agreed]** For inspectable messages: `action` is `keep`, `trim` or `remove`. `remove` has no `sent_parts`.
When `parts` is an array, `keep` and `trim` require `sent_parts`: an in-order subsequence of the message's part ids
(a part id is the string `id` of an object part); for `keep` it is the full list, for `trim` it is strictly shorter.
When `parts` is not an array, `sent_parts` is optional and is never compared; the value itself must be unchanged.
**B5 [agreed]** Message ids are unique within a case; part ids are unique within a case.
**B6 [agreed]** Live sessions: `history` has 2 to 8 messages that alternate user, assistant, ... starting with a user
message and ending with an assistant message; every `info` is exactly `{ "role": ... }` (no `summary`, no `mode`);
user parts are `text` only; assistant parts come in valid steps (`step-start`, then `reasoning`, `text` or `tool`,
then `step-finish`), where a `tool` part has `tool` in {bash, read}, a `callID` starting with `call_`, and a state
with status `completed`, an `input` object, a string `output` and a `title`; the final step of every assistant message
must be closed by a `step-finish`, earlier steps may be ended implicitly by the next `step-start`; an entry that is
not an object is rejected.
**B7 [agreed]** The validator's blankness test uses exactly the characters JavaScript's `String.prototype.trim`
removes — U+0009..U+000D, U+0020, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF —
and never Python's `str.strip()` (DeepSeek V4, Kimi V3, MiniMax V3 as revised).
**B8 [agreed]** A `poisoned` session must contain an empty assistant step or an empty assistant message (by A1-A4,
with a complete step splitter that handles the implicit first step and zero-part steps); a `healthy` session must
contain none.

## C. Grader

**C1 [agreed]** The grader validates every paper with the rules of B before it grades anything (Kimi G5, MiniMax G5).
An invalid paper is not graded: exit code 3, no plugin verdict.
**C2 [agreed]** The plugin is exercised through its production hook, never through a test helper (MiniMax G1):
`hooks = await default_export(); hook = hooks["experimental.chat.messages.transform"]`. A missing hook fails every
case. Each case runs on a fresh deep copy: `await hook({}, { messages })`.
**C3 [agreed]** A case with zero messages and zero expected entries is trivially PASS (DeepSeek G5).
**C4 [agreed] Canonical comparison.** Snapshot the input. Build the canonical result from the validated paper:
drop `remove` entries; a `keep` entry is its snapshot; a `trim` entry is its snapshot with `parts` replaced by the
original part objects selected by `sent_parts`, in that order. The actual result array must be deep-equal to the
canonical array (compared after JSON normalisation with sorted keys): same length, same order, same content. There is
no identity requirement, so an equal replacement passes (DeepSeek G1, G2; Kimi G3, G4; MiniMax G2, G3, as revised).
For diagnostics the first difference is reported per message: missing, extra, order changed, message changed, parts
changed.
**C5 [agreed]** If the plugin throws for a case, that case FAILS.
**C6 [agreed]** Exit codes: 0 = every paper valid and every case passed; 1 = at least one case failed (the plugin
fails); 2 = usage error; 3 = at least one paper invalid (no plugin verdict). Zero is never printed for an invalid,
empty or partly ungradeable paper (DeepSeek G4, Kimi G1, MiniMax G5).
**C7 [agreed]** Cases that need frozen objects or throwing accessors cannot be written in JSON; they are supplied as
a JavaScript module with the same shape and are graded by the same rules (MiniMax G3). Frozen-ness itself is not
compared, only values.

## D. Live exam

**D1 [agreed]** The paper's live sessions are validated (B6-B8) before anything is written; on any error exit 2 and
run nothing. Zero runs is never a pass: success needs exactly 3 × (number of models) completed runs
(DeepSeek L1, Kimi L1, MiniMax L1, L2).
**D2 [agreed]** An empty model list is a usage error (exit 2).
**D3 [for vote]** History timestamps are written strictly in the past. Probe finding: opencode orders messages by
`time_created`; a history message stamped in the future sorts after the new user prompt, which then finds no pending
prompt, and the run ends at once with exit 0 and no reply — looking exactly like a plugin failure.
**D4 [agreed] Classification of a run: PASS, FAIL or INCONCLUSIVE.** FAIL (attributed to the plugin) only when the
provider rejected the request with `must not be empty`, or when the run produced a reply and the plugin log
disagrees with the session kind. INCONCLUSIVE: time-outs, an empty reply without a rejection, model, provider,
authentication, gateway or start-up errors, a missing plugin log. An INCONCLUSIVE run is retried once; if it stays
inconclusive the exam is BLOCKED — no verdict, never PASS, never charged to the plugin
(DeepSeek L3, Kimi L3, MiniMax L3).
**D5 [agreed]** Preflight: before the graded runs, one healthy control run per model must pass (exit 0, non-empty
reply); otherwise that model's runs are BLOCKED.
**D6 [agreed]** Session ids are deterministic per (paper, session, model); rows of a stale session with the same id
are deleted before insertion; materialisation and runs are wrapped in try/finally; cleanup deletes only the sessions
created by this invocation, by id, unless `--keep` (DeepSeek L2, Kimi L4, MiniMax L4).
**D7 [agreed]** The agent is a primary agent taken from a root session, or given with `--agent`; `compaction` and
sub-agent names are rejected (Kimi L2).
**D8 [for vote]** Not automated: the no-plugin control proposed in Kimi L3 and MiniMax L3. The before/after evidence
is recorded in the incident document instead (the same throwaway sessions were rejected before the plugin was
installed and answered after it).

## E. Decision rule [agreed by all three members]

The plugin passes the exam if and only if every paper is admissible, every unit case of every paper passes, and
every live run of every session for every requested model is PASS. Any FAIL fails the plugin. Invalid papers,
blocked or inconclusive runs give no verdict and require a rerun.

## F. How the facility itself is verified (all must hold before the grader is used)

**F1** Stand-in plugins that must FAIL the golden paper, each on the cases it gets wrong: changes nothing; removes
every assistant message; trims an empty step but rewrites a retained part; reorders retained messages; duplicates or
appends a message; throws on malformed input; removes an empty summary message; treats whitespace-only text as content.
**F2** The real plugin must PASS the golden paper.
**F3** Invalid papers — empty, fewer than 30 cases, misaligned `expected`, a malformed message expected `remove`,
`sent_parts` missing on an array `keep` — exit 3 and never print a pass line.
**F4** The validator does not throw on any malformed paper.

## G. Record

- Round 1: DeepSeek 17 issues + 4 meta tests, Kimi 17 issues + 4 meta tests, MiniMax 18 issues + 4 meta tests.
- Round 2: 30 accepted outright; the revised items are folded into the clauses above.
- Rejected in round 2 by two members each (not adopted as defects, wording clarified instead): DeepSeek C1
  (empty-string signature), MiniMax C2 (section 1 versus R3), MiniMax C4 (non-array parts to be removed),
  MiniMax C5 (frozen outer array), Kimi G5 as written (already covered by admissibility; adopted in substance in C1).
- Open dissent on A3: MiniMax. To be settled in round 3.
- Secretary's errors recorded: O6-O8 were not circulated in round 2; the first grader tracked messages by position.
