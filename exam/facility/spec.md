DRAFT, not ratified by the review meeting; see README.md for what is and is not verified.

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

## H. Amendments after round 3 (v2)

Compiled by the secretary after round 3 (`exam/facility/rounds/round3/`). Sections A to G are left exactly as compiled
in v1. Where an item of H amends a clause, the sentence of the clause named there is replaced by the text given here and
the rest of the clause stays as written; in a conflict between A-G and H, H prevails. H is normative from v2 on.

Markers used in this section:

- **[upheld in round 3]** an objection filed in round 3 that stands: it came with a counterexample and was not withdrawn.
  The item disposes of it. All nine are recorded as upheld in `HANDOFF-20261222.md`, section 4.A.1.
- **[voted in round 3]** a clause that was `[for vote]` in v1 and was voted on in round 3.
- **[for vote in round 4]** a proposal of the secretariat, circulated for the first time with v2.

Objections are quoted as filed (the member's `.txt` under `rounds/round3/`). `R3-<member>-<clause>` is the record
number of an objection (member: DS = DeepSeek, K = Kimi, M = MiniMax); the clause is the `header` of the objection in the
member's file.

### H.1 A6 — an exception while classifying [upheld in round 3]

Source: MiniMax, round 3, objection `A6` (R3-M-A6). Filed text:

```text
OBJECTION A6
reason: C7 admits throwing accessors, but A6 specifies fallback only for failed mutations. An exception during classification has no normative result, so different non-throwing plugins can produce different arrays.
counterexample: JS case: `p={id:"p"}`; define non-enumerable getter `p.type` that throws. `messages=[{info:{id:"a",role:"assistant"},parts:[p]},{info:{id:"b",role:"assistant"},parts:[]}]`. Required result: keep `a`, remove `b`. One plugin can catch per message; another can catch around the hook and retain both.
required_change: Treat any exception while inspecting a message or its parts as making that message unclassifiable; leave it unchanged and continue. Apply the same per-array continuation to mutation exceptions.
```

Amends: A3 — the list of cases in which a message cannot be classified gets case (v). A6 — a second rule of fallback.

**A3, added case (v).** A message also cannot be classified when an exception is thrown while it, or one of its parts, is
read for classification. The reads made for classification are exactly these: whether the message is an object; its
`info`; its role (`info.role`); `info.summary`; `info.mode`; `parts`; and, for each element of `parts`, whether it is an
object and its `type`, plus — only where A1 needs it — the `text` of a `text`, `reasoning` or `step-reasoning` part and,
for a `reasoning` or `step-reasoning` part, `metadata`, `metadata.anthropic`, `metadata.anthropic.signature` and
`signature`. When one of these reads throws, the exception is confined to that message: the message cannot be classified
and is left unchanged, as a whole (neither R1 nor R2 is applied to it); no exception leaves the hook; every other message
is processed normally. Whether a message can be classified, and which of its parts are content-bearing, depend on these
reads and on nothing else: no other property of a message or of a part (`id`, `state`, `mime`, `url`, ...) is read for
classification.

**A6, added.** An exception never costs more than the message or the array it concerns. For a required mutation (R1 or
R2) this is R4 as written, with "frozen or not writable" read as the usual causes of a failed mutation and not as the
only ones: when the mutation of an array throws, for whatever reason, that array is left unchanged, no exception leaves
the hook, and every other operation that remains possible is still carried out.

**Example (the counterexample, as a required result).** JS case (C7): `p = { id: "p" }` with a non-enumerable accessor
`type` that throws; `messages = [{ info: { id: "a", role: "assistant" }, parts: [p] }, { info: { id: "b", role:
"assistant" }, parts: [] }]`. Message `a` cannot be classified; message `b` is an empty assistant message. The contract
requires `a` kept unchanged and `b` removed; the expected entries are `{"id":"a","action":"keep"}` and
`{"id":"b","action":"remove"}`. A plugin that catches around the whole hook and keeps both messages FAILS the case.

### H.2 B3 and B4 — the expected action follows classifiability, not the presence of an id [upheld in round 3]

Sources: four objections of round 3. Kimi `B3` (R3-K-B3), filed text:

```text
OBJECTION B3
reason: B3 treats every message lacking a string `info.id` as keep-only, although A3 does not make that condition unclassifiable. This directly contradicts R1 for an id-less empty assistant message.
counterexample: In an otherwise valid paper: `messages=[{"info":{"role":"assistant"},"parts":[]}]`. B3 requires `expected=[{"id":null,"action":"keep"}]`. A3–A5 require removal. C4 therefore retains the snapshot; the conforming result `[]` FAILS, while a no-op passes this case.
required_change: Use `id:null` when no string `info.id` exists, but mandate `keep` only for A3-unclassifiable messages. Extend B4’s action and `sent_parts` rules to classifiable id-less assistant messages, allowing `remove` and `trim`.
```

Kimi `B4` (R3-K-B4), filed text:

```text
OBJECTION B4
reason: A valid `trim` entry cannot identify a retained part lacking a string id. C4 consequently omits that part from its canonical result and rejects the contract-conforming output.
counterexample: Use one message with `info={"id":"a","role":"assistant"}` and parts `[{"id":"s1","type":"step-start"},{"id":"f1","type":"step-finish"},{"id":"s2","type":"step-start"},{"type":"text","text":"x"},{"id":"f2","type":"step-finish"}]`. B4 admits `action:"trim", sent_parts:["s2","f2"]`. R2 retains `s2`, the anonymous text part, and `f2`; C4 retains only `s2`,`f2`, so the correct plugin FAILS.
required_change: Conservatively, make a `trim` entry INVALID unless every part of that message is an object with a string `id`; retain the existing case-wide uniqueness requirement.
```

DeepSeek `C4` (R3-DS-C4), filed text (filed against C4; the entry it describes is made invalid by B4 (a) below, so that
C4 never replaces `parts` of a message that cannot be classified):

```text
OBJECTION C4
reason: C4 always replaces `parts` for a `trim` entry with selected part objects. B4 permits `trim` when `parts` is not an array and requires the value unchanged. C4 would then compare against a changed value and fail the plugin’s correct unchanged output.
counterexample: messages:[{"info":{"id":"a1","role":"assistant"},"parts":"not-an-array"}], expected:[{"id":"a1","action":"trim"}]. B4 says valid; plugin A3 leaves the message unchanged; C4 builds a canonical with replaced parts, so the grader reports FAIL.
required_change: In C4, when `parts` is not an array, treat `keep` and `trim` as the snapshot unchanged; or in B4 require `action:"keep"` for non-array parts.
```

MiniMax `B4` (R3-M-B4), filed text:

```text
OBJECTION B4
reason: Part ids are optional under A3, but C4 selects trimmed parts only by id. B4 can accept an expected trim that silently drops an id-less retained part, making a correct plugin fail.
counterexample: `parts=[{id:"s1",type:"step-start"},{type:"text",text:"x"},{id:"s2",type:"step-start"}]`; expected `{id:"a",action:"trim",sent_parts:["s1"]}`. R2 retains `s1` and the id-less text. B4 accepts the expectation, while C4 retains only `s1`.
required_change: Reject `trim` unless every part has a unique string id, or add an index-based selector. Canonical selection must be able to retain every part not explicitly removed.
```

Amends: B3 (whole clause) and B4 (whole clause). Of the two ways MiniMax offers for `trim` the first is adopted: an
index-based selector is not introduced. B2 and B5 are unchanged.

**B3 (v2) — naming.** An expected entry's `id` names the message it belongs to and decides nothing else. It is the string
`info.id` of a message that is an object whose `info` is an object with a string `id`; it is `null` for every other
message. Entries are matched to messages by position (B2).

**B4 (v2) — action and `sent_parts`.**

(a) A message that cannot be classified under A3 must be expected `keep`; any other action makes the paper INVALID. Its
`sent_parts` is optional and is never compared: it may be omitted, `null`, `[]`, or — when `parts` is an array — the list
of the string `id`s of its object parts, in their order. So a message whose `parts` is missing or is not an array can
only be expected `keep`. When the validator applies A3 to a module paper (C7), an exception thrown while it reads a
message is case (v) (H.1): the message cannot be classified.

(b) A message that can be classified may be expected `keep`, `trim` or `remove`, whether or not it has a string `info.id`.
`remove` has no `sent_parts`. `keep` and `trim` carry `sent_parts`: an in-order subsequence of the message's part ids (a
part id is the string `id` of an object part). For `keep` it is the full list of part ids. For `trim` it is non-empty
and strictly shorter than that list (R2 keeps at least one non-empty step).

(c) `trim` is admissible only when every part of the message is an object with a string `id`; otherwise the entry makes
the paper INVALID. `sent_parts` names the retained parts by id, so a retained part without an id could not be named and
the canonical result (C4) would drop it. Hence a message that the contract trims and whose parts are not all id-bearing
cannot be exercised by a paper. The case-wide uniqueness of ids (B5) is unchanged.

(d) B checks the form of an expectation, not its agreement with the contract. Whether a classifiable message's expected
action is the one the contract requires is checked against the reference implementation before grading (H.5).

**The four counterexamples, as the validator must see them.** "Disputed" has the meaning of H.5.

- R3-K-B3. `messages = [{"info":{"role":"assistant"},"parts":[]}]`: the message can be classified and has no `info.id`.
  The contract requires removal. `{"id":null,"action":"remove"}` is admissible and undisputed. What B3 of v1 demanded,
  `{"id":null,"action":"keep"}`, is admissible in form and disputed in substance.
- R3-K-B4. Parts `[{"id":"s1","type":"step-start"},{"id":"f1","type":"step-finish"},{"id":"s2","type":"step-start"},
  {"type":"text","text":"x"},{"id":"f2","type":"step-finish"}]`: the `text` part has no id, so `trim` is INVALID by (c)
  — `action:"trim", sent_parts:["s2","f2"]` in particular. `keep` and `remove` are admissible in form and disputed in
  substance, because R2 trims this message.
- R3-M-B4. Parts `[{"id":"s1","type":"step-start"},{"type":"text","text":"x"},{"id":"s2","type":"step-start"}]` with
  expected `{"id":"a","action":"trim","sent_parts":["s1"]}`: INVALID by (c).
- R3-DS-C4. `messages = [{"info":{"id":"a1","role":"assistant"},"parts":"not-an-array"}]` with
  `expected = [{"id":"a1","action":"trim"}]`: INVALID by (a). `{"id":"a1","action":"keep"}` is admissible, with
  or without `sent_parts`, and undisputed.

### H.3 C2 and C4 — no copy; value signatures [upheld in round 3]

Sources: two objections of MiniMax. `C2` (R3-M-C2), filed text:

```text
OBJECTION C2
reason: “Deep copy” is undefined; common copies discard frozen state, holes and accessors. C7 can thus change the input before the plugin and reverse the correct result.
counterexample: Freeze `messages=[{info:{id:"a",role:"assistant"},parts:[]}]`; expected is `keep` under A6. A correct plugin catches the frozen-array mutation and leaves it unchanged. If cloning makes the array writable, that plugin removes `a` and is wrongly failed.
required_change: Define cloning as graph- and descriptor-preserving: retain accessors without invoking them, holes, cycles, and frozen/non-extensible state. Otherwise run module objects directly with restoration.
```

`C4` (R3-M-C4), filed text:

```text
OBJECTION C4
reason: JSON normalisation is lossy. It can erase differences that A7 requires to be preserved, so a plugin that changes a retained part can pass.
counterexample: JS case with one unknown-type part `{id:"p",type:"custom",x:undefined}` and expected `keep`, `sent_parts:["p"]`. A plugin deleting `x` violates A7, but JSON normalisation omits `x` from both canonical and actual results.
required_change: Use a total comparator over own keys and descriptors; distinguish absent, undefined, holes, NaN and ±0, support cycles, and represent getter exceptions without throwing. Ignore only frozen-ness.
```

Amends: C2 (its last sentence) and C4 (whole clause). Of the two ways MiniMax offers for C2 the second is adopted, in a
stronger form: the case's objects are used directly, with neither a copy nor a restoration — what a restoration would
need is recorded beforehand, as value signatures.

**C2 (v2).** The first two sentences of C2 stand: the plugin is exercised through its production hook, never through a
test helper — `hooks = await default_export(); hook = hooks["experimental.chat.messages.transform"]` — and a missing
hook fails every case. The sentence "Each case runs on a fresh deep copy" is replaced by what follows.

*No copy.* Each case runs on the case's own objects. The grader calls `await hook({}, { messages })` with the `messages`
array of the case exactly as an instance of the paper provides it, and between the paper and that call nothing is copied:
no `structuredClone`, no `JSON.parse(JSON.stringify(...))`, no spread, no manual copy of a message, of a part, or of
anything reachable from them. Every copy is free to drop frozen state, holes and accessors, so a copy can hand the plugin
an input that is not the case's input and turn a correct result into a failure: R4 turns on frozen state and A3 (v) on
accessors. What the grader needs from the input it records before the call, as value signatures (C4).

*Instance.* An instance of a paper is the object graph that one run of one implementation works on; it is never used a
second time. The plugin under test, the reference implementation (C1) and any repeat each get an instance of their own,
built afresh from the paper's source: a JSON paper by parsing its text again, a module paper (C7) by evaluating its
module again under a URL not used before, so that its code runs again and builds new objects. Parsing JSON text again is
not a copy of an object graph: JSON carries no frozen state, hole or accessor, so two parsings are the same input.

*Result.* The result of a case is `output.messages` after the call, where `output` is the second argument the grader
passed.

**C4 (v2) — canonical comparison on value signatures.**

*Value signature.* The value signature of `v`, written `S(v)`, is a tree of strings and numbers in arrays, so it is itself
plain data and two signatures are compared as data. Computing it never throws. `Seen` is the set of the objects on the
path from the root to `v`.

1. `null` → `["null"]`; a string → `["string", v]`; a boolean → `["boolean", v]`; `undefined` → `["undefined"]`.
2. A number → `["number", "NaN"]` when it is `NaN`, `["number", "-0"]` when it is negative zero, otherwise
   `["number", String(v)]` — so `0`, `-0` and `NaN` are told apart. A bigint → `["bigint", String(v)]`.
3. A function → `["function"]`; a symbol → `["symbol"]`.
4. An object or array already in `Seen` → `["cycle"]`. Otherwise it is added to `Seen` while its content is signed.
5. An array → `["array", n, items, rest]`: `n` is its `length`; `items` has one entry per index from `0` to `n - 1` —
   `["hole"]` when the index is not an own property of the array, otherwise `S(element)`; `rest` holds the array's own
   keys other than the indices and `length`, each as in rule 6 and sorted as in rule 6 (`[]` for an ordinary array).
6. An object → `["object", entries]`, one entry `[key, enumerable, read]` per own key (`Reflect.ownKeys`: string-keyed
   and symbol-keyed, enumerable or not), sorted — string keys by code unit, then symbol keys by `String(symbol)`; a
   string key is written as itself, a symbol key as `String(symbol)`; `enumerable` is the key's `enumerable` flag;
   `read` is `["throws", name, message]` when reading the property throws — `name` and `message` are those of the thrown
   value when it has them as strings, otherwise `name` is its type and `message` is empty — and otherwise `S(value read)`.
7. A step of the computation that itself throws (listing the keys of a proxy, reading a descriptor) is recorded like a
   property that throws; nothing propagates.

*What the signature does not record.* Object identity; key order; the prototype; frozen-ness — whether an object or an
array is frozen, sealed or non-extensible, and the `writable` and `configurable` flags of its properties (C7 says that
frozen-ness itself is not compared); and whether a property is a data property or an accessor, and which function or
which symbol it is. Everything else that the signature records is compared.

*Limit.* The signature reads accessors, and every accessor is read at least twice (before and after a run, besides the
reads of the implementation under test). The comparison is exact only for an accessor that gives the same result, or
throws the same way, on every read. A paper must not contain any other accessor; the grader cannot tell one.

*Recording before the run.* For each case, before the hook is called (C2), the grader records `S` of every message and
`S` of every element of a message's `parts` array.

*Canonical result.* From the validated `expected`, in order: an entry with action `remove` contributes nothing. An entry
with action `keep` contributes the recorded signature of its message — for every kept message, whether or not it can be
classified, whatever its `parts`. An entry with action `trim` contributes the recorded signature of its message in which
the entry for the key `parts` is replaced by an entry with the same `enumerable` flag and, as `read`, the signature of an
array of length `k` — `k` being the number of entries in `sent_parts` — whose elements are the recorded signatures of the
parts named in `sent_parts`, in that order, and whose `rest` is empty.

*Comparison.* After the run the grader computes `S` of every message of the result. The case PASSES when the result has
the canonical length and, at every position, the signature of the result message equals the canonical signature at that
position — except that at a position expected `trim` the entry for `parts` is compared by its `length` and `items` only,
because a plugin may build a new array or shorten the old one (A6). No value is passed through JSON: `undefined`, a hole,
`-0`, `NaN` and an accessor that throws all survive the comparison. A plugin that replaces a kept message by an equal
object still PASSES (no identity requirement, as in v1). For diagnostics the first difference is reported per message:
missing, extra, order changed, message changed, parts changed.

**Example (the counterexample of R3-M-C4, as a required result).** JS case (C7): one assistant message `a` whose `parts`
is `[{ id: "p", type: "custom", x: undefined }]`; expected `{"id":"a","action":"keep","sent_parts":["p"]}`. A plugin that
deletes `x` from the part FAILS the case, although JSON serialises the part alike before and after. **Example (the
counterexample of R3-M-C2).** JS case: `Object.freeze(messages)` around `[{ info: { id: "a", role: "assistant" },
parts: [] }]`, expected `{"id":"a","action":"keep","sent_parts":[]}` (R4). The plugin under test gets the frozen array
itself; one that leaves it unchanged PASSES.

### H.4 C3 — zero-message cases [upheld in round 3]

Source: MiniMax, round 3, objection `C3` (R3-M-C3). Filed text:

```text
OBJECTION C3
reason: C3 bypasses C2 and C5 for an empty case. A missing or throwing hook can therefore receive a PASS even though C2 and A6 require failure.
counterexample: A paper with 30 zero-message cases and a module whose default export returns `{}`. C2 says the missing hook fails every case; C3 says every empty case is trivially PASS.
required_change: Invoke the hook for zero-message cases. PASS only if it resolves and leaves `messages` equal to `[]`; a missing hook, throw or rejection fails.
```

Amends: C3 (whole clause).

**C3 (v2).** A case with zero messages is graded like every other case; it has no exemption. A missing hook fails it
(C2). Otherwise the hook is called, `await hook({}, { messages })`, on the case's own empty array. The case PASSES if and
only if the call completes normally — it neither throws nor rejects — and the result (H.3) is an array of length 0. A
throw, a rejection, a result that is not an array and a result with an element each FAIL the case.

**Example (the counterexample, as a required result).** A paper of thirty zero-message cases and a module whose default
export returns `{}`: every case FAILS and the grader exits 1. A hook that throws on a zero-message case FAILS that case.

### H.5 C1 — contract reference implementation; disputed cases [upheld in round 3]

Source: MiniMax, round 3, objection `C1` (R3-M-C1). Filed text:

```text
OBJECTION C1
reason: B validates shape, not contract consistency. An examiner can supply a structurally valid but contract-wrong expectation, and C1 will grade it, although A is the sole source of correctness.
counterexample: In an otherwise admissible 30-case paper, use `messages=[{info:{id:"a",role:"assistant"},parts:[]}]`, expected `[{id:"a",action:"keep",sent_parts:[]}]`. A5 requires removal. B accepts the case; C4 makes the correct plugin fail.
required_change: Before grading, independently compute every case’s A1-A7 result and invalidate any paper whose expectation differs, with exit 3. Cover this contract oracle in F.
```

Amends: C1 — a second check is added after the validation with B; C6 — exit code 3 gets a second cause; E — "admissible"
covers the new check. F is extended in H.6. One point is settled differently from the filed text: a paper whose
expectation differs is called *disputed*, not invalid, and goes to the meeting; the exit code is 3 as filed.

**C1 (v2).** The first two sentences of C1 stand: the grader validates every paper with the rules of B before it grades
anything, and an invalid paper is not graded — exit code 3, no plugin verdict. The following is added.

*Reference implementation.* A contract reference implementation is a module whose default export is `sanitize(messages)`:
it applies the contract — A1 to A7 as amended by H — to the array, changes that array in place, returns it, and never
throws. It is derived from the specification alone: whoever writes one does not read the plugin's source while writing
it. The grader uses exactly one per run, the module given by `--oracle <module>`; without the option it uses the
repository's reference implementation `exam/oracle.mjs`, and when there is none it stops with exit code 2. The results
record which module was used and its SHA-256.

*Reference result and disputed case.* For every case of a valid paper the grader computes two things before the plugin
under test is run on the paper:

- the *canonical result* of the examiner's `expected`, as C4 prescribes, from the value signatures recorded on one
  instance of the case;
- the *reference result*: the value signatures, after the run, of the elements of the array that the reference
  implementation returns when it is run on a second instance of the same case (C2: the two instances share no object).

A case is *disputed* when the two are not the same list: not the same length, or a position at which the signatures
differ.

*Fault of the reference implementation.* The reference implementation must return, in their input order, the messages of
its input that the contract keeps — each kept unchanged, or trimmed to a selection of its parts — which the grader checks
against the signatures recorded on that instance before the run. If it throws, returns something that is not an array, or
returns anything else, the grader does not grade, reports a fault of the facility naming the case and the position, and
exits with code 2; this is never held against the plugin or the paper.

*Consequence.* A paper with at least one disputed case is not graded: the plugin under test is not run on it and no case
of it is passed or failed. The grader prints the list of its disputed cases — position, name, the examiner's entry and,
at the first differing position, what the reference result holds there (removed, kept, or kept with which parts). The
list goes to the meeting, which decides whether the examiner's expectation or the reference implementation is wrong.
Nobody edits an expectation on the way; a corrected paper is a new paper from its examiner.

**C6 (v2).** Exit code 3 has two causes, printed differently: at least one paper *invalid* (a rule of B is broken; the
paper goes back to its examiner) and at least one paper *disputed* (B is satisfied; the paper goes to the meeting). Both
mean that that paper is not graded and that there is no plugin verdict; the other papers of the run are still graded and
reported.

**E (v2).** "Admissible" in E means: valid under B and without a disputed case.

**Example (the counterexample, as a required result).** An otherwise admissible paper of thirty cases with
`messages = [{info:{id:"a",role:"assistant"},parts:[]}]` and `expected = [{id:"a",action:"keep",sent_parts:[]}]`: B
accepts the case, the reference result removes `a`, so the case is disputed; the paper is not graded and the grader exits
3. With `expected = [{id:"a",action:"remove"}]` the case is undisputed.

### H.6 Section F — additional self-checks [upheld in round 3]

F1 to F4 stand unchanged. The checks below are added; each is the filed counterexample of an objection of round 3,
turned into a check of the facility. *Golden set* means the golden paper of F2 together with a module fixture (C7) that
holds the cases JSON cannot express.

- **F5** (R3-M-C1) The reference implementation in use passes the golden set when the grader grades it in place of the
  plugin: every case PASS.
- **F6** (R3-M-C1) With exactly one expectation of the golden set changed to another admissible value that is not what
  the contract requires (`keep` where the contract removes), the grader marks exactly that case disputed, grades no case
  of that paper, prints no pass line, and exits 3.
- **F7** (R3-M-A6) The case of H.1 is in the golden set with the result stated there. A stand-in plugin that catches
  every exception around the whole hook and leaves all messages in place FAILS that case.
- **F8** (R3-K-B3, R3-K-B4, R3-DS-C4, R3-M-B4) The validator's verdicts on the four cases of H.2 are the ones stated
  there; and the case of R3-K-B3, expected `remove`, is in the golden set, where a stand-in that changes nothing FAILS
  it.
- **F9** (R3-M-C2) The case of the second example of H.3 is in the golden set; the real plugin PASSES it, and a stand-in
  that first copies the array into a writable one and then removes the message FAILS it.
- **F10** (R3-M-C3) A stand-in whose default export returns `{}` FAILS every case of a zero-message fixture; a stand-in
  whose hook throws on a zero-message case FAILS that case; the real plugin PASSES a zero-message case.
- **F11** (R3-M-C4) The case of the first example of H.3 is in the golden set; a stand-in that deletes `x` from the
  retained part FAILS it. And the signature function itself is checked: values that JSON serialises alike but that
  differ — `0` and `-0`, a hole and `undefined`, an absent key and a key whose value is `undefined`, an accessor that
  throws and one that returns — have different signatures, and `NaN` differs from every number.

### H.7 B6 — amendment: how a step may end [for vote in round 4]

Source: not an objection. A proposal of the secretariat, recorded in `HANDOFF-20261222.md`, section 4.A.1, and
circulated with v2 for the first time; it is voted on in round 4. If it is not adopted, B6 stays as in v1 and the
validator is changed back to it.

Reason. In every real incident message the step that was cut short carries no `step-finish`: the stream broke right
after `step-start` and an empty `reasoning`. B6 of v1 requires the final step of every assistant message to be closed by
a `step-finish`, so the live exam could not contain the very shape that caused the incident.

Amends: B6, in one point. The parenthetical "(`step-start`, then `reasoning`, `text` or `tool`, then `step-finish`)" and
the sentence "the final step of every assistant message must be closed by a `step-finish`, earlier steps may be ended
implicitly by the next `step-start`" are replaced by the text below. The rest of B6 stands: `history` has 2 to 8
messages that alternate user, assistant, ... starting with a user message and ending with an assistant message; every
`info` is exactly `{ "role": ... }` (no `summary`, no `mode`); user parts are `text` only; a `tool` part has `tool` in
{bash, read}, a `callID` starting with `call_`, and a state with status `completed`, an `input` object, a string `output`
and a `title`; an entry that is not an object is rejected.

**B6 (v2) — steps of an assistant message.** The assistant parts of a message form steps and contain nothing else. A
step begins at a `step-start`; the first part of an assistant message is a `step-start`. A step ends at the first of
three points: its `step-finish`, the next `step-start`, the end of the message. Between a step's `step-start` and its end
there are zero or more of `reasoning` (with a string `text`), `text` (with a string `text`) and `tool` parts; no other
type of part occurs. A `step-finish` and a content part belong to the step that is open at that point, a step that has
not ended. The last step of a message may end at the end of the message: it need not be closed by a `step-finish`.

B8 is unchanged. Example of a poisoned assistant message that is valid under B6 (v2) and invalid under v1:
`[{ "type": "step-start" }, { "type": "reasoning", "text": "" }]` — one step, no content-bearing part, no `step-finish`.

### H.8 A3 — result of the vote [voted in round 3]

Source: the vote on A3 in round 3 (`VOTE_A3` in each member's file). Not an objection.

Amends: nothing in the text of A3. Its marker and the record change.

A3 is adopted as written. The vote of round 3 is unanimous: three `keep`, no `remove`. The reading announced for a split
vote — the one that interferes least with the input — is the reading the vote adopted, so the announcement was not
needed. The dissent recorded in A3 and in section G (MiniMax: such elements are never content-bearing, R1 and R2 should
be applied normally) is withdrawn by the vote. From v2 on, a message cannot be classified exactly in cases (i) to (iv)
of A3 and in case (v) of H.1.

Consequence for papers, from C1 and C6: a message of cases (i) to (iv) must be expected `keep` (H.2); a paper that
expects anything else for it is INVALID — not graded, no verdict — until its examiner has corrected it.

### H.9 Record of round 3

- Sign-off: DeepSeek `object`, Kimi `object`, MiniMax `object`.
- Vote on A3: DeepSeek `keep`, Kimi `keep`, MiniMax `keep` (H.8).
- Objections filed: DeepSeek 1 (C4), Kimi 2 (B3, B4), MiniMax 6 (A6, B4, C1, C2, C3, C4): nine, all upheld (H.1 to
  H.6; listed in H.10).
- Notes filed with the vote (verbatim):
  - DeepSeek: "Voting keep: malformed parts make a message unclassifiable under the brief. I object only to C4’s handling
    of non-array `parts` with `action:"trim"`."
  - Kimi: "A3’s keep rule is conservative, but two paper/canonicalisation rules can mechanically fail a conforming plugin."
  - MiniMax: "Keep is the least-interfering A3 reading. The draft still permits concrete wrong verdicts through
    unspecified inspection errors, id-less trimming, unchecked expectations, descriptor-losing copies, the empty-case
    exemption, and lossy comparison."

### H.10 Objection → source → amendment

| Record | Member, round | Clause (`header`) | What was wrong | Disposed of in |
|---|---|---|---|---|
| R3-M-A6 | MiniMax, 3 | `A6` | an exception while classifying had no normative result | H.1 (A3 case (v), A6); F7 |
| R3-K-B3 | Kimi, 3 | `B3` | a message without a string `info.id` could only be expected `keep` | H.2 (B3, B4); F8 |
| R3-K-B4 | Kimi, 3 | `B4` | a `trim` entry could not name a retained part without an id | H.2 (B4 (c)); F8 |
| R3-DS-C4 | DeepSeek, 3 | `C4` | `trim` with non-array `parts`: the canonical result replaced `parts` | H.2 (B4 (a)); F8 |
| R3-M-B4 | MiniMax, 3 | `B4` | same defect as R3-K-B4 | H.2 (B4 (c)); F8 |
| R3-M-C1 | MiniMax, 3 | `C1` | nothing checked an expectation against the contract | H.5 (C1, C6, E); F5, F6 |
| R3-M-C2 | MiniMax, 3 | `C2` | "deep copy" was undefined and could change the input | H.3 (C2); F9 |
| R3-M-C3 | MiniMax, 3 | `C3` | zero-message cases passed without calling the hook | H.4 (C3); F10 |
| R3-M-C4 | MiniMax, 3 | `C4` | JSON normalisation hid changes to kept values | H.3 (C4, C7); F11 |

### H.11 Points the secretary decided where the filed text left room

Listed so that round 4 can confirm or object to each one by itself.

1. H.1: the closed list of reads made for classification — the filed text says "any exception while inspecting"; and
   the causes of R4's fallback widened from "frozen or not writable" to any exception.
2. H.2 (a): the values allowed for `sent_parts` of a message that cannot be classified — carried over from B3 and B4 of
   v1; the value is never compared.
3. H.3: the result is read from `output.messages` after the call — the reading the grader of v1 already used.
4. H.3: what the signature does not record beyond frozen-ness (identity, key order, prototype, data property versus
   accessor, which function or symbol); the error's `name` and `message` as part of a throw record; the other own keys
   of an array compared except in a trimmed message's `parts`; and the limit on accessors that do not read the same
   every time.
5. H.5: exit code 2 for a fault of the reference implementation; `exam/oracle.mjs` as the default when `--oracle` is
   omitted; the other papers of a run still being graded when one is disputed.
6. H.7: zero or more content parts in a step — the validator already behaves this way.

## I. Amendments after round 4 (v3)

Compiled by the secretariat after round 4 (`exam/facility/rounds/round4/`). Sections A to H are left exactly as they are. Where an
item of I amends a clause, the sentence of the clause named there is replaced by the text given here and the rest of the clause
stays as written; in a conflict, I prevails over A to H.

Round 4, as filed: three objections, all by MiniMax — `H.1`, `H.3` and `C4` (`rounds/round4/minimax.split-a.txt`), recorded as
`R4-M-H.1`, `R4-M-H.3` and `R4-M-C4`. They are filed against H.1 together with H.11-1, against H.3 together with H.11-3, and against
H.3 together with H.11-4. The secretariat reproduced each counterexample with a one-off script written from the v2 text alone
(`rounds/round4/minimax.repro.md`). Objections are quoted as filed.

Markers used in this section:

- **[reproduced in round 4]** an objection of round 4 whose counterexample was reproduced: under the v2 text it gives a wrong
  verdict, or two readings of the v2 text give opposite verdicts.
- **[for vote in round 5]** the amendment that disposes of it. Nothing in I is normative until round 5 signs off.

Every statement in I about a file, a binary or a run is marked. ✅ the secretariat read or ran it in this window; 🔶 it is inferred from
what was read and was not exercised. The commands are in `minimax.repro.md`.

### I.1 A1 and A3 case (v) — blankness [reproduced in round 4] [for vote in round 5]

Source: MiniMax, round 4, objection `H.1`, first half (R4-M-H.1). Filed text:

```text
OBJECTION H.1
reason: The closed list does not cover all classification exceptions, and any mutation exception can occur after partial mutation. The contract therefore has no unique result for valid module inputs.
counterexample: A module makes String.prototype.trim a stable throwing accessor and supplies an assistant message containing step-start and text "". A regex implementation removes it; a caught-trim implementation keeps it. Separately, a Proxy messages array applies every mutation trap and then throws, so rollback cannot restore it.
required_change: Make every exception during classification computation case (v), or prescribe a non-throwing blankness operation. Restrict mutation fallback to failures before mutation, or specify and enforce rollback and reject arrays that cannot guarantee it.
END
```

Reproduced (`repro-h1.mjs`, Part A). ✅ With `String.prototype.trim` replaced by an accessor that throws the same `TypeError` on every
read, the message `a = { info: { id: "a", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text",
text: "" }] }` is removed by an implementation that decides blankness by comparing code units and is kept by one that decides it by
`trim()` inside the per-message catch — the same input, the same v2 text, two results. With the built-ins intact both remove it.

Amends: A1 — "non-blank string" is defined. A3 case (v) (H.1) — the closed list of reads is completed.

*Choice.* MiniMax offers two ways: every exception during the classification computation is made case (v), or a blankness operation
that cannot throw is prescribed. The second is adopted. Under the first, the required result of a message would depend on which
method an implementation happens to call: on the counterexample the plugin that compares code units meets no exception and removes the
message, and the plugin that calls `trim()` meets one and keeps it — both would conform, with two different results. Under the second
there is one blankness for every implementation, and an implementation whose answer differs from it does not give the required result.

**A1 (v3) — blankness.** A string is *blank* when it is empty or when every one of its code units is one of U+0009..U+000D, U+0020,
U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF — the list of B7. Every other string is *non-blank*.
Whether a string is blank depends on its code units and on nothing else. The operation that decides it reads the code units by index
(`s[i]` for every `i` below `s.length`) and compares each one with the characters of the list. It calls no method of the string, of
`String.prototype` or of any other built-in: an index below the length is a property of the string itself and is not looked up on a
prototype, so no module (C7) can make the operation throw or change its answer. How an implementation computes blankness is not
contractual; its answer is. Where an implementation's test throws, or gives another answer, the result it produces is not the one the
contract requires.

**A3 case (v) (v3).** In the closed list of reads of H.1, reading `parts` includes reading its `length` and reading each element by
index. The *classification* of a message is the computation of A3 and A1 to A4 from the reads of that list and from operations that
cannot throw: `typeof`, comparison with `===`, the index reads just named, and the blankness test of A1 (v3). So every exception that
the classification of a message can throw is thrown by a listed read and is case (v). When the classification of a message throws for
an input, the message cannot be classified and its required result is *unchanged*, as H.1 says. When it does not throw, the message can
be classified and its required result follows from A1 to A5. In both cases the required result is a property of the input alone; it
does not depend on how the plugin under test is written.

**Example (the counterexample, as a required result).** JS case (C7): the module replaces `String.prototype.trim` by an accessor that
throws `TypeError` on every read. `messages = [a, b]` with `a` as above and `b = { info: { id: "b", role: "assistant" }, parts:
[{ id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }] }`. Nothing in the classification of `a` throws, and `a` is
an empty assistant message. The contract requires `a` removed and `b` kept: `{"id":"a","action":"remove"}` and
`{"id":"b","action":"keep","sent_parts":["s2","t2"]}`. A plugin that keeps `a` FAILS the case.

**Self-check.** **F12** (R4-M-H.1) The case of the example is in the golden set. The real plugin FAILS it for as long as it
decides blankness by `value.trim()`: with `String.prototype.trim` so replaced, it keeps `a`. The real plugin PASSES it once its
blankness test is brought to A1 (v3), which reads the code units by index and calls no method. A stand-in that decides blankness by
`String.prototype.trim` and keeps `a` FAILS it. And with `String.prototype.trim` so replaced, the validator and the reference
implementation still give the verdicts of this section.

*Consequence for existing code.* ✅ The plugin under test (`empty-reply-guard.js`, function `nonEmpty`) formerly decided blankness by
`value.trim()`. That did not conform to A1 (v3): `String.prototype.trim` can be replaced by an accessor that throws or answers
otherwise. The plugin decides blankness by reading code units by index since commit `d4762d4`, as A1 (v3) prescribes. Both
reference implementations handed in for round 4 (`rounds/round4/kimi.txt`, `rounds/round4/deepseek.txt`) still use `trim()` and
therefore keep `a` of the example, and FAIL F12 once the case is in the golden set; round 5 receives new reference implementations
written to v3.

### I.2 A6 and B9 — a mutation that fails after it has changed the array [reproduced in round 4] [for vote in round 5]

Source: MiniMax, round 4, objection `H.1`, second half (R4-M-H.1); the filed text is quoted in I.1.

Reproduced (`repro-h1.mjs`, Parts B and C). ✅ The `messages` array is a Proxy whose `set` and `deleteProperty` traps apply the
mutation and then throw. A plugin written as R4 prescribes — it catches, rethrows nothing and changes nothing more — returns with the
array `["b","b"]`: neither the input `["a","b"]` nor the result the contract asks for, `["b"]`. "That array is left unchanged" (A6 as
amended by H.1) is not achieved. A rollback does not achieve it either: it needs a copy taken beforehand, and its writes pass through
the traps that have just thrown — each is applied and still throws, so the plugin cannot tell from a normal return which write took
effect. An ordinary array fails the same way: `[p,q,r]` with only index 2 non-writable and non-configurable becomes `["q","r","r"]`,
and `[p,q]` whose index 0 is a setter with a side effect becomes `["p","<hole>"]`.

Amends: A6 — the fallback that H.1 adds gets a condition. B — a ninth rule of admissibility, B9, is added. C1 (H.5) — the reference
implementation reports one more thing. F — one self-check is added.

*Choice.* MiniMax offers two ways: the fallback is restricted to failures that occur before the mutation, or rollback is specified and
enforced and arrays that cannot guarantee it are rejected. The first is adopted. Rollback cannot be enforced. A plugin that has not
copied the array holds nothing to restore from; a plugin that has, restores through the array that has just refused a write; and an
array whose trap applies a write only on some calls can never be restored with certainty. The second way therefore ends in rejecting
such arrays as well, and only adds a rollback that no grader can check. Restricting the fallback gives one rule that a grader can
apply, and the cases it removes from the papers are exactly those for which no plugin can give the required result.

**A6 (v3) — when the fallback applies.** In the text that H.1 adds to A6, "when the mutation of an array throws, for whatever reason,
that array is left unchanged" is replaced by: *when the mutation of an array throws, for whatever reason, and the attempt has not
changed the array, that array is left unchanged, no exception leaves the hook, and every other operation that remains possible is
still carried out.* The attempt has not changed the array when, after the exception, every own property of the array — its `length`,
each index, each other own key — has the value signature (H.3) it had before the attempt. Such a failure is *atomic*. A failure that
is not atomic is not a case for the fallback: no plugin can give the required result for it, and the case is not exercisable by a
paper (B9). R4 never asks a plugin to undo a change.

**B9 (new) — a case whose required mutation fails non-atomically.** When for a case a required mutation — R1 on `messages`, or R2 on
the `parts` array of a message — fails after the attempt has changed that array, the case is INVALID and the paper with it (C6: exit
code 3, cause *invalid*; the paper goes back to its examiner). The plugin under test is not run on that paper.

*How the grader finds it.* Not by running the plugin under test. The reference implementation (H.5) records, before each required
mutation it attempts, the value signature of each own property of the array, and compares after an exception; when they differ, it
notes a non-atomic failure. It reports its notes through a named export `nonAtomicFailures`: an array that `sanitize` empties at the
start of every call and to which it appends one record `{ array, index, name }` for each non-atomic failure. `array` is `"messages"`
or `"parts"`; `index` is the position of the message in the array the reference implementation was given; `name` is the `name` of the
exception, or its type when it has none. The grader reads `nonAtomicFailures` after each call of the reference implementation; an entry
for a case makes the paper invalid. A non-atomic failure is not a fault of the reference implementation (H.5): the grader does not exit
with code 2 for it.

*Frozen arrays stay exercisable.* ✅ An attempt to mutate a frozen array fails before any change (`repro-h1.mjs`, Part D: `splice` at
each position of a frozen array, and the overwrite-and-shorten trim of a frozen `parts` array). The frozen golden case of F9 is valid
under B9.

**Self-check.** **F13** (R4-M-H.1) A module fixture whose case has `messages = [p, q, r]` with index 2 non-writable and
non-configurable, `p` an empty assistant message, is INVALID: the grader exits with code 3 and names the case and the array
(`messages`) as a non-atomic failure, and it does not run the plugin under test on that paper. A fixture whose array is the frozen
array of F9 is valid.

### I.3 C2 — the result of a case; `output.messages` [reproduced in round 4] [for vote in round 5]

Source: MiniMax, round 4, objection `H.3` (R4-M-H.3). Filed text:

```text
OBJECTION H.3
reason: The result definition and the frozen-array fallback impose incompatible possible readings. Reassigning output.messages leaves the supplied array unchanged but changes the graded result.
counterexample: JS case: messages is Object.freeze([a]), where a is an empty assistant message, and expected is keep. A plugin leaves the frozen array untouched but assigns output.messages = []. A6 says the supplied array is unchanged; H.3 grades [], and F9 says this must FAIL.
required_change: State whether output.messages identity is contractual. To preserve A6 and F9, forbid reassignment and compare the supplied array; otherwise amend A6, the frozen golden case and F9 to permit replacement.
END
```

Reproduced (`repro-h3.mjs`). ✅ Scenario 1 is the counterexample: `messages = Object.freeze([a])`, `a` an empty assistant message,
expected `keep`; a plugin leaves the array untouched and assigns `output.messages = []`. Under the *Result* rule of H.3 (the result is
`output.messages` after the call) the case FAILS; under the other reading (compare the array that was passed in) it PASSES. Both
readings have a footing in v2: the *Result* rule and *Comparison* give the first; A6 ("the plugin leaves that array unchanged") and the
example of H.3 ("one that leaves it unchanged PASSES") give the second; and v2 says nowhere whether `output.messages` may be reassigned.
✅ Scenario 2 follows the reason MiniMax filed against H.11-3, "Reading output.messages permits reassignment": on a writable `[a, b]`,
a plugin that never touches the array and assigns the filtered array to `output.messages` PASSES under the *Result* rule, although the
array that was passed in still holds `[a, b]`.

*Fact the choice rests on.* ✅ In the installed opencode 1.19.5 binary the name `experimental.chat.messages.transform` occurs twice.
At both places the code that follows the trigger goes on using the array variable it passed — `{ messages: tt }` on the compaction
path, then `tt.map(...)`; `{ messages: ve }` before a request, then `HS(ve, ...)` — and reads neither the value the trigger returns
nor the `output` object again (`minimax.repro.md`, section 2: the binary, the two offsets, the command). ✅ The open-source code
of the same version says the same (`anomalyco/opencode`, tag `v1.19.5`, commit `810c0eb`; the tag is cited, not the `dev` branch,
where the two files have since moved and no longer hold these lines). In `packages/opencode/src/session/prompt.ts`, line 1255,
`yield* plugin.trigger("experimental.chat.messages.transform", {}, { messages: msgs })`, and the code goes on using `msgs` (line
1262, `MessageV2.toModelMessagesEffect(msgs, model)`). In `packages/opencode/src/session/compaction.ts`, lines 378–380, `const msgs =
structuredClone(selected.head)`, then the same trigger with `{ messages: msgs }`, then `const conversation = msgs.map(serialize)...`.
At both places the value the trigger returns is not read, and the `{ messages }` object that was passed in is not read again either:
https://github.com/anomalyco/opencode/blob/v1.19.5/packages/opencode/src/session/prompt.ts and
https://github.com/anomalyco/opencode/blob/v1.19.5/packages/opencode/src/session/compaction.ts. ✅ So the array a plugin is handed is
the only thing through which it changes a request: the installed binary and the open-source code agree, in both places. This was not
exercised on a running opencode.

Amends: H.3 — the *Result* paragraph is replaced. A6 — its last sentence is replaced. F — F9 is replaced and one self-check is added.
H.11-3 is thereby reversed. H.4 and H.5 keep their text: "the result" in them is what this item defines.

*Choice.* MiniMax asks the text to state whether the identity of `output.messages` is contractual, and offers two ways: reassignment
is forbidden and the supplied array is compared, which would keep A6 and F9; or replacement is permitted and A6, the frozen golden case
and F9 are amended. **The identity of `output.messages` is not contractual.** Of the two ways, the result definition of the first is
adopted — the supplied array is compared — for two reasons. It is the array opencode uses. And the *Result* rule of v2 grades an array
opencode never looks at: under it a plugin that changes nothing a request carries passes every case (scenario 2). The prohibition of
reassignment is not adopted, and F9 is amended as the second way says, because both rest on the *Result* rule: once the supplied array
is compared, an assignment to `output.messages` changes no verdict, and forbidding it would fail a plugin for an act that has no effect
— the plugin of the counterexample leaves the frozen array unchanged, which is exactly what R4 requires. A6 and the frozen golden case
are not changed.

**C2 (v3) — result.** [replaces the *Result* paragraph of H.3] The result of a case is the case's `messages` array — the array the
grader passes in `{ messages }` — after the call. The grader compares that array: it computes `S` of every element of it after the call
(*Comparison*, H.3). `output.messages` after the call and the value the hook returns are not part of the contract: neither is compared
and neither can fail a case.

**A6 (v3).** The last sentence of A6 is replaced by: *How the plugin removes an element of the array it was handed — `splice`,
overwriting positions and shortening, or any other way — is not contractual, provided it is that array that is changed: it is the array
whose content reaches the request (C2 (v3)). A message, a part, and the `parts` array of a message have no identity requirement (C4): a
plugin may replace a kept message by an equal object, and for a trimmed message may build a new `parts` array or shorten the old one.*

**R4 and `output.messages`.** When the mutation of the array fails atomically (I.2), the result of the case is that array unchanged.
A plugin that leaves it untouched and assigns `output.messages = []` gives that result and PASSES the case: in opencode the request
still carries the array, unchanged. A plugin that lets the exception of the failed mutation escape FAILS the case (C5).

**F9 (v3).** [replaces F9] The case of the second example of H.3 is in the golden set; the real plugin PASSES it. Two stand-ins that
leave the frozen array untouched PASS it, because they change nothing a request carries: one that removes the message from a copy and
assigns the copy to `output.messages`, and one that assigns `output.messages = []` (the counterexample of R4-M-H.3). Two stand-ins FAIL
it: one that attempts the removal on the frozen array and does not catch the exception (C5), and one that changes the message inside
the frozen array (A7).

**F14** (new) (R4-M-H.3) On a writable case that the contract shortens, by R1 or by R2: a stand-in that leaves the array it was handed
untouched and assigns the shortened array to `output.messages` FAILS the case; a stand-in that shortens the array it was handed PASSES
it; and a stand-in that shortens the array it was handed and then assigns another, equal array to `output.messages` PASSES it, because
what is assigned to `output.messages` is not compared.

*Consequence for existing code.* ✅ The grader reads its result from `output.messages` (`exam/grade.mjs`, line 97), which is the
*Result* rule of v2; under I.3 it reads the array it passed instead. That is a change to the grader, to be made if round 5 adopts I.3.
✅ The plugin under test (`empty-reply-guard.js`, `sanitizeMessages`) and both reference implementations of round 4
(`rounds/round4/deepseek.oracle.mjs`, `rounds/round4/kimi.oracle.mjs`) change the array they are handed in place, so I.3 changes no
verdict of theirs. Nothing was changed in this window.

### I.4 H.3 — value signature and trim comparison; C7 — supported values [reproduced in round 4] [for vote in round 5]

Source: MiniMax, round 4, objection `C4` (R4-M-C4). Filed text:

```text
OBJECTION C4
reason: The signature is not total, and the trim canonical discards state. A retained Map can change without an own-key difference; a data property can become an accessor; a cycle can be retargeted; and trimmed parts lose non-index keys without comparison.
counterexample: JS module: retained part p={id:"p",type:"custom",state:new Map([["x",1]])}; changing the Map entry leaves S(state) unchanged. Likewise, changing p.x from data 1 to a getter returning 1, or retargeting a child cycle, passes. A trimmed parts array with own note=1 may be replaced by the correctly filtered array without note and still pass.
required_change: Reject unsupported module values or extend S to encode internal slots, descriptor kind, inherited state and cycle targets. For trim, preserve and compare the original parts rest keys and descriptor; add corresponding F11 regressions.
END
```

Reproduced (`repro-c4.mjs`). ✅ Under the `S` of H.3: (1) a retained part's `Map` entry changes from 1 to 2 and `S` is the same — a Map
keeps its entries in an internal slot, and `Reflect.ownKeys` gives `[]`; (2) `p.x` goes from the data property `1` to a getter that
returns `1`, and `S` is the same, because the signature does not record the kind of a property; (3) a child cycle is retargeted from the
root to the child itself, and `S` is the same, because both targets are on the path and both read `["cycle"]`; (4) for a trimmed
message whose `parts` array has the own key `note = 1`, a plugin that rebuilds the filtered array without `note` and one that shortens
the array in place both PASS, because the entry for `parts` is compared by its `length` and `items` only. In each of the four cases a
plugin that changed what A7 says is unchanged PASSES.

Amends: H.3 — rules 4 and 6 of the signature, the list of what the signature does not record, the recording before the run, the
canonical result of a `trim` entry and the comparison. C7 — a rule on the values a paper may hold. F — F11 is replaced and two
self-checks are added.

*Choice.* MiniMax offers two ways: unsupported module values are rejected, or `S` is extended to encode internal slots, descriptor
kind, inherited state and cycle targets. Each point gets the way that can be carried out:

- *Internal slots — rejected* (C7 (v3)). No signature written in JavaScript can read an internal slot, a private field, a closure or a
  Proxy's handler. An encoder for `Map` would leave `WeakMap`, `Promise`, class instances and Proxy handlers as they are, so the
  comparator would stay incomplete. A list of what a paper may hold is checked mechanically by the validator, and every admissible
  paper becomes decidable.
- *Descriptor kind — encoded* (rule 6 (v3)). It costs one word per entry and cannot fail.
- *Cycle targets — encoded* (rule 4 (v3)), as the position of the target on the path.
- *Inherited state* — on the paper's side the list admits only the three standard prototypes; the same list is applied to the result,
  so that a plugin cannot introduce such a value either. A change of an object's prototype to another one of the three is neither
  recorded nor compared, as in v2.
- *Trim* — as MiniMax specifies: the canonical result keeps the rest keys recorded for the original `parts` array, and the comparison
  compares them.

**C7 (v3) — supported values.** [added to C7] A module paper builds its cases from *supported values* only. A value is supported when
it is one of:

- `undefined`, `null`, a string, a number (`NaN` and `-0` included), a bigint, a boolean or a symbol;
- an array whose prototype is `Array.prototype`, frozen or not;
- an object whose prototype is `Object.prototype` or `null`, frozen or not;

and, for an array or an object, when each value held by a data property and each array element is supported, and when what an accessor
returns, when it returns, is supported. The *Limit* of H.3 applies to accessors as before. No other value is supported: not a function,
not an instance of a class, not a `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, `RegExp`, `Error`, `Promise`, typed array or
`ArrayBuffer`, and not a `Proxy` in any position. Such a value keeps state that no signature can read, or reports state it does not
have.

The validator checks this rule by reading, for every value reachable from `messages` — through data properties, array elements and
accessors that return — its `typeof`; for an object, `Array.isArray`, `Object.getPrototypeOf`, `Reflect.ownKeys` and the descriptor of
each of its own keys; and `types.isProxy` of `node:util`. A value that is not supported, or whose check throws, makes the paper INVALID
(C6: exit code 3, cause *invalid*), whatever the case's `expected` says. A JSON paper holds supported values only and passes the check
without being read.

Consequence for I.2: the Proxy array of the counterexample of R4-M-H.1 is, from v3 on, not a value a paper may hold. The non-atomic
failures that B9 is written for remain expressible with ordinary arrays (I.2).

**Value signature (v3).** Rules 1 to 3, 5 and 7 of H.3 stand. Rules 4 and 6 are replaced:

- Rule 4 (v3): an object or array already in `Seen` → `["cycle", j]`, where `j` is the position of that object in `Seen`. `Seen` is
  the list of the objects on the path from the root to `v`, the root first, at position `0`.
- Rule 6 (v3): an object → `["object", entries]`, one entry `[key, enumerable, kind, read]` per own key. `key`, `enumerable` and
  `read` are as in H.3. `kind` is `"data"` for a data property and `"accessor"` for an accessor property, read from the property's
  descriptor; it is `"unknown"` when the descriptor cannot be read (rule 7). The entries of `rest` in rule 5 have the same form.

*What the signature does not record* (v3) replaces the paragraph of H.3: object identity; key order; the prototype; frozen-ness —
whether an object or an array is frozen, sealed or non-extensible, and the `writable` and `configurable` flags of its properties; and
which function or symbol it is — for a data property, and for the getter or the setter of an accessor. Everything else that the
signature records is compared, and whether a property is a data property or an accessor is recorded from v3 on.

**Recording before the run (v3).** [replaces the paragraph of H.3] For each case, before the hook is called (C2), the grader records
`S` of every message, each message being the root of its own signature. The signature of a message's `parts` array and of each of its
parts is the one it has in the signature of the message, at the position it has there. A signature recorded with another root is never
put into a canonical result: the `j` of a cycle depends on the root — the same self-reference of a part reads `["cycle",0]` in a
signature of the part alone and `["cycle",2]` inside the signature of its message (`repro-c4-v3check.mjs`).

**Canonical result (v3).** [replaces the `trim` sentence of H.3] An entry with action `trim` contributes the recorded signature of its
message in which the entry for the key `parts` is replaced by an entry with the same `enumerable` flag and the same `kind` as the
recorded entry and, as `read`, the signature of an array of length `k` — `k` being the number of entries in `sent_parts` — whose
elements are the signatures that the parts named in `sent_parts` have in the recorded signature of the message, in that order, and
whose `rest` is the `rest` that the message's `parts` array has in the recorded signature of the message. The `keep` and `remove`
sentences of H.3 stand.

**Comparison (v3).** [replaces the comparison sentence of H.3] After the run the grader computes `S` of every message of the result
(C2 (v3)). The case PASSES when the result has the canonical length and, at every position, the signature of the result message equals
the canonical signature at that position — the entry for `parts` of a trimmed message included, by its `kind`, `length`, `items` and
`rest`; the exception of v2 for a position expected `trim` is withdrawn — and when every value of the result is supported (C7 (v3)). A
result that holds an unsupported value, or whose check throws, FAILS the case. The rest of the paragraph of H.3 stands: no value is
passed through JSON, and a plugin that replaces a kept message by an equal object still PASSES.

**Examples (the counterexample, as required results).** (1) A module paper with a kept part `p = { id: "p", type: "custom", state:
new Map([["x", 1]]) }` is INVALID by C7 (v3). (2) JS case: kept part `p = { id: "p", type: "custom", x: 1 }`, expected `keep`; a
plugin that replaces `x` by a getter that returns `1` FAILS. (3) JS case: kept part `p = { id: "p", type: "custom", child: {} }` with
`p.child.up = p`, expected `keep`; a plugin that assigns `p.child.up = p.child` FAILS. (4) JS case: one assistant message `m` whose
`parts` is `[{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" }, { id: "s2",
type: "step-start" }, { id: "t2", type: "text", text: "x" }, { id: "f2", type: "step-finish" }]` with the own key `note = 1` on the
`parts` array, expected `{"id":"m","action":"trim","sent_parts":["s2","t2","f2"]}`. A plugin that rebuilds the filtered array without
`note` FAILS. A plugin that shortens the array in place PASSES, and so does one that builds a new array and carries `note` over.

**Self-checks.** **F11 (v3)** [replaces F11] The case of the first example of H.3 is in the golden set; a stand-in that deletes `x`
from the retained part FAILS it. And the signature function itself is checked: values that JSON serialises alike but that differ — `0`
and `-0`, a hole and `undefined`, an absent key and a key whose value is `undefined`, an accessor that throws and one that returns —
have different signatures, and `NaN` differs from every number; a data property and an accessor that returns the same value have
different signatures; and a reference to the root and a reference to an object in the middle of the path have different signatures.
**F15** (new) (R4-M-C4) The cases (2) to (4) of the examples are in the golden set with the verdicts stated there. And on a kept part
of the golden set, a stand-in that stores a `Map` in the part FAILS that case.
**F16** (new) (R4-M-C4) Module fixtures are INVALID, each with exit code 3 and the case named: one with a kept part holding a `Map`,
one holding a `Proxy`, one holding an instance of a class, and one holding a function. The fixtures of F7 (a throwing accessor) and of
F9 (a frozen array) stay valid.

### I.5 Objection → source → amendment

| Record | Member, round | Clause (`header`) | What was wrong | Disposed of in |
|---|---|---|---|---|
| R4-M-H.1 | MiniMax, 4 | `H.1` | blankness could throw, or change with `String.prototype.trim`; the fallback asked for an unchanged array after a mutation that had already changed it | I.1 (A1, A3 (v)); I.2 (A6, B9, C1); F12, F13 |
| R4-M-H.3 | MiniMax, 4 | `H.3` | two readings of the result gave opposite verdicts, and the *Result* rule graded an array opencode does not use | I.3 (C2, A6); F9 (v3), F14 |
| R4-M-C4 | MiniMax, 4 | `C4` | the signature recorded neither the kind of a property nor the target of a cycle and could not record internal slots; the trim comparison dropped the rest keys | I.4 (H.3, C7); F11 (v3), F15, F16 |

### I.6 Points the secretariat decided where the filed text left room

Listed so that round 5 can confirm or object to each one by itself.

1. I.1: blankness is prescribed as a comparison of code units over the list of B7, and an exception in the computation is not made an
   instance of case (v); the closed list of reads is completed by `parts.length` and the index reads of `parts`.
2. I.2: a non-atomic failure makes the paper INVALID (exit code 3) and is not a fault of the facility (exit code 2);
   `nonAtomicFailures` is the channel by which the reference implementation reports it.
3. I.3: the result is the array the grader passed; neither `output.messages` nor the value the hook returns is compared or forbidden.
   This reverses H.11-3 and the stand-ins of F9. It rests on the two call sites of the hook in the installed opencode binary.
4. I.4: the list of supported values — in particular that a paper may hold no `Proxy` and no function; a cycle is recorded by the
   position of its target on the path; the same list is applied to the result; the rest keys of a trimmed `parts` array are compared
   through the rest recorded before the run, and the elements of a trimmed `parts` array are taken from the signature of the message.

### I.7 Record of the reproduction

- Scripts, in `exam/facility/rounds/round4/`: `repro-h1.mjs`, `repro-h3.mjs`, `repro-c4.mjs` (the three counterexamples, written from
  the v2 text) and `repro-c4-v3check.mjs` (a check that the amended rules of I.4 separate the four cases). Record:
  `minimax.repro.md`.
- SHA-256 of the first 165 lines of this file, taken before and after section I was appended:
  `41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f` — unchanged.

## J. Amendments after round 5 (v4)

Compiled by the secretariat after round 5. Sections A to I stay as they are; this section amends them and rewrites none of their text.
Each item says how it stands:

- **[reproduced in round 5]** the counterexample was run against the text of v3 by a one-off script and gives the wrong verdict
  (`rounds/round5/<member>.repro.md`);
- **[for vote in round 6]** proposed by the secretariat, to be confirmed or objected to in round 6.

The secretariat reproduces, audits and drafts. It does not vote and does not speak for a member.

### J.1 C7 — a symbol is not a supported value; a symbol key is not supported [reproduced in round 5] [for vote in round 6]

Sources: two objections of round 5, filed against one defect. Kimi, objection `C7` (`rounds/round5/kimi.split-a.txt`, lines 11-15), filed
text:

```text
OBJECTION C7
reason: C7 admits symbols although S cannot distinguish them. The grader can therefore PASS a plugin that changes a retained message, contrary to A7; symbol-keyed own properties have the same defect.
counterexample: In an otherwise admissible 30-case module paper, use messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",x:Symbol("before")}]}] and expected keep with sent_parts:["p"]. A stand-in replaces x with Symbol("after"). Both signatures contain ["symbol"], so the case PASSES although the retained part changed.
required_change: Remove symbols from supported values and reject own symbol keys; invalidate papers containing either and FAIL results introducing either. Alternatively, provide an identity-correct cross-instance encoding. Add this case and a symbol-key variant as regressions.
END
```

DeepSeek, objection `I.6.4` (`rounds/round5/deepseek.split-a.txt`, lines 13-17), filed text:

```text
OBJECTION I.6.4
reason: C7 admits symbols as supported, but S encodes every symbol identically and H.3 says which symbol is not recorded, so a plugin can change a kept symbol without detection.
counterexample: Module case: messages=[{info:{id:"m",role:"assistant"},parts:[{id:"p",type:"text",text:"x"}],tag:Symbol("x")}], expected=[{id:"m",action:"keep",sent_parts:["p"]}]. Plugin sets messages[0].tag=Symbol("x"). S(tag)=["symbol"] before and after; grader passes, violating A7.
required_change: Remove symbol from C7 supported values, or extend S to distinguish symbols by description and occurrence and record the symbol; add a self-check covering same-description replacement.
END
```

Reproduced (`rounds/round5/repro-symbol.mjs`; `kimi.repro.md`, `deepseek.repro.md`). ✅ Both papers are valid by C7 (v3), which lists
`a symbol` among the supported values. ✅ Kimi's counterexample: a stand-in replaces `x` of a kept part by another symbol; `x` is another
symbol afterwards and `S` of the message is the same before and after, because rule 3 writes every symbol as `["symbol"]`; the case PASSES.
✅ DeepSeek's counterexample: a stand-in assigns a new `Symbol("x")` to `tag` of a kept message; `S(tag)` is `["symbol"]` before and after;
the case PASSES. ✅ Symbol keys, which Kimi names in the same objection: a symbol key is written as `String(symbol)`, so a stand-in that
replaces the key `Symbol("k")` of a kept part by another `Symbol("k")` PASSES as well, and so does one that replaces it by the string key
`"Symbol(k)"` on a part whose other keys sort before `"Symbol(k)"`. ✅ One change to a symbol key is seen: the value under it. In every case
that PASSES, A7 is violated: the kept message is not unchanged.

Amends: C7 — the list of supported values and the validator's check. C4 — the comparison of the result, by reference to I.4.

*Choice.* Both members offer two ways: symbols are removed from the supported values, or `S` is extended to say which symbol it is ("an
identity-correct cross-instance encoding", Kimi; "by description and occurrence", DeepSeek). **The first way is adopted.** The second
cannot be carried out. A description is not a symbol's identity (`Symbol("x") !== Symbol("x")`), and a symbol need not have one
(`Symbol().description` is `undefined`). The canonical result and the reference result are computed on two instances that share no object
(C1 (v2)), and the symbols of a module paper are made anew each time its module is evaluated (H.3, *Instance*); the only thing about a
symbol that two instances share is the key of the global registry, which a local symbol does not have (`Symbol.keyFor`; `deepseek.repro.md`).

**C7 (v4) — symbols.** [added to C7] A symbol is not a supported value, and a symbol key is not supported either, whatever the symbol is:
local, or one of the global registry (`Symbol.for`). The validator checks it by `typeof` of every value reachable from `messages` — through
data properties, array elements and accessors that return — and by `typeof` of every key that `Reflect.ownKeys` gives for every object and
array. A symbol in a paper makes the paper INVALID (C6: exit code 3, cause *invalid*), whatever the case's `expected` says, and the plugin
under test is not run on that paper. A symbol in the result FAILS the case: the comparison of I.4 is applied as it stands — "every value of
the result is supported (C7 (v3))"; "A result that holds an unsupported value, or whose check throws, FAILS the case". Rule 3 of the
signature stands unchanged: it still writes `["symbol"]`, so that computing a signature does not throw on a result that holds one.

**Examples (the counterexamples, as required results).** (1) *Kimi's counterexample.* Module paper:
`messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",x:Symbol("before")}]}]`, expected keep with `sent_parts:["p"]`. The
paper is INVALID by C7 (v4): exit code 3, cause *invalid*; the stand-in is not run. (2) *DeepSeek's counterexample.* Module paper:
`messages=[{info:{id:"m",role:"assistant"},parts:[{id:"p",type:"text",text:"x"}],tag:Symbol("x")}]`,
`expected=[{id:"m",action:"keep",sent_parts:["p"]}]`. INVALID by C7 (v4): exit code 3; the stand-in is not run. (3) The two cases with
strings where the counterexamples hold symbols — `x:"before"` in (1), `tag:"x"` in (2) — are valid, and the stand-ins FAIL them: one that
assigns `Symbol("after")` to `x`, and one that assigns `Symbol("x")` to `tag`. A kept part with the string key `k` is valid too, and a
stand-in that replaces the key by `Symbol("k")` FAILS the case (`rounds/round5/signature-audit.mjs`, its section `J.1`).

**F17** (new) (R5-K-C7, R5-DS-I.6.4) Module fixtures are INVALID, each with exit code 3 and the case named, and the plugin under test is
not run on them: Kimi's counterexample (1), DeepSeek's counterexample (2), a kept part with the symbol key `Symbol("k")`, and a kept part
with `x: Symbol.for("x")`. On papers that hold strings in those places, the three stand-ins of (3) FAIL their case.

### J.2 Record of round 5

**Signoff and votes on I.6.** ✅ Read from `rounds/round5/kimi.split-a.txt` and `deepseek.split-a.txt` (lines 1-10 of each):

| Member | SIGNOFF | I6.1 | I6.2 | I6.3 | I6.4 | Objections filed |
|---|---|---|---|---|---|---|
| Kimi | `object` | confirm | confirm | confirm | object | 1 (`C7`) |
| DeepSeek | `object` | confirm | confirm | confirm | object | 1 (`I.6.4`) |
| MiniMax | no reply | — | — | — | — | — |

MiniMax did not answer in round 5: its first fragment timed out and its second came back empty, and what was received is recorded as
UNUSABLE (`rounds/round5/minimax.*`; the run is described in `W4c-round5/REPORT.md`, sections 2 and 4). The secretariat does not infer
its stand.

**Objections.** Two, both against C7 (v3), both upheld by reproduction (J.1). Neither member filed an objection against I.1, I.2, I.3 or
the other points of I.6. What follows from that for the adoption of section I is not decided here.

**Reference implementations handed in.** Kimi and DeepSeek each handed in one, in three fragments written as three modules that import one
another; MiniMax handed in none. ✅ Taken together as one file, fragment after fragment, both do not parse: `node --check` stops at line 120
of Kimi's and at line 93 of DeepSeek's, each at `import { classifyMessage } from './classify.mjs';`, with `SyntaxError: Identifier
'classifyMessage' has already been declared` (exit code 1) — the first fragment of each defines `classifyMessage`, and the third imports it.
The concatenations are kept as `exam\facility\rounds\round5\kimi.concat-broken.mjs` and `deepseek.concat-broken.mjs` and still give that
result. ✅ While this window was open, another window changed the facility so that it keeps the fragments as three modules and writes an
entry module for them (commit `9f622f1`, 2026-12-23 15:08:02, "fix: assemble reference implementations as modules"); the result is
`exam\oracles\kimi\` and `exam\oracles\deepseek\`, each holding `classify.mjs`, `rewrite.mjs`, `sanitize.mjs` and `index.mjs`, and both are
recorded as usable in `rounds\round5\kimi.assemble.json` and `deepseek.assemble.json`. J.7 proposes the rule for it.

**Reproduction and audit of this round.** Scripts, in `exam/facility/rounds/round5/`: `repro-symbol.mjs` (the two counterexamples and
the symbol-key variants, written from the v3 text) and `signature-audit.mjs` (the audit of J.3, the grading on two instances of J.4, the
control that its numbers are counted by scope, and the results of F17). Records: `kimi.repro.md`, `deepseek.repro.md`, `signature-audit.md`;
the raw output of the audit is `signature-audit.out.txt`. ✅ SHA-256 of the first 165 lines of this file, taken before section J was
appended:
`41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`; the file had 950 lines and the SHA-256 of all of it was
`e82134eec359f86192bc457d4dca88dc12bbaefed9ced8e8e35ca4044c54b65a`.

**Consequence for existing code.** Nothing was changed in this window. `exam/validate.mjs` and `exam/grade.mjs` were not read in it, so
this section does not say what they implement; which of I.4, J.1, J.4 and J.5 they already carry is to be read from them before they are
changed.

### J.3 Value signature — audit for values that differ and sign alike [for vote in round 6]

Source: the secretariat's audit of this round; no member filed it. Rounds 3, 4 and 5 each brought a new blind spot of the value signature
(R3-M-C4, R4-M-C4, R5-K-C7 and R5-DS-I.6.4), so the question is asked once for the whole range of supported values: *are there two values
that A7 says are different and whose signatures are the same?*

*Method.* ✅ `rounds/round5/signature-audit.mjs` (command and raw output: `rounds/round5/signature-audit.md`) holds a list of 99 pairs. Every
pair is built as the `messages` array of a one-case module paper, so that the validator's check applies to it as well. For each pair the
script computes both signatures — under the text of v3, and under the rules proposed in J.4 — runs the check proposed in J.5 on both values,
and gives one of five verdicts. The ids below are the ids of the script.

*Result.* ✅ Of the 99 pairs, 17 are acceptable equivalences, listed in J.5 with a reason; 54 are told apart by the signature of v3 already;
11 are told apart from v4 on (J.4); 17 have the same signature under every rule, and one of their two values is not supported from v4 on (J.1,
J.5). No pair is left without one of the two conclusions asked for: told apart, or an acceptable equivalence.

*Told apart since v3 — 54 pairs; nothing to amend.* D01 a data property and a getter with the same result; D02 a hole and an `undefined`
element; D03 a key that is absent and a key whose value is `undefined`; D04 an enumerable and a non-enumerable key; D05 an array with an
extra own key and one without; D06 that key enumerable and non-enumerable; D07, D08 an index-like own key that is not an index (`"01"`,
`"4294967295"`) and no such key; D09 `NaN` and `0`; D10 `NaN` and `"NaN"`; D11 `-0` and `0`; D12 `-0` and `"0"`; D13 `1` and `"1"`; D14 `1`
and `1n`; D15 `1n` and `2n`; D16, D17 bigint values that a number could not tell apart; D18-D22 five pairs among strings that hold a lone
high surrogate, a lone low surrogate, a surrogate pair and `"\uFFFD"`; D23 a part that refers to itself and a copy that refers to the
original; D24 a child cycle aimed at the part and one aimed at the child; D25 a setter-only accessor and a data property `undefined`; D26 an
accessor that throws and one that returns; D27 a hole and a getter slot that returns `undefined`; D28 an extra key absent and present with
`undefined`; D29 `1` and `true`; D30 `Infinity` and `1e308`; D31 `NaN` and `Infinity`; D32 `0.1+0.2` and `0.3`; D33 `5e-324` and `0`; D34
`Number.MAX_SAFE_INTEGER` and `2**53`; D35 `""` and `"\u0000"`; D36 one string in NFC and in NFD; D37, D38 a throw with another name and
with another message; D39 `undefined` and `null`; D40 the array `[1]` and the object `{0:1}`; D41 an own key `"__proto__"` absent and
present; D42 a cycle aimed at the message and one aimed at its part; D43 `[hole]` and `[]`; D44 a hole and a slot whose getter throws; D45
the value under a symbol key, `1` and `2`; D46 a non-writable property that is enumerable and one that is not; D47 the keys `"\uD800"` and
`"\uDC00"`; D48 the key `""` absent and present; D49 a non-enumerable accessor and a non-enumerable data property; D50 a hole and a
setter-only slot; U03 two instances of a class; U04 two proxies; U09 a boxed number and the number; V13 a setter-only accessor and the same
setter with a getter added. (U03, U04 and U09 hold values that the list rejects besides, and so does the second value of D42 from v4 on, J.5.
They stand here to show that the signature alone already tells them apart.)

*Not supported — 17 pairs; the signatures are the same, and the list of J.5 rejects one of the two values.* Rejected since v3: U01 a
function; U02 a `Map`; U05, V20 an array whose prototype was switched away from `Array.prototype`; U06 an object whose prototype is
`Array.prototype`; U07 a getter that returns a `Map`; U08 a boxed boolean. Rejected from v4 on: V01, V04 a symbol as a value (J.1); V02, V03 a
symbol key (J.1); V07, V08, V09, V10, V21 an object that is reached from an element of `parts` and from somewhere else as well (J.5); V11 an
object that is reached from two messages (J.5).

*Told apart from v4 on — 11 pairs (J.4).* V05, V17, V22 one object reached twice inside one part, and two equal copies; V06, V18, V19 one
object reached twice inside the message outside `parts`, and two equal copies; V12, V16 a getter and the same getter with a setter added;
V14, V15 a slot of an array — a data element and a getter with the same result, an enumerable and a non-enumerable element; U10 an accessor
with neither a getter nor a setter and a setter-only accessor (the first value is not supported as well, J.5).

*Acceptable equivalences — 17 pairs; J.5 lists each with its reason.* E01 object identity; E02, E03, E17 the order of own keys; E04-E10,
E16 frozen-ness; E11 the prototype of an object; E12, E13 which function a getter or a setter is; E14, E15 what a thrown value is beyond
its name and message.

### J.4 H.3 — value signature (v4) [for vote in round 6]

Source: the audit of J.3. Amends: H.3 — rules 5 and 6, the list of what the signature does not record, the canonical result of a `trim`
entry and the comparison; I.4 — one rule is added beside rule 4 (v3).

Rules 1 to 3 of H.3, rule 4 (v3) and rule 7 of H.3 stand. The following are added or replaced.

- *Scopes and numbers (new).* The root of a signature is the message (*Recording before the run*). Objects are numbered *by scope*. There
  is one scope for the root and for everything that is reached from it without passing through an element of the array that the root's own
  property `parts` reads, when it reads an array — that array and its other own keys included; and there is one scope for each own element
  of that array: the element and everything that is reached from it. A root without such a property has one scope. Every object and array
  is given a number when it is signed in full: `0`, `1`, `2`, … in the order in which it is signed, counted anew in each scope.
- *Rule 4b (v4) — a repeated object.* An object or array that is not in `Seen` and has a number in the scope in which it is met →
  `["shared", k]`, where `k` is that number; it is not signed again. An object or array that is in `Seen` is a cycle and stays with rule 4
  (v3): `["cycle", j]`.
- *Rule 5 (v4).* An array → `["array", n, items, rest]`: `n` is its `length`; `items` has one entry per index from `0` to `n - 1` —
  `["hole"]` when the index is not an own property of the array, otherwise an *item entry* `[enumerable, kind, read]`, whose three parts
  have the meanings they have in rule 6; `rest` holds the array's own keys other than the indices and `length`, each as in rule 6 and
  sorted as in rule 6. An own key of an array is an *index* when it is a canonical numeric string for an integer from `0` to `2^32 - 2`;
  every other own key is a rest key — `"01"`, `"1e0"` and `"4294967295"` included.
- *Rule 6 (v4).* An object → `["object", entries]`, one entry `[key, enumerable, kind, read]` per own key. `key`, `enumerable` and `read`
  are as in I.4. `kind` is read from the property's descriptor: `"data"` for a data property; `"accessor:get"` for an accessor with a
  getter and no setter; `"accessor:set"` for one with a setter and no getter; `"accessor:get,set"` for one with both; `"unknown"` when the
  descriptor cannot be read (rule 7). A getter or a setter counts as present when the descriptor's `get` or `set` is a function. The entries
  of `rest` in rule 5 have the same form.
- *Compared as data.* Two signatures are compared in memory, array by array and string by code unit. A signature is not turned into text
  for the comparison, nor written to a file and read back for it: a lone surrogate in a string is kept by the signature and is lost in
  UTF-8 text (`signature-audit.mjs`, F3).
- *Canonical result (v4)* [replaces the `trim` sentence of I.4] An entry with action `trim` contributes the recorded signature of its
  message in which the entry for the key `parts` is replaced by an entry with the same `enumerable` flag and the same `kind` as the
  recorded entry and, as `read`, the signature of an array of length `k` — `k` being the number of entries in `sent_parts` — whose items
  are, for each part named in `sent_parts`, in that order, what the item entry of that part reads in the recorded signature of the message
  (a hole stays `["hole"]`), and whose `rest` is the `rest` that the message's `parts` array has in the recorded signature of the message.
- *Comparison (v4)* [replaces the comparison sentence of I.4] After the run the grader computes `S` of every message of the result (C2
  (v3)). The case PASSES when the result has the canonical length and, at every position, the signature of the result message equals the
  canonical signature at that position — except that, at a position expected `trim`, the entry for `parts` is compared by its
  `enumerable` flag, by its `kind`, by the `length` and the `rest` of its array, and item by item by what each item reads: the item entry
  of the result against the item of the canonical, a hole against a hole. The `enumerable` flag and the `kind` of an item are not compared
  at a position expected `trim`. And the case PASSES only when every value of the result is supported (C7 (v4)).

*What the signature does not record* (v4) replaces the paragraph of I.4: object identity; key order; the prototype; frozen-ness — whether
an object or an array is frozen, sealed or non-extensible, and the `writable` and `configurable` flags of its properties; which function
the getter or the setter of an accessor is; and, at a position expected `trim`, the `enumerable` flag and the `kind` of an item of the
`parts` array. The numbers of rule 4b are recorded and compared, and so is the `kind` of an item entry and of a `rest` entry.

*Why the numbers are counted by scope.* The canonical result of a trimmed message is taken from the signature recorded before the run; it
is not computed again on a trimmed value, which does not exist before the run. ✅ With the numbers counted in one scope for the whole
message, that canonical disagrees with the result of a plugin that does exactly what the contract asks: on two trim cases, one with an
object held twice by a retained part that follows the removed parts and one with an object held twice by the message outside `parts`, such
a plugin — it shortens `parts` in place — FAILS, because the numbers of the retained objects were counted past objects that the trim
removed (`signature-audit.mjs`, last section). Counted by scope, the numbers inside a retained part are the same before and after the
trim, and so are the numbers of the message outside `parts`: the same plugin PASSES, and the canonical computed from one instance equals
the one computed from another, equal instance (G2, G9).

*Why an item is compared by what it reads at a position expected `trim`.* ✅ `Array.prototype.splice` writes an element that it moves as a
data property that is enumerable, writable and configurable, and leaves an element that it does not move as it was (`signature-audit.mjs`,
F1 and F2). A plugin that shortens the array in place therefore holds a moved part in another way than the paper did, and a plugin that
builds a new array holds every part as a data property; A6 (v3) allows both. So no rule about the way a retained part is held can hold for
the two at once. Compared by what the item reads, both PASS — on a case whose kept part was held by a getter slot as well as on an
ordinary one (G2, G3). What it costs is in J.5: at such a position a plugin that turns the slot of a retained part into a stable getter
with the same result PASSES (G4).

*Consequence for the self-checks of v3.* ✅ Every pair that F11 (v3) names is in the list of J.3 and is told apart under the rules of this
item as well: D11, D02, D03, D26, D09, D31, D01, D42. The examples (2) and (3) of F15 are too (D01, D24). Example (4) of F15 — a trimmed
`parts` array that loses its extra own key — was not run again under the rules of this item; the comparison of `rest` is the one of I.4,
unchanged.

### J.5 C7 — supported values (v4); the acceptable equivalences; self-checks [for vote in round 6]

Source: the audit of J.3, and J.1 for symbols. Amends: C7 (v3) — the list of supported values and the validator's check. F — F18 and F19
are added.

**C7 (v4) — supported values.** [replaces the first list of C7 (v3) where it differs, and adds to the rest] A value is supported when it is
one of:

- `undefined`, `null`, a string, a number (`NaN` and `-0` included), a bigint or a boolean — a symbol is not (J.1);
- an array whose prototype is `Array.prototype`, frozen or not;
- an object whose prototype is `Object.prototype` or `null`, frozen or not;

and, for an array or an object, when each of its own keys is a string (J.1), when each value held by a data property and each array
element is supported, and when what an accessor returns, when it returns, is supported. An accessor property has a getter or a setter or
both; one with neither is not supported. No other value is supported, as C7 (v3) says. The *Limit* of H.3 applies to accessors as before.

*No sharing across parts.* An object or array that is reached from an element of a message's `parts` array — the element itself included —
is not reached from anywhere else: not from another element of that array, not from another own key of that array, not from any other own
property of the message. *Reached* means read through a data property, an array element or an accessor that returns, starting from the
place named. The objects on the path from the message down to a reference are not reached by it: a reference to the message, to its
`parts` array or to an object above it inside the same part is a cycle (rule 4), not sharing.

*No sharing across messages.* An object or array that is reached from one message of a case is not reached from another message of the
case.

*How the validator checks it.* As C7 (v3) says — `typeof`, `Array.isArray`, `Object.getPrototypeOf`, `Reflect.ownKeys`, the descriptor of
each own key, `types.isProxy` of `node:util` — and in addition: `typeof` of every own key, for a symbol (J.1); for every accessor property,
whether its descriptor has a getter or a setter that is a function; and, with one table for the whole case, the scope in which each object
or array is first signed in full under rule 4b (J.4). An object or array that is signed in full a second time — under another scope, or
under another message — breaks one of the two rules above. A value that is not supported, or whose check throws, makes the paper INVALID
(C6: exit code 3, cause *invalid*), whatever the case's `expected` says. The same check is run on the result; a result that breaks it FAILS
the case. A JSON paper holds supported values only and passes the check without being read.

*Why these two rules, and not an encoding.* ✅ Numbers are counted by scope (J.4), so the signature does not see a reference that crosses
from one scope into another: the object is signed in full at each place it is met, exactly as two equal copies would be — V08, V09 and
V21 have the signature of their copies. To see it, the number of an object would have to name its scope, and a scope is an element of
`parts` by its position; a trim shifts those positions and removes some of them, so the canonical — taken from the signature recorded
before the run — would need a rule for renumbering that the secretariat did not write and could not check. So the value is taken off the
papers instead, as C7 (v3) takes off `Map`, `Set` and the rest: a list that the validator checks makes every admissible paper decidable.

**Acceptable equivalences.** ✅ On supported values, two values with the same signature are the same value, except for the equivalences of
this list. Each is a difference that the signature does not record, on purpose; the ids are those of the audit (J.3).

| # | Equivalence | Why it is accepted |
|---|---|---|
| 1 | Object identity: an equal object, array, part or message in place of another (E01) | C4: there is no identity requirement; a plugin may replace a kept message by an equal object |
| 2 | The order of own keys (E02, E03, E17) | the signature sorts keys; a serialised object does not depend on the order of its keys |
| 3 | The prototype of an object: `Object.prototype` or `null` (E11) | as I.4 says: a serialised object carries no prototype |
| 4 | Frozen-ness — frozen, sealed, non-extensible or ordinary; the `writable` and `configurable` flags (E04-E10, E16) | C7: "Frozen-ness itself is not compared, only values"; R4 needs frozen arrays on the papers, and F9 grades a plugin by what it leaves in the array |
| 5 | Which function a getter or a setter is (E12, E13) | no signature can read a function; a getter is compared by what it returns, which is exact only for a stable getter (the Limit of H.3); a setter is never called, so nothing can be said about it |
| 6 | What a thrown value is, beyond its name and its message (E14, E15) | rule 6 of H.3 reduces a throw to its name and message, so that computing a signature never throws |
| 7 | At a position expected `trim`: the `enumerable` flag and the `kind` of an item of `parts` | J.4: `splice` writes an element that it moves as a data property (F1, F2) |

The *Limit* of H.3 is not an equivalence and stays what it is: the comparison is exact only for an accessor that gives the same result, or
throws the same way, on every read, and a paper must not contain any other accessor.

**Examples (as required results).** (1) JS case: kept part `p = { id: "p", type: "text", text: "x", a: o, b: o }`, expected `keep`; a
plugin that assigns an equal copy to `b` FAILS. (2) JS case: kept message whose `parts` is `[{ id: "p", type: "text", text: "x" }]`, expected `keep`; a
plugin that replaces slot `0` by a getter that returns the same part FAILS. (3) JS case: kept part `p = { id: "p", type: "text", text: "x" }`
with an accessor `x` that has a getter returning `1` and no setter, expected `keep`; a plugin that adds a setter to `x` FAILS. (4) JS case,
trimmed: one assistant message `m` whose `parts` is `[s1, t1, f1, s2, t2, f2]` — `s1`, `s2` `step-start` parts, `f1`, `f2` `step-finish`
parts, `t1` a `text` part whose `text` is `""`, `t2` a `text` part whose `text` is `"x"` that holds one object under `a` and under `b` —
with `expected {"id":"m","action":"trim","sent_parts":["s2","t2","f2"]}`. A plugin that shortens `parts` in place PASSES, and so does one
that builds the new array; one that first assigns an equal copy to `t2.b` FAILS. (`signature-audit.mjs`, G1, G5, G6, G2.)

**Self-checks.** **F18** (new) (audit of J.3) The list of J.3 is kept with the facility as a table of fixtures, one per pair. For every
pair that is not one of the seven equivalences above, the facility computes both signatures under J.4 and runs the check of this item on
both values: the signatures differ, or one of the two values is not supported. A pair for which neither holds fails the self-check; a pair
added to the table later is checked with the rest. **F19** (new) (audit of J.3) The four examples above are in the golden set with the
verdicts stated. On two more trimmed cases a plugin that shortens `parts` in place PASSES and so does one that builds the new array: one
whose kept part is held by a getter slot, and one whose message holds one object under two own properties outside `parts`. For every case
of the golden set, the canonical computed from one instance equals the canonical computed from another, equal instance. Module fixtures
are INVALID, each with exit code 3 and the case named: one whose object is reached from two parts; one that holds the same part object in
two slots; one whose message refers to its own part from a property outside `parts`; one whose `parts` array has an own key that refers to
an object below a part; one whose object is reached from two messages; and one with an accessor property that has neither a getter nor a
setter. And the equivalences are graded as listed: on a kept case, a plugin that freezes a retained message, one that reorders the keys of
a retained part, and one that replaces a retained object by a `null`-prototype object with the same own properties PASSES.

### J.6 Points the secretariat decided where the filed text left room

Listed so that round 6 can confirm or object to each one by itself. In each, the way not taken is named.

1. J.1: a symbol key is rejected together with a symbol value. Kimi's filed text asks for it; DeepSeek's speaks of symbols only. The second
   way that both members offer — an encoding that says which symbol it is — is not taken.
2. J.1: the papers of the two counterexamples are INVALID from v4 on, so the stand-ins of the counterexamples are not run on them. Both
   members ask for a self-check in which the replacement of a retained symbol FAILS; F17 runs stand-ins of the same kind on papers that
   hold strings where the counterexamples hold symbols, because no paper may hold a symbol any more.
3. J.1: rule 3 of the signature is not deleted; it still writes `["symbol"]`. The signature is computed on results as well as on papers and
   must not throw on a result that holds a symbol; the symbol is caught by the check of the supported values, not by the signature.
4. J.4, J.5: objects are numbered by scope, one scope per element of `parts`, and every reference from one part to another, or from a part
   to the rest of the message, is taken off the papers. The way not taken: to leave a shared object and two copies alike, as in v3, and to
   list that as an acceptable equivalence, because a serialised request does not show the difference. It was not taken because v3 already
   compares a structure that serialisation does not show either — the target of a cycle (I.4).
5. J.5: an object reached from two messages is not supported. The way not taken: an acceptable equivalence, since every message is signed
   as its own root. Not taken for the reason of point 4.
6. J.4: a setter is recorded by its presence only; which setter it is stays an equivalence (row 5 of the list). The way not taken: a
   property with a setter is not a supported value, as a function is not. Not taken because v3 admits such accessors without a word, and
   the secretariat does not take a kind of accessor off the papers on its own.
7. J.4: at a position expected `trim`, a slot of a retained part that a plugin turns into a stable getter with the same result PASSES. It
   follows from what `splice` does; it is row 7 of the list so that round 6 can object to it.
8. J.4: "index" is defined — a canonical numeric string for an integer from `0` to `2^32 - 2` — where H.3 says "the indices" and no more.
   An implementation that took every string of digits for an index would lose the key `"01"`.
9. J.5: an accessor property with neither a getter nor a setter is not a supported value. v3 says nothing about it; its `kind` has one word
   for every accessor.
10. J.5: rows 3 and 4 of the list of equivalences — the prototype of an object and frozen-ness — are carried over from C7 and H.3 as they
    stand. From v4 on they stand in a closed list, so that it is known that a plugin which makes a property of a retained message
    non-writable, or switches an object's prototype between `Object.prototype` and `null`, PASSES.
11. J.5: the Limit of H.3 stays a limit that nothing checks. A validator that reads every accessor twice and compares the two reads could
    be written; it would prove nothing, because an accessor may change after any number of reads. None was added.
12. J.3: the list of 99 pairs is the secretariat's. It is offered as complete; it is not proved complete. F18 keeps it with the facility so
    that a pair found later is checked with the rest.
13. F19 is a self-check the secretariat added for the rules of J.4 and J.5, besides the F18 that covers the list.
14. J.2: the secretariat records that neither member who replied filed an objection against I.1, I.2 or I.3, and does not say whether
    section I is adopted while one member is silent. That is for the meeting.
    The secretariat proposes that round 6 votes on sections I and J together: an approve of J is an approve of I as amended by J, and I.6 item 4 is disposed of by J.1 and J.5. It is for round 6 to accept or reject this procedure.
15. J.7 is written to match what the facility does since commit `9f622f1` — a commit this window did not make; the secretariat read the
    facility and changed nothing in it. The secretariat had drafted a more general proposal first, with modules and an entry module named
    by the member, and dropped it for the one that matches the facility. What round 6 is asked to confirm is the rule as the facility
    carries it out; that a module imports nothing from outside the submission is proposed as a rule and is not checked by the facility.

### J.7 C1 — a reference implementation of several modules [for vote in round 6]

Source: the secretariat's observation on the reference implementations handed in for round 5 (J.2). No member filed an objection.

*What happened.* ✅ Kimi and DeepSeek each wrote their reference implementation as three modules — `classify.mjs`, `rewrite.mjs` and an entry
module that imports from the other two — and handed them in as three fragments. ✅ Concatenated into one file, fragment after fragment, each
declares `classifyMessage` twice and does not parse: `node --check exam\facility\rounds\round5\kimi.concat-broken.mjs` stops at line 120 and
`node --check exam\facility\rounds\round5\deepseek.concat-broken.mjs` at line 93, with `SyntaxError: Identifier 'classifyMessage' has already
been declared` (exit code 1). The submissions are not at fault. The rule they fall under, C1 (v2) — "exactly one per run, the module given
by `--oracle <module>`" — says nothing about an implementation that is more than one module.

*What the facility does.* ✅ Since commit `9f622f1` of 2026-12-23 (15:08:02; made while this window was open, not by it),
`exam\facility\meeting.py` keeps the three fragments as three modules of fixed names and roles and writes an entry module for them
(`oracle_index_source`, `validate_oracle_modules`, `assemble_oracle`, lines 616-695; the instructions given to the members,
`MODULE_ASSEMBLY`, lines 342-346). ✅ Read and run by the secretariat, who changed nothing there: `exam\oracles\kimi\index.mjs` and
`exam\oracles\deepseek\index.mjs` each hold two lines, `export { default } from './sanitize.mjs';` and
`export { nonAtomicFailures } from './rewrite.mjs';`; importing either gives a function as the default export and an array as
`nonAtomicFailures`; both assemblies are recorded as usable (`rounds\round5\kimi.assemble.json`, `deepseek.assemble.json`).

*Proposal.* **C1 (v4) — several modules.** [added to C1 (v2)] A reference implementation consists of three modules, each handed in as one
fragment with its file name: `classify.mjs`, `rewrite.mjs` and `sanitize.mjs`. `sanitize.mjs` holds the default export `sanitize(messages)`;
`rewrite.mjs` exports `nonAtomicFailures` — an array — and `sanitizeApplyDecision` by name; `classify.mjs` exports `classifyMessage` by
name. A module imports another only by a relative path inside the submission (`./classify.mjs`, `./rewrite.mjs`, `./sanitize.mjs`) and
nothing from outside the submission but the built-in modules of Node. The facility writes the entry module, `index.mjs`: it re-exports the
default export of `sanitize.mjs` as its default export, and it re-exports `nonAtomicFailures` — from `sanitize.mjs` when that module
re-exports it, otherwise from `rewrite.mjs`. The module the grader is given by `--oracle` (C1 (v2)) is that entry module. Before an
assembly is used, the facility runs `node --check` on the three modules and imports the entry module once, and requires a function as the
default export and an array as `nonAtomicFailures`. A fragment whose file name is not the one its place calls for, or a failing check,
makes the submission unusable: it is recorded as such, with the check that failed, and nothing of it is used. The fragments are never
concatenated.

## K. Amendments after round 6 (v5)

Compiled by the secretariat after round 6. Sections A to J stay as they are; this section amends them and rewrites none of their text.
Each item says how it stands:

- **[reproduced in round 6]** the counterexample was run against the text of v4 by a one-off script and gives the wrong verdict
  (`rounds/round6/<member>.repro.md`);
- **[for vote in round 7]** proposed by the secretariat, to be confirmed or objected to in round 7.

The secretariat reproduces, audits and drafts. It does not vote and does not speak for a member.

### K.1 C7, J.5 — an identity check that does not read the prototype [reproduced in round 6] [for vote in round 7]

Source: Kimi, round 6, objection `J.5` (`rounds/round6/kimi.split-a.txt`, lines 33-36), filed text:

```text
OBJECTION J.5
reason: Prototype inspection does not establish plainness. A Map keeps its mutable internal slots after its prototype becomes Object.prototype; the enumerated C7 checks therefore admit it, and S records no entry mutation. The validator and comparison can accept a paper and result that C7 expressly meant to exclude.
counterexample: In an otherwise admissible module paper, d=new Map([["x",1]]); Object.setPrototypeOf(d,Object.prototype); messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",state:d}]}]; expected=[{id:"a",action:"keep",sent_parts:["p"]}]. Every listed check accepts d. A stand-in calls Map.prototype.set.call(messages[0].parts[0].state,"x",2). Map.prototype.get.call(d,"x") now returns 2, but own keys and S are unchanged and the result remains supported by the check, so the case PASSes instead of the paper being rejected or the change detected.
required_change: Make support checks prototype-independent on papers and results. At minimum, add a primordial Map brand test, such as Map.prototype.has.call succeeding only for Map-slotted objects, and analogous brand checks for other excluded built-ins; getPrototypeOf alone must not establish plainness. Add this disguised-Map fixture to F16 and its before/after mutation pair to F18.
END
```

Reproduced (`rounds/round6/kimi-probe-j5.mjs`; `kimi.repro.md`). ✅ `d` is a `Map` with the entry `x → 1` whose prototype was changed to
`Object.prototype`. The checks that C7 (v3) and J.5 name — `typeof`, `Array.isArray`, `Object.getPrototypeOf`, `Reflect.ownKeys`, the descriptor of each
own key, `types.isProxy` — admit `d`: its prototype is `Object.prototype`, it has no own key and it is not a `Proxy`. ✅ `Map.prototype.has.call(d, "x")`
is `true`, which no check of v4 asks. ✅ After a stand-in calls `Map.prototype.set.call(messages[0].parts[0].state, "x", 2)` the entry reads `2`, `S` of
the message is what it was — the value is signed `["object", []]` before and after — and the result is still supported; the case PASSES for a plugin that
changed a kept part. The objection holds.

Amends: C7 (v3), C7 (v4) and J.5 — what a supported value is and how the validator checks it. J.3 — one pair is added to the list. F — F16 and F18 are
extended.

**C7 (v5) — a supported value passes the prototype rule and is named by no identity check.** [added to C7 (v4) and J.5] For an object or an array the
prototype rule of J.5 — `Array.prototype` for an array, `Object.prototype` or `null` for an object — is necessary and is no longer enough. Such a value is
supported only when, in addition, *no identity check of the table below names it*. An identity check reads what a value is — the internal slots that make
it a `Map`, a `Date` or a `Promise` — and does not read its prototype; a built-in keeps its internal slots when its prototype is changed. A value that
one of them names is not supported, whatever its prototype is and wherever it is in the paper. In a paper it makes the paper INVALID (C6: exit code 3,
cause *invalid*), whatever the case's `expected` says, and the plugin under test is not run on that paper. In a result it FAILS the case. The primitives
and the arrays and objects of C7 (v4) are supported as before; the rest of C7 (v3) and of J.5 — own keys, sharing, a check that throws — stands.

*The identity checks.* They are the predicates of `node:util` `types` named in a row; a value is named by a row when one of them returns `true` for it.

| # | A value that is | Checks |
|---|---|---|
| 1 | a `Proxy`, in any position | `isProxy` — in C7 (v3) already |
| 2 | a `Map`, a `Set`, a `WeakMap`, a `WeakSet` | `isMap`, `isSet`, `isWeakMap`, `isWeakSet` |
| 3 | an iterator of a `Map` or of a `Set` | `isMapIterator`, `isSetIterator` |
| 4 | a `Date` | `isDate` |
| 5 | a `RegExp` | `isRegExp` |
| 6 | a `Promise` | `isPromise` |
| 7 | a typed array | `isTypedArray`, and each of `isInt8Array`, `isUint8Array`, `isUint8ClampedArray`, `isInt16Array`, `isUint16Array`, `isInt32Array`, `isUint32Array`, `isFloat16Array`, `isFloat32Array`, `isFloat64Array`, `isBigInt64Array`, `isBigUint64Array` |
| 8 | an `ArrayBuffer`, a `SharedArrayBuffer` | `isAnyArrayBuffer`, `isArrayBuffer`, `isSharedArrayBuffer` |
| 9 | a view of an array buffer — a typed array or a `DataView` | `isArrayBufferView`, `isDataView` |
| 10 | a boxed primitive — a `Number`, `String`, `Boolean`, `Symbol` or `BigInt` object | `isBoxedPrimitive`, and `isNumberObject`, `isStringObject`, `isBooleanObject`, `isSymbolObject`, `isBigIntObject` |
| 11 | an `Error` | `isNativeError` |
| 12 | a module namespace object | `isModuleNamespaceObject` |
| 13 | a generator object | `isGeneratorObject` |
| 14 | an arguments object | `isArgumentsObject` |
| 15 | a `KeyObject`, a `CryptoKey` of `node:crypto` | `isKeyObject`, `isCryptoKey` |
| 16 | a `WeakRef` | no predicate of `types` names it: `WeakRef.prototype.deref.call(v)` does not throw |
| 17 | a `FinalizationRegistry` | no predicate of `types` names it: `FinalizationRegistry.prototype.unregister.call(v, token)` does not throw, `token` being an object made for that one call |

Rows 1, 2 and 4 to 8 and 11 are the built-ins that C7 (v3) lists as not supported and that Kimi's `required_change` asks a brand check for.
Rows 3, 9, 10 and 12 to 17 — an iterator, a `DataView`, a boxed primitive, a module namespace object, a generator object, an arguments object, a
`KeyObject`, a `CryptoKey`, a `WeakRef` and a `FinalizationRegistry` — are other kinds of the same class: they keep state in internal slots, they pass
the prototype rule once their prototype is `Object.prototype` (or is `null`, as a module namespace object's is), and no signature can read that state.
The secretariat added them; K.6 names that as its own decision. The call of row 16 keeps the
target of the `WeakRef` alive until the end of the job in which it is made and changes no value of the paper; the call of row 17 removes no cell, since
no cell can have that `token`. ✅ Every predicate of the table exists in Node v24.18.0 (`rounds/round6/k1-identity-probe.out.txt`, header line).

*Why `Object.prototype.toString` is not a check.* ✅ It gives `[object Object]` for a `Map`, `Set`, `WeakMap`, `WeakSet`, `Promise`, typed array,
`ArrayBuffer`, `SharedArrayBuffer`, `DataView`, boxed `Symbol`, boxed `BigInt`, `WeakRef`, `FinalizationRegistry`, iterator, generator object, `KeyObject`
and `CryptoKey` whose prototype is `Object.prototype` (`k1-identity-probe.out.txt`, field `toStringTag`).

*What the probe shows.* ✅ `rounds/round6/k1-identity-probe.mjs`, run as `node exam\facility\rounds\round6\k1-identity-probe.mjs` on Node v24.18.0; raw
output `rounds/round6/k1-identity-probe.out.txt`; command and output are in `W4f-v5\REPORT.md`. The probe builds a value — more than one where a
row names several kinds — for every row of the table but row 1, a `Proxy` being named by C7 (v3) already, and changes its prototype to
`Object.prototype` — for a module namespace object that throws a `TypeError`, and it passes the prototype rule as it is. For each
of them it finds: the value passes the prototype rule of J.5; the check of its row says what it is; and a one-case module paper whose kept part holds it
is `valid` under the rule of v4 — except for two, which are INVALID there for another reason: the arguments object, because reading `callee` throws,
and the module namespace object, because it has the symbol key `Symbol.toStringTag` (J.1) — and `INVALID` under the rule of this item. The same paper
is `valid` under both rules for an ordinary object, for an object whose prototype is `null` and for an array.

*How the validator checks it.* As J.5 says, and in addition: for every object and array reached from `messages` — through data properties, array elements
and accessors that return — every check of the table is made, before the prototype is read, so that the reason names what the value is. A value that is
named makes the paper INVALID as the first paragraph says; a check that throws counts as one that names. The same check is run on the result.

*Binding at load.* Every built-in function that the validator and the grader call is taken into a variable of its own when the one of them that calls
it is loaded, and is called only through that variable from then on. This happens before any module paper is evaluated. At the least:
`Object.getPrototypeOf`, `Object.getOwnPropertyDescriptor`, `Reflect.ownKeys`, `Array.isArray` and `JSON.parse`; every other function that the value
signature (J.4) and the identity checks call; and the predicates of `types` and the two methods of rows 16 and 17, which the validator takes into
variables of its own once, when it is loaded. ✅ `types` is an ordinary object that a module can write to (`Object.isFrozen(types)` is `false`; `isMap`
is writable). ✅ `rounds/round6/k1-binding-probe.mjs`, run as `node exam\facility\rounds\round6\k1-binding-probe.mjs` on Node v24.18.0; raw output
`rounds/round6/k1-binding-probe.out.txt`: the five named above, `isMap`, `isProxy` and the two methods of rows 16 and 17 are writable, and a module
paper, while it is evaluated, replaced all nine. Called by name afterwards, each gives what the paper wrote — `isMap` answers `false` for the
disguised `Map` of the counterexample, so that the value is not named; `parts` is not an array and its prototype is `Object.prototype`; the kept
part has no own key and no descriptor of `id`, so that a signature computed with them reads no entry of it — and called through a variable taken
before the evaluation, each gives what the built-in gives.

**Examples (as required results).** (1) *Kimi's counterexample.* Module paper: `d = new Map([["x", 1]])`, `Object.setPrototypeOf(d, Object.prototype)`,
`messages = [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", state: d }] }]`,
`expected = [{ id: "a", action: "keep", sent_parts: ["p"] }]`. The paper is INVALID by C7 (v5): exit code 3, cause *invalid*, the case and the position
`messages[0].parts[0].state` named with a `Map`; the stand-in that calls `Map.prototype.set.call(messages[0].parts[0].state, "x", 2)` is not run. ✅
Under v4 the paper is valid and that stand-in PASSES the case (`kimi.repro.md`). (2) The same paper with a `Set`, a `Date` or a `Uint8Array` in place of
`d`, its prototype changed in the same way, is INVALID alike: exit code 3, the case and the kind named. ✅ `k1-identity-probe.out.txt`: for each of them
`ruleOfV4` is `valid` and `ruleOfK1` is `INVALID`. (3) The paper with an ordinary object in place of `d` — `{ x: 1 }`, or the same object frozen, or
one whose prototype is `null` — is valid as before, and a stand-in that assigns `2` to its `x` FAILS the case, because the value under `x` is compared.

**J.3 — a pair added to the list.** *U11 (added in v5)* a `Map` whose prototype was `Object.prototype`, holding `x → 1`, and the same value after
`Map.prototype.set.call(d, "x", 2)`. The two values have the same signature — own keys are `[]` before and after (`k1-identity-probe.out.txt`, last line:
`sameOwnKeys` is `true` and `entryChanged` is `true`; `kimi.repro.md`: `signaturesEqual` is `true`) — and from v5 on the value is not supported (row 2).
U11 belongs to the group *Not supported* of J.3, which has 18 pairs from v5 on; the list has 100 pairs.

**Self-checks.** **F16 (v5)** [extends F16 of I.4] Module fixtures are INVALID, each with exit code 3, cause *invalid*, the case and the kind named, and
the plugin under test is not run on them: Kimi's counterexample (1); and, for every other row of the table, a fixture whose kept part holds a value of
that row with its prototype changed to `Object.prototype` where that can be done — a `Set`, a `WeakMap`, a `WeakSet`, an iterator of a `Map`, a `Date`, a
`RegExp`, a `Promise`, a `Uint8Array`, an `ArrayBuffer`, a `SharedArrayBuffer`, a `DataView`, a boxed `Number`, a `TypeError`, a module namespace object, a
generator object, an arguments object, a `KeyObject`, a `CryptoKey`, a `WeakRef` and a `FinalizationRegistry`. The fixtures of F16 of I.4 stay INVALID,
and the fixtures of F7 (a throwing accessor), of F9 (a frozen array) and of F19 stay valid. **F18 (v5)** [extends F18 of J.5] The pair U11 is in the
table of fixtures and is checked with the rest; it passes because its value is not supported.

*What this item does not close.* ✅ Line 31 of the probe output: an instance of a class with a private field, its prototype changed to
`Object.prototype`, passes the prototype rule, is named by no check of the table and is still a supported value under this item, although the field is
state that no signature can read (I.4). No check is proposed for it; K.6 says so.

### K.2 H.3, J.5 — every accessor of a paper is read twice; the Limit after that [reproduced in round 6] [for vote in round 7]

Source: DeepSeek, round 6, objection `J.6.11` (`rounds/round6/deepseek.split-a.txt`, lines 33-36), filed text:

```text
OBJECTION J.6.11
reason: An unstable accessor passes validation and can fail a correct plugin; the Limit is a rule with no enforcement.
counterexample: Module case with a kept part p={id:"p",type:"custom",n:1,get x(){return this.n++}} and expected keep with sent_parts:["p"]. Before the hook the signature records x=1; a correct no-op plugin leaves the part unchanged; after the hook the signature reads x=2, so the correct plugin FAILS.
required_change: Before grading, read every accessor twice and compare the value signature or thrown name/message; if the two reads differ, make the paper INVALID. Keep the residual Limit only after that check.
END
```

Reproduced (`rounds/round6/deepseek-probe-j6-11.mjs`; `deepseek.repro.md`). ✅ The paper is admitted by C7 (v4) and J.5: the validator reads `x` once
and what it returns is a number. ✅ A stand-in that changes nothing runs; the part is the same object and is unchanged. ✅ The two signatures of the
message differ — the read of `x` is `["number", "2"]` before the hook and `["number", "4"]` after it, because every read counts one more (`n` reads `2`
and `4`; the objection writes `1` and `2`, counting the validator's read alone) — and the correct plugin FAILS the case. The objection holds.

Amends: C7 (v3) and J.5 — the validator's check. H.3 — the *Limit*; J.5 — its sentence on the Limit. F — F20 is added.

**C7 (v5) — every accessor is read twice.** [added to the validator's check of C7 (v3) and J.5] When the validator reaches an accessor property of the
instance of the paper that it checks, and the property has a getter, the validator reads it twice, one read right after the other. A read gives an
*outcome*: the value signature (J.4) of what the getter returned, the returned value being signed as its own root; or, when the read threw, the name and
the message of what it threw, taken as rule 6 takes them. The paper is INVALID when the two outcomes are not the same — one read returns and the other
throws; both throw and the name or the message differs; both return and the signatures differ — (C6: exit code 3, cause *invalid*), whatever the case's
`expected` says. The case, the position of the accessor and the two outcomes are reported, and the plugin under test is not run on the paper. An accessor
property that has a setter and no getter is not read by this rule, since there is nothing to read twice; it stays supported as in v4. Both reads are
reads through an accessor that returns, so the supported-value check of C7 (v5) — the prototype rule, the identity checks of K.1 and the rest — is made
on the value of each. The rule is made on the paper only: on the result nothing is read twice, and an accessor there is read once by the
supported-value check and once by the signature after the run, as before.

**H.3 — the Limit after this check.** *Limit (v5)* replaces the paragraph *Limit* of H.3 and the sentence on the Limit of J.5:

*Limit (v5).* The comparison is exact for an accessor that gives the same result, or throws the same way, on every read. From v5 on the validator
establishes one part of that for every accessor of a paper: its two consecutive reads gave the same outcome. What is not established: (1) an accessor may
give the same outcome on any number of reads and another one on a read that comes later — after the two of the validation, at the read of the signature
recorded before the run, during the run of the plugin, or at the read after the run; a paper with such an accessor is valid, and its case is decided by
a comparison that the accessor can turn either way. (2) An accessor may return the same value on every read and change another value of the paper when
it is read; when it changes a value of the paper while the paper is validated, the paper is INVALID by C7 (v5) — the paper does not change while
it is validated; what is not established is only that it changes a value at a read that comes later — ✅ `k2-double-read-probe.out.txt`, the
`residual` line and the `widerRule` line: on a kept part with `z: 0` and `get a() { this.z++; return 1; }` the rule of the two reads alone says
`valid`, the signature recorded before a run and the signature after it differ for a plugin that changed nothing, and that plugin FAILS; with the two
recordings the paper is INVALID. (3) A setter is never called, as before. A paper must not contain an accessor of the kind of (1) or (2); the grader
cannot tell one. K.6 item 8 records that the rule was adopted.

*What the probe shows.* ✅ `rounds/round6/k2-double-read-probe.mjs`, run as `node exam\facility\rounds\round6\k2-double-read-probe.mjs` on Node
v24.18.0; raw output `rounds/round6/k2-double-read-probe.out.txt`; command and output are in `W4f-v5\REPORT.md`. Thirteen fixtures, each checked with one
read per accessor — the rule of v4 — and with two: with one read all thirteen are valid; with two, six are valid and seven are INVALID, each naming the
position of the accessor and its two outcomes. The signature by which the probe compares two reads is the one of H.3 and I.4 as far as the fixtures
need it, without the scope numbers of J.4.

**Examples (as required results).** (1) *DeepSeek's counterexample.* Module paper: one assistant message `a` whose kept part is
`p = { id: "p", type: "custom", n: 1, get x() { return this.n++; } }`, `expected = [{ id: "a", action: "keep", sent_parts: ["p"] }]`. The paper is
INVALID by C7 (v5): exit code 3, cause *invalid*; the two reads of `x` give `["number", "1"]` and `["number", "2"]`; the plugin under test is not run.
✅ Under v4 the paper is valid and the plugin that changed nothing FAILS (`deepseek.repro.md`). (2) Valid as before: a kept part with
`get x() { return 1; }`; one with a getter that returns another, equal object on every read, `get x() { return [1]; }`; one with a getter that throws a
new `TypeError("boom")` on every read; the case of H.1, whose non-enumerable accessor `type` throws (F7); and a kept part with a setter and no getter on
`x`, which is not read at all. (3) INVALID alike, exit code 3: a getter that returns on the first read and throws on the second; one that throws on the
first read and returns on the second; one that throws with another message on the second read; and an accessor whose value changes from one read to the
next below the part (`state: { get x() { ... } }`), on the message itself, and on a slot of the `parts` array. ✅ `k2-double-read-probe.out.txt`, the
thirteen fixture lines.

**C7 (v5) — the paper does not change while it is validated.** [added to the validator's check of C7 (v3) and J.5] Before the validation of a
paper begins, the validator records the value signature (J.4) of every message of the instance of the paper; when the validation has ended,
it records it again. The paper is INVALID when the two recordings are not the same, or when the second recording throws (C6: exit code 3,
cause *invalid*). The case, the position of the first difference and what each recording has there are reported — when the second recording
throws, the position of the read that threw, with the name and the message of what it threw — and the plugin under test is not run on the
paper. ✅ `k2-double-read-probe.out.txt`, the `widerRule` line: on the fixture of the second residual of the Limit — a kept part with `z: 0`
and `get a() { this.z++; return 1; }` — the rule of the two reads alone says `valid` and the rule with the two recordings says INVALID. The
getter returns the same value on every read, so the rule of the two reads does not find it; the change it makes is found by the two recordings.
The value signature itself does not throw (rule 7 of H.3); should a step that the validator records first still throw, the paper is INVALID
alike, as by any check that throws. The two recordings are compared with each other alone; the signature recorded before the run, of which H.3
speaks, is still taken once more before the hook of each question is called, and is neither of the two.

**Self-checks.** **F20** (new) (R6-DS-J.6.11) Module fixtures are INVALID, each with exit code 3, cause *invalid*, the case and the position of the
accessor named, and the plugin under test is not run on them: DeepSeek's counterexample (1) and the six fixtures of (3); and, by C7 (v5) — the paper
does not change while it is validated — the fixture of the second residual of the Limit, a kept part with `z: 0` and `get a() { this.z++; return 1; }`
(✅ `k2-double-read-probe.out.txt`, the `residual` line and the `widerRule` line): exit code 3, cause *invalid*, the case and the position of the first
difference named. The five fixtures of (2) are
valid, and a stand-in that changes nothing PASSES each; the fourth of them is the case of F7.

### K.3 Record of round 6

**Signoff and votes on J.6.** ✅ Read from `rounds/round6/kimi.split-a.txt` and `deepseek.split-a.txt` (lines 1-32 of each):

| Member | SIGNOFF | J6.1 | J6.2 | J6.3 | J6.4 | J6.5 | J6.6 | J6.7 | J6.8 | J6.9 | J6.10 | J6.11 | J6.12 | J6.13 | J6.14 | J6.15 | Objections filed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Kimi | `object` | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | object | confirm | confirm | confirm | 1 (`J.5`) |
| DeepSeek | `object` | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | object | confirm | confirm | confirm | confirm | 1 (`J.6.11`) |
| MiniMax | no reply | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

MiniMax did not answer in round 6: ✅ `rounds/round6/minimax.txt` is 0 bytes, and `rounds/round6/minimax.parse.json` records `usable: false`, with
three errors — no `SIGNOFF`, no `J6` list with items 1 through 15, and no reference implementation. The secretariat does not infer its stand.

**Objections.** Two: Kimi's against `J.5`, DeepSeek's against `J.6.11`. Both were upheld by reproduction (K.1, K.2). Each member cast its `object` on a
J.6 item as well — Kimi on item 12, with "See the J.5 objection", DeepSeek on item 11 — and on no other item. ✅ The other 14 items of J.6 were
confirmed by both members.

**What follows for J.6.** Item 11 said that the Limit of H.3 stays a limit that nothing checks; from v5 on K.2 adds the check it said was not written.
Item 12 said that the list of 99 pairs is offered as complete; from v5 on the list has 100 pairs (K.1, U11), and it is still not proved complete.

**Round 6 did not pass; the procedure is put to round 7 [for vote in round 7].** ✅ Both members who answered signed off `object`. ✅ Item 14 of J.6
proposed that round 6 vote on sections I and J together, an approve of J being an approve of I as amended by J; both members confirmed item 14, and
the vote did not take place, because round 6 did not pass. The secretariat moves the proposal: *round 7 votes on sections I, J and K together. An
approve of J is an approve of I as amended by J; an approve of K is an approve of I and J as amended by K.* I.6 item 4 is disposed of by J.1 and J.5,
as item 14 says; J.6 items 11 and 12 by K.2 and K.1. It is for round 7 to accept or reject this procedure.

### K.4 Objection → source → amendment

| Record | Member, round | Clause (`header`) | What was wrong | Disposed of in |
|---|---|---|---|---|
| R6-K-J.5 | Kimi, 6 | `J.5` | the prototype rule of C7 (v3) and J.5 admitted a built-in whose prototype had been changed to `Object.prototype`; its internal state could change while `S` stayed the same | K.1 (C7, J.5, J.3); F16 (v5), F18 (v5) |
| R6-DS-J.6.11 | DeepSeek, 6 | `J.6.11` | an accessor whose value changed from one read to the next passed the validation and failed a correct plugin; the Limit was checked by nothing | K.2 (H.3, J.5); F20 |

### K.5 Record of the reproduction

- Scripts, in `exam/facility/rounds/round6/`: `kimi-probe-j5.mjs` and `deepseek-probe-j6-11.mjs` (the two counterexamples, written from the text of v4;
  records `kimi.repro.md`, `deepseek.repro.md`); `k1-identity-probe.mjs` (the identity checks of K.1 on a value for every row of its table but row 1;
  raw output `k1-identity-probe.out.txt`); `k2-double-read-probe.mjs` (the rule of K.2 on thirteen fixtures, the second residual of the Limit, and the
  wider rule that item 8 of K.6 adopts, C7 (v5) — the paper does not change while it is validated; raw output
  `k2-double-read-probe.out.txt`); `k1-binding-probe.mjs` (Binding at load of K.1, item 6 of K.6: nine functions that a module paper replaced
  while it was evaluated; raw output `k1-binding-probe.out.txt`). The last three were written for this amendment. None of them
  reads `exam/validate.mjs` or `exam/grade.mjs`, so this section does not say which of C7 (v3) to C7 (v5), J.4, J.5, K.1 and K.2 the facility already
  carries.
- ✅ SHA-256 of the first 165 lines of this file, taken before section K was appended and again after K.2 was appended:
  `41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f` — unchanged. The file had 1328 lines before section K; the SHA-256 of them, which
  is the file as it was before section K, is `c49911daf703ed2bf0bc7e5b859f32ef72eadc8d9e639005022a37ac6788ac00`.

### K.6 Points the secretariat decided where the filed text left room

Listed so that round 7 can confirm or object to each one by itself. In each, the way not taken is named.

1. K.1: the table has 17 rows. Eight of them — rows 1, 2 and 4 to 8 and 11 — name the built-ins that C7 (v3) lists; `SharedArrayBuffer` is put beside
   `ArrayBuffer` in row 8. The other nine — an iterator (3), a `DataView` (9), a boxed primitive (10), a module namespace object (12), a generator object
   (13), an arguments object (14), a `KeyObject` and a `CryptoKey` (15), a `WeakRef` (16) and a `FinalizationRegistry` (17) — were named by neither
   member. ✅ For each of them the probe shows what it shows for a disguised `Map`: the value passes the prototype rule, and its check says what it is.
   The way not taken: rows for the built-ins of C7 (v3) alone, which would have left the same disguise open for the other nine.
2. K.1: the identity checks are a closed table, not "whatever predicate of `types` returns `true`". The way not taken: that catch-all, which needs no
   table, but applies every predicate that a later version of Node adds before the meeting has seen it, and would make every paper invalid if one of
   them answered `true` for an ordinary object.
3. K.1: a value that the table names is treated as a symbol is in J.1 — INVALID on a paper, FAIL on a result. The way not taken: to extend `S` to
   encode internal slots, which I.4 rejects.
4. K.1: `serialize` of `node:v8` is not used as a check. ✅ In the probe it throws for some values of the table and returns for others — it returns for a
   disguised `Map`, `Set`, `Date`, `RegExp`, `ArrayBuffer`, boxed `Number`, `String`, `Boolean` and `BigInt`, and for an `Error` — so it would find
   neither all of them nor only them. The way not taken: "a value that `serialize` cannot clone is not supported".
5. K.1: an instance of a class with a private field, its prototype changed to `Object.prototype`, is still a supported value (last paragraph of K.1).
   ✅ In the probe it passes the prototype rule, no predicate names it and `serialize` does not throw. No rule is proposed for it. The way not taken: a
   rule on the source of a module paper — that it defines no class with a private field — which the validator could check only by reading the module's
   text, and for which the secretariat has written no check. Round 7 is asked to accept the limit, or to ask for such a rule.
6. K.1: adopted — every built-in function that the validator and the grader call is bound at load: the predicates of `types` and the two methods of
   rows 16 and 17; `Object.getPrototypeOf`, `Object.getOwnPropertyDescriptor`, `Reflect.ownKeys`, `Array.isArray` and `JSON.parse`; and the rest
   that the value signature and the identity checks call (*Binding at load*, K.1) [for vote in round 7]. ✅ `types` is not frozen and `isMap` is
   writable. ✅ A module paper, while it is evaluated, replaced the nine functions of the probe; called by name, each gave what the paper
   wrote — `isMap` said `false` for a disguised `Map`, and the kept part had no own key — and called through a variable taken before the
   evaluation, each gave what the built-in gives (`k1-binding-probe.out.txt`, the `summary` line). The way not taken: to look them up on `types`,
   on `Object`, on `Reflect`, on `Array`, on `JSON` and on the prototypes while a paper is checked, which a module paper could have written to
   while it was evaluated; and to bind the predicates and the two methods of rows 16 and 17 alone, which is what this item said as the text was
   first compiled. The secretariat has not read `exam/validate.mjs` or `exam/grade.mjs` in this window and does not say what they bind today.
7. K.1: U11 is the only pair added to the list of J.3. The way not taken: a pair per row of the table — a value before and after a change of its
   internal state — each of which would end as U11 does: the same signature, and a value that is not supported. They are fixtures of F16 instead.
8. K.2: adopted — the rule compares the two reads of one accessor, and besides, `S` of every message of the case is recorded before the validation
   and again after it; the paper is INVALID when the two recordings differ or the second one throws (C7 (v5) — the paper does not change while it
   is validated, K.2; the fixture is added to F20) [for vote in round 7]. ✅ On the fixture of the second residual of the Limit the rule of the
   two reads alone says `valid` and the rule with the two recordings says INVALID (`k2-double-read-probe.out.txt`, the `residual` line and the
   `widerRule` line). It was not adopted as the text was first compiled, because the `required_change` of DeepSeek asks for the two reads only and
   because the recordings read every accessor twice more. It is adopted because on that fixture a correct plugin that changed nothing FAILS
   (`residual` line: `noOpPlugin` is `FAILS`), which is what the objection is about. The way not taken: the rule of the two reads alone, which
   leaves that paper valid and that plugin failing. *Limit (v5)* and the list of scripts of K.5 were rewritten with this item for round 7: both
   name the rule as adopted, C7 (v5) — the paper does not change while it is validated (K.2, the last sentence of *Limit (v5)*; K.5, second bullet).
9. K.2: two reads are compared by value signature, or by thrown name and message, never by identity; a getter that returns another, equal object on
   every read is valid. The way not taken: identity, which C4 does without (acceptable equivalence 1 of J.5).
10. K.2: the signature of a read is computed with the returned value as its own root, not where J.4 computes the `read` of an entry. The way not taken:
    the scope of the holder; not taken because the two reads are compared with each other alone, and a root of their own makes that comparison
    independent of where in the message the accessor is.
11. K.2: the supported-value check is made on the value of each of the two reads. The way not taken: on the value of the second read only, which would
    let a getter return on its first read a value that the table of K.1 names and that signs like the value of its second read.
12. K.2: an accessor that has a setter and no getter is not read twice. The way not taken: to count reading it as two reads alike, which gives the same
    verdict, `valid`, and changes nothing.
13. K.2: the rule is made on the paper only; nothing on the result is read twice. The way not taken: to read the accessors of the result twice as well.
    Not taken because the objection is about a paper that fails a correct plugin; on the result an accessor is read by the signature after the run, and
    an accessor whose value changes from read to read can there only differ from the signature recorded before the run.
14. K.2, F7: the accessor of F7's fixture is required to throw with the same name and the same message on every read; one that threw another message on
    every read would be INVALID from v5 on (✅ `k2-double-read-probe.out.txt`, the fixture that throws with another message). The fixtures of the facility
    were not read in this window; whether the one of F7 is written so is not said here. The way not taken: to exempt an accessor that throws from the
    rule of K.2, which would leave open the case of a getter that throws on one read and returns on another.
15. K.2: a paper that is INVALID by this rule has the case, the position of the accessor and the two outcomes reported. The way not taken: the exit
    code and the cause alone.
16. K.3: the procedure of J.6 item 14 is carried over to round 7 with section K added, and with a sentence the secretariat added — an approve of K is
    an approve of I and J as amended by K. The way not taken: three votes in a fixed order — I, then J, then K — each on the text as it stood when it
    was first put.
17. K.3: J.6 items 11 and 12 are recorded as disposed of by K.2 and K.1, although each was objected to by one member and confirmed by the other. The
    way not taken: to carry both into this list as items of their own, for a vote of their own.
18. K.4: the two objections are recorded as `R6-K-J.5` and `R6-DS-J.6.11`, after the pattern of section I. The way not taken: a record for each J.6
    item that was objected to — 12 and 11 — which would have made two records for each objection.

## L. Amendments after round 7 (v6)

Compiled by the secretariat after round 7 did not pass. Sections A to K are not rewritten by this section; where an item of this section
replaces a text of an earlier section, the item names the text. The one text of sections A to K that was changed for this section is the last
sentence of item 8 of K.6, which had become untrue.

Markers. [reproduced in round 7]: the objection was reproduced by a probe in round 7; the record and the raw output are in `rounds/round7/`
(`kimi.repro.md`, `deepseek.repro.md`, `minimax.repro.md`). [for vote in round 8]: round 8 is asked to confirm the item or to object to it.

Seven objections were reproduced in round 7 and all seven hold: two filed as OBJECTION blocks — Kimi's against `K.1` and DeepSeek's against
`K.6.5` — and five cast as `object` on a point by MiniMax: I.6 items 2 and 4, J.6 item 9, K.6 items 1 and 5. L.1 answers four of them (Kimi
`K.1`; DeepSeek `K.6.5`; MiniMax K.6 items 1 and 5), L.2 one (MiniMax I.6 item 2), L.3 one (MiniMax I.6 item 4) and L.4 one (MiniMax J.6
item 9). The probes of this section are in `rounds/round7/`, each file name beginning with `v6-`; each was run on Node v24.18.0, and none of
them reads `exam/validate.mjs` or `exam/grade.mjs`. The commands and the raw output are in `W4h-v6\REPORT.md`.

### L.1 C7 — a JavaScript paper is evaluated in a realm of its own [reproduced in round 7] [for vote in round 8]

Sources: three objections of round 7, on one opening. Kimi, `K.1` (`rounds/round7/kimi.objections.json`), filed text:

```text
OBJECTION K.1
reason: K.1 leaves the mutable-internal-slot disguise open for WebAssembly values. Changing the prototype defeats no listed check, and hidden state can change without changing own keys or signatures, so a plugin that modifies a retained part can PASS.
counterexample: In an otherwise admissible module paper, create d = new WebAssembly.Global({value:"i32",mutable:true},1), set its prototype to Object.prototype, and use messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",state:d}]}], expected keep with sent_parts:["p"]. Validation accepts d. A stand-in invokes the original Global value setter with d and 2. The original getter then returns 2, while own keys and S remain unchanged, so the case PASSES.
required_change: At minimum, add a WebAssembly.Global identity row using its value getter as a brand test, bound at load. Treat identified values as INVALID in papers and FAIL in results, add this fixture to F16, and audit the other WebAssembly internal-slot objects before closing the table.
END
```

DeepSeek, `K.6.5` (`rounds/round7/deepseek.objections.json`), filed text:

```text
OBJECTION K.6.5
reason: K.1 explicitly leaves class instances with private fields supported. A private field is mutable internal state that no signature records, so a kept part can be changed with no signature difference.
counterexample: JS module paper: class C { #x=0; constructor(){ Object.defineProperty(this,'x',{get:()=>{this.#x++; return 1;}}); } }; const state=new C(); Object.setPrototypeOf(state,Object.prototype); messages=[{info:{id:'a',role:'assistant'},parts:[{id:'p',type:'custom',state}]}]; expected=[{id:'a',action:'keep',sent_parts:['p']}]. Plugin reads messages[0].parts[0].state.x. The paper passes C7(v5) and K.2; signatures before and after are equal; the case PASSES although the kept part's private state changed.
required_change: Reject instances of classes with private fields as supported values. Require that every object in a module paper is created by an object literal or Object.create(Object.prototype/null) and never by a class constructor, enforced by checking the module source for class declarations and new expressions.
END
```

MiniMax, `K.6` items 1 and 5 (`rounds/round7/minimax.split-a-chunk1.txt`), reasons as filed: item 1, “The added table is not exhaustive for
the class used to justify the additions. For example, a `WebAssembly.Memory`, `WebAssembly.Table`, or `WebAssembly.Global` can have its
prototype set to `Object.prototype`, is named by no listed predicate, and can still be changed through its prototype methods while its own
keys and signature remain unchanged. Add brand checks and fixtures for these and audit other internal-slot host objects.” Item 5, “This
leaves invisible mutable state of the kind C7 (v5) is meant to exclude: a reachable accessor can capture a private-field method and mutate
the instance without changing its own keys or S. A source-only rule is not enforceable as stated because `eval`, `Function`, or an imported
class can produce such an instance without a private-field class in the paper's text. Require an enforceable rule covering those paths, with
fixtures.”

Reproduced (`kimi.repro.md`, `kimi-probe-k1-wasm.mjs`; `deepseek.repro.md`, `deepseek-probe-k6-5.mjs`; `minimax.repro.md`, entries 4 and 5,
`minimax-probe-k6-1.mjs` and `minimax-probe-k6-5.mjs` with its three paper modules and the module one of them imports). ✅ (1) A
`WebAssembly.Global`, `.Table` or `.Memory` whose prototype was changed to `Object.prototype` passes the prototype rule of J.5 and is named by
no row of the table of K.1; `Reflect.ownKeys` gives `[]`, `S` signs it `["object", []]` before and after the change, and the case PASSES for
a stand-in that changed it. ✅ (2) An instance of a class with a private field, its prototype changed in the same way, is a supported value under
v5: the private field reads `0`, `4`, `5`, `6` as the validation, the recording and the plugin's read go by; both reads of `x` give `1`; the two
recordings of the paper are the same; the case PASSES. ✅ (3) Three module papers, one for each way MiniMax names — `eval`, the `Function`
constructor, a function imported from another module — bring such an instance into a paper whose own text holds neither `class` nor `new`
outside strings and comments, and each PASSES. So the rule DeepSeek asks for, a reading of the paper's source for `class` and `new`, cannot
be enforced on the source alone.

Amends: C7 — what a JavaScript paper is and how it is evaluated; H.3 — *Instance* and the sentence on a module paper; C7 (v3), C7 (v4) and J.5 —
the prototype rule; C7 (v5), J.5 and K.1 — which values the checks of K.1 are still needed for; J.7 — the named export `nonAtomicFailures` (with
L.2). F — F16 is rewritten and F21, F22 and F23 are added.

*Why a realm, and not more rows.* In v3 to v5 a JavaScript paper and the grader ran in one environment, and the paper ran first. Whatever the
paper could reach it could change — *Binding at load* of K.1 is written against that — and whatever it could build with hidden state was a
supported value until a row named it. Three rounds added the list of C7 (v3), the rule on symbols of J.1 and the seventeen rows of K.1, and
round 7 found three kinds more. ✅ In the probe of this item two kinds are made in a realm that holds only `Object`, `Array`, `JSON`, `Number`,
`String`, `Boolean` and `Math` and are named by no predicate of `types`: an array iterator (`[1].values()`, its prototype changed: own keys
`[]`, and the grader's own Array Iterator `next` advances it), and an instance of a class with a private field when the class is written with the
`class` keyword (`v6-array-kinds.out.txt`, A3; `v6-realm-probe.out.txt`, Q6). By the commander's direction the opening is closed where it opens:
from v6 on the paper does not run in the grader's environment and gets nothing from it.

**C7 (v6) — a JavaScript paper is evaluated in a realm of its own.** [replaces C7 of section C and the module paper of v3 to v5. What a
supported value is stays as C7 (v3), C7 (v4) and C7 (v5) say, with the changes this item names.]

*Realm.* For every instance of a paper (H.3, *Instance*) the facility makes a realm of its own: a context of Node's `vm`, made on an object
that has no own property and whose prototype is `null`, with `microtaskMode: "afterEvaluate"`. The facility gives the realm no object and no
function of its own, before or after the paper is evaluated. What crosses the border is the text of the paper and the values that the facility
reads out of the realm.

*Initialisation.* Before the paper is evaluated, the facility runs in the realm one initialisation script that:

1. leaves on the global object `Object`, `Array`, `JSON`, `Number`, `String`, `Boolean`, `Math`, `undefined`, `NaN` and `Infinity`, and deletes
   every other own property. ✅ On Node v24.18.0 a fresh context has 67 own properties and no symbol-keyed one (`v6-global-names.out.txt`); the
   57 others are `AggregateError`, `ArrayBuffer`, `AsyncDisposableStack`, `Atomics`, `BigInt`, `BigInt64Array`, `BigUint64Array`, `DataView`,
   `Date`, `DisposableStack`, `Error`, `EvalError`, `FinalizationRegistry`, `Float16Array`, `Float32Array`, `Float64Array`, `Function`,
   `Int16Array`, `Int32Array`, `Int8Array`, `Intl`, `Iterator`, `Map`, `Promise`, `Proxy`, `RangeError`, `ReferenceError`, `Reflect`, `RegExp`,
   `Set`, `SharedArrayBuffer`, `SuppressedError`, `Symbol`, `SyntaxError`, `TypeError`, `URIError`, `Uint16Array`, `Uint32Array`, `Uint8Array`,
   `Uint8ClampedArray`, `WeakMap`, `WeakRef`, `WeakSet`, `WebAssembly`, `console`, `decodeURI`, `decodeURIComponent`, `encodeURI`,
   `encodeURIComponent`, `escape`, `eval`, `globalThis`, `isFinite`, `isNaN`, `parseFloat`, `parseInt` and `unescape`. ✅ All 57 are deleted and
   none stays (`v6-realm-probe.out.txt`, Q1). Should a later version of Node add a property that cannot be deleted, the initialisation makes it
   `undefined`, not writable and not configurable, and F21 fails when one stays usable.
2. makes `constructor` `undefined`, not writable and not configurable: on `Function.prototype`, on `Object.prototype`, on every function and
   every prototype that is reached from the built-ins that stay, and on the global object of the realm, which has an own `constructor` — an
   internal function (`v6-realm-probe.out.txt`, Q2f).
3. makes `Object.getOwnPropertySymbols` `undefined`, and `values`, `keys` and `entries` on `Array.prototype` `undefined`, in the same way. So
   the paper obtains no symbol and makes no array iterator. The iterator of an array under the well-known symbol stays: `[...[1, 2]]` gives
   `[1, 2]` in the realm and in the grader (✅ Q2, Q5).
4. freezes every function, every prototype and every object reached from the built-ins that stay — 234 in the probe — and `Object.prototype`
   and `Array.prototype` among them.
5. declares `paper` on the global object: writable, not configurable, `undefined`.

*What the facility keeps.* Before the paper is evaluated the facility takes `Object.prototype` and `Array.prototype` out of the realm and keeps
them. From v6 on the prototype rule of J.5 compares a value of a paper with these two and with no other: an array of a paper has the realm's
`Array.prototype` as its prototype, an object of a paper has the realm's `Object.prototype` or `null`. A value with any other prototype — one
made in the grader's environment — is not supported on a paper. The value signature (J.4), the identity checks of K.1 and the rest of the
supported-value check are computed on the values of the realm with the functions the facility bound at load (K.1), which work on the values of
any realm (✅ Q5: `Array.isArray` is `true`, `Reflect.ownKeys` and `Object.getOwnPropertyDescriptor` read them, `types.isProxy` answers `false`).

*How a paper is evaluated.* The source of a JavaScript paper is evaluated as the body of one function, in strict mode: the facility runs in the
realm `(function () {\n"use strict";\n` followed by the source and `\n})()`, under a time limit. In the body `this` is `undefined` (✅ Q2h); an
`import` or `export` declaration is a syntax error; an assignment to a name that is not declared throws. ✅ A Script without the function is not
enough, in strict mode too: `vm.runInContext` runs the text with the realm's global object as `this`, so `this.constructor` leads out of the
realm when the context was made on an ordinary object (✅ Q2b, Q2i: on a context made on `{}`, `this.constructor` is the grader's `Object` and
`this.constructor.constructor("return typeof process")()` answers `"object"`). The microtasks that the paper starts have run when the call
returns (✅ Q7). After the call the facility reads `paper` in the realm.

*A JSON paper* is parsed in a realm made the same way, by the `JSON.parse` of the realm, once for every instance (✅ `v6-realm-papers.out.txt`,
P7). So the values of every paper belong to a realm of the facility, and the rule of the paragraph before holds for every paper. A JSON paper
holds supported values only and passes the check without being read, as before.

*The source scanner.* Before the paper is evaluated the facility reads its source with a scanner that has no parser. The scanner passes over
five things: a comment — `//` to the end of the line, or `/* … */`; a string literal — `'…'` or `"…"`, in which a `\` escapes the character
after it or a line break; the text of a template literal — in which `${` leads back into code and the `}` that matches it leads back into the
text, nested alike; and a regular expression literal — in which a `\` escapes the character after it and a `[…]` class may hold a `/`. A
literal that is not closed ends the reading it is in. After a token that can end an expression — a name, `)`, `]`, `}`, `++`, `--` — a `/` can
be read as a division or as the beginning of a regular expression literal, and the scanner follows both readings. The paper is INVALID by the
scanner when a reading that reaches the end of the source finds, outside the five things, the word `class` — five characters that make a whole
name, wherever it stands — or `#`, or `<!--`, or `-->`; and when no reading reaches the end. The line and the column of what was found are
reported, or the fact that no reading completes. A reading that finds nothing costs the paper nothing; a reading that finds one of the four
makes the paper INVALID. ✅ `v6-source-scanner-probe.mjs`, run as `node exam\facility\rounds\round7\v6-source-scanner-probe.mjs`: 40 sources
and no disagreement with the verdict expected of each (`v6-source-scanner.out.txt`). ✅ Of its 22 sources that are INVALID, 20 are INVALID
alike under a scanner that reads such a slash as a division only and under one that reads it as a regular expression literal only; the two
that hold the keyword behind `await /` and behind `async /` pass the second (S2 of the same output). ✅ Eight sources of S2 hold the keyword
behind such a slash, and each is valid strict JavaScript; the scanner makes all eight INVALID. A reading as a division only passes one of them —
`let a = 1; if (a) /'/.test("s"); class C {} let t = /'/; let s = 'x';`, where the quote of a second literal closes what the first opened —
and a reading as a regular expression literal only passes two. The second reading is there for the
sources that hold no keyword: ✅ a scanner that reads every such slash as the beginning of a regular expression literal makes two of the clean
sources INVALID — `var x = await / 2;` and a division chain of seven slashes on one line. The soundness of the scanner rests on its list of the
words after which a slash can only begin a regular expression literal: `return`, `typeof`, `case`, `in`, `instanceof`, `new`, `delete`, `void`,
`do`, `else`, `throw` and `yield`, each a reserved word in strict code. ✅ A first list had `await` in it, which is a name in strict code, and
with that list the scanner passed `var await = 1; var x = await / 2; class C {} var y = / 1 \/ 2/;`. ✅ `class\u00A0C {}`, the keyword and the
name separated by a no-break space, is valid JavaScript and INVALID by the scanner.

*The format of a JavaScript paper (C7 (v6)).* A JavaScript paper is one text. It holds no `import` and no `export`. It assigns the paper to
`paper`: an object with the shape of a JSON paper — `cases`, an array of objects with `messages` and `expected`, and the live sessions under
`live_sessions` when the paper has them (✅ `exam\validate.mjs`, lines 71 and 149: a paper is read as `paper.cases` and `paper.live_sessions`).
It is validated by the rules that hold for a JSON paper — B, H, I, J, K and this section — on the values of the realm. Cases that need frozen
objects, a `null` prototype, holes, cycles or accessors are written in the source. A paper in this form, which the probe evaluates (P8):

```js
const frozen = Object.freeze([1, 2]);
const throwing = { get x() { throw { name: "TypeError", message: "boom" }; } };
const messages = [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "custom", state: frozen }, { id: "q", type: "custom", state: throwing }] }];
const expected = [{ id: "m", action: "keep", sent_parts: ["p", "q"] }];
paper = { cases: [{ messages, expected }] };
```

*When a JavaScript paper is invalid.* The paper is INVALID (C6: exit code 3, cause *invalid*) and the plugin under test is not run on it:

- by the source scanner — as the paragraph before says;
- by the evaluation — when the compilation or the run of the source throws: a `SyntaxError` (`Cannot use import statement outside a
  module`; `Invalid or unexpected token` for a leading `#!` line), a `ReferenceError` for a name that is not in the realm (`Map is not
  defined`, `eval is not defined`, `Function is not defined`) or that is not declared, a `TypeError` for a write to a frozen prototype
  (`Cannot add property x, object is not extensible`), and the exception of the time limit. The name and the message of the exception are
  recorded as they are. ✅ Q8, P1 and P2 of the probes;
- when `paper` reads `undefined` or `null` — the paper assigned nothing to it (✅ Q8);
- by the rules of B, as any paper is — when `paper` is not an object, or its `cases` is not an array.

*The time limit.* The facility passes a time limit to the call that evaluates the paper. ✅ Without one, a paper whose microtask chain never
ends — `(async () => { while (true) { await 0; } })()` — keeps the call from returning (`v6-realm-hang.mjs`, `v6-realm-hang.out.txt`, H2: the
child process was killed after 3000 ms), and an endless loop keeps it from returning alike (✅ Q8). ✅ With `{ timeout: 500 }` the same paper
throws `Error: Script execution timed out after 500ms`, so the limit reaches the microtasks too (✅ H2). The limit's value is in
L.6.

*Values of the result.* The plugin under test runs in the grader's environment and may build new objects and arrays. So the prototype rule on
a result (I.4, *Comparison*; J.5, *How the validator checks it*) accepts what it accepts on a paper and, beside it, the grader's own two
prototypes: for an array, the realm's `Array.prototype` or the grader's; for an object, the realm's `Object.prototype`, the grader's
`Object.prototype` or `null`. On a paper the grader's two are not accepted. Every other rule on a result stands.

*K.1 stays, as a second line.* ✅ Six kinds can still be made in the realm, can be given the realm's `Object.prototype` as their prototype, and
pass the prototype rule: a boxed primitive (`Object(1)`), an arguments object, a generator object, an async generator object, a promise, and
an `Error` instance that the paper catches. Rows 10, 14, 13, 13, 6 and 11 of the table of K.1 name them (✅ Q6; `v6-realm-papers.out.txt`, P2).
The other rows name kinds that the realm can no longer make; they stay in the table, and a value they name is not supported on a result as
before. A function is not a supported value by its `typeof`, as C7 (v3) says.

*Binding at load.* *Binding at load* of K.1 stands. From v6 on the paper cannot write a function of the grader; the functions are bound before
the plugin under test is loaded, which runs where they are.

*What the realm does not do.*

1. It does not disable the keyword `class`. Written in the source of the paper, a class is declared and instantiated, and an instance with a
   private field, its prototype changed, passes the prototype rule and is named by no predicate (✅ Q6). The source scanner is what stops it.
2. It does not stop an accessor from closing over a variable. A getter that returns what a closure holds is what *Limit (v5)* speaks of: two
   reads alike are established, a read that comes later is not. v6 changes nothing there.
3. An accessor that throws with a constructor does not throw what its text says. The realm has no error constructor: ✅ a getter whose body is
   `throw new TypeError("boom")` throws `ReferenceError: TypeError is not defined` on each of two reads, and one with `throw new
   Error("boom")` alike (✅ `v6-realm-papers.out.txt`, P5). The paper is valid, since the two outcomes are the same, but the name and the
   message the grader records are those of the missing name. A throwing accessor throws what the examiner wants recorded — an object literal
   with a `name` and a `message`, as in the paper above. Whether the fixture of F7 is so written is not said here; it was not read.
4. The values of a paper are not `instanceof Array` and not `instanceof Object` in the grader's environment: ✅ an array of the realm answers
   `false` to `instanceof Array` in the host and `true` to `Array.isArray` (✅ Q5). A plugin tests an array with `Array.isArray`. ✅ The plugin
   of this repository holds no `instanceof` (`empty-reply-guard.js`: no match for the word).
5. `Number`, `String` and `Boolean` stay, and `Object(1)` boxes: a boxed primitive whose prototype was changed is named by row 10 (✅ Q6).

*What the probe shows.* ✅ `v6-realm-probe.mjs`, run as `node exam\facility\rounds\round7\v6-realm-probe.mjs` on Node v24.18.0; raw output
`v6-realm-probe.out.txt`, 318 lines; the other probes as named above. In the order of the questions put to the secretariat:

- *Which properties can be deleted.* All 57; 10 are kept on purpose; none had to be made `undefined` and none stayed (Q1).
- *What is still reached after the initialisation.* `typeof eval`, `Function`, `process`, `require`, `module`, `WebAssembly`, `Symbol`,
  `Reflect`, `Proxy`, `Map`, `Promise`, `globalThis`, `setTimeout`, `Buffer` and `global` is `"undefined"`; `.constructor` of a function, of
  an object, of `Function.prototype`, of `Object.prototype`, of every built-in that stays, of a generator function, an async function and an
  async generator function is `undefined`; a dynamic `import()` is rejected (`TypeError: A dynamic import callback was not specified`) (Q2,
  Q2e). From the code of the paper the global object of the realm is not reached: `this` is `undefined` (Q2h). From a sloppy function, which the
  paper cannot be, the global object is reached and leads nowhere: its own `constructor` is `undefined`, above it is the frozen
  `Object.prototype`, above that `null` (Q2b, Q2f). ✅ The same initialisation on a context made on an ordinary `{}` leaves the grader's
  `Object` reachable as `this.constructor`, and through it `process` (Q2d, Q2f, Q2i) — which is why the context is made on an object without a
  prototype.
- *Calling `eval` after `globalThis.eval` is deleted.* `ReferenceError: eval is not defined`, in strict code and in sloppy code (Q3).
- *A write to `Object.prototype` after the freeze.* In strict code `Object.prototype.x = 1` throws `TypeError: Cannot add property x, object
  is not extensible`, and so does `Object.defineProperty` on it and a `delete` of one of its properties; in sloppy code the write is ignored
  and `("x" in {})` stays `false` (Q4).
- *An array of the realm read by the grader.* `Array.isArray` is `true`; its prototype is the `Array.prototype` kept at the initialisation and
  not the host's; `JSON.stringify` gives the same text as for an array of the host; `slice`, `map`, the spread and `structuredClone` work;
  `instanceof Array` is `false` (Q5).
- *What can still be made, and what names it.* Q6, as *K.1 stays* lists it. `Map`, `WeakMap`, `Proxy`, `Symbol`, `WebAssembly.Global`,
  `Promise.resolve`, `Date` and `Uint8Array` are not made: each throws `ReferenceError` (Q6, P2).
- *When microtasks run.* With `microtaskMode: "afterEvaluate"` a continuation queued by the paper has run when the evaluation returns; with the
  default mode it has not, and it runs when the grader's event loop next yields (Q7).

**F16 (v6)** [replaces F16 (v5) and F16 of I.4] Module fixtures are INVALID, each with exit code 3, cause *invalid*, and the plugin under test
is not run on them:

- by the evaluation, with the name and the message of the exception recorded: one whose kept part holds a `Map` (`ReferenceError: Map is not
  defined`) — Kimi's counterexample of round 6 —, one with a `Proxy`, one with a `WebAssembly.Global` (`WebAssembly is not defined`) — Kimi's
  counterexample of round 7 and MiniMax's on K.6 item 1 —, one with a `Date`, a `Uint8Array`, a `WeakRef` and a symbol; a paper that calls `eval`
  or the `Function` constructor (`eval is not defined`, `Function is not defined`) — the first two paths of MiniMax's K.6 item 5 —; a paper that
  imports a module (`SyntaxError: Cannot use import statement outside a module`) — the third path —; one that writes to `Object.prototype`; one
that assigns nothing to `paper`; one that exceeds the time limit. ✅ Each of these outcomes is in P1, P2, P4, Q8 or H2; the kinds not named
there among them were not each run as a fixture.
- by the source scanner, with the line and the column named: an instance of a class with a private field — DeepSeek's counterexample of round 7
  — and an instance of a class without a private field.
- by the supported-value check, with the case, the position and the kind named: a fixture whose kept part holds a function; and one that holds
  a value of one of the six kinds of *K.1 stays* — a boxed `Number` made with `Object(1)`, an arguments object, a generator object, an async
  generator object, a promise, an `Error` instance that the paper caught.

The fixtures of F7 (a throwing accessor), of F9 (a frozen array) and of F19 stay valid, and so is a getter that throws an object literal with a
`name` and a `message` (✅ P2, P3).

**Examples (as required results).** (1) *Kimi's counterexample.* The paper holds `new WebAssembly.Global({ value: "i32", mutable: true }, 1)`
with its prototype changed to `Object.prototype`: exit code 3, cause *invalid*, `ReferenceError: WebAssembly is not defined` recorded; the
stand-in is not run. (2) *DeepSeek's counterexample.* The paper declares the class with the private field: exit code 3, cause *invalid*, by the
source scanner — `the keyword class`, line 1, column 20; the stand-in is not run (✅ P2). (3) *MiniMax's three paths.* The paper that makes the
class by `eval` is INVALID with `ReferenceError: eval is not defined`; by the `Function` constructor, `ReferenceError: Function is not defined`;
by an imported function, `SyntaxError: Cannot use import statement outside a module` (✅ P1). ✅ Under v5 all four papers are valid and the
stand-in PASSES (`kimi.repro.md`, `deepseek.repro.md`, `minimax.repro.md`). (4) The paper of *The format* is valid (✅ P8); the signature of its
message records `state` of `p` as a frozen array of two numbers and `x` of `q` as `["throws", "TypeError", "boom"]` on each read; a stand-in
that changes nothing PASSES.

**Self-check.** **F21** (new) *The realm.* Before any paper is evaluated the facility runs the initialisation script in a realm and reads its
report; the self-check fails when the report names a property under *stuck* — one that is neither deleted nor made `undefined` —, when the
context object has an own property before the initialisation or a prototype that is not `null`, or when, in the realm after the
initialisation, any of these does not hold: `typeof eval`, `typeof Function`, `typeof process`, `typeof require`, `typeof WebAssembly` and
`typeof Symbol` is `"undefined"`; `(function () {}).constructor` and `({}).constructor` are `undefined`; `Object.isFrozen(Object.prototype)`
and `Object.isFrozen(Array.prototype)` are `true`; an object made in the realm has, as its prototype, the `Object.prototype` the facility kept.
And the scanner is checked against the 40 sources of its probe, kept with the facility: the verdict of each is the one recorded.

### L.2 C7, I.2, H.5, J.7 — an array of a paper is ordinary or frozen [reproduced in round 7] [for vote in round 8]

Source: MiniMax, round 7, `object` on I.6 item 2 (`rounds/round7/minimax.ballot-I6-chunk1.txt`, lines 3-5), reason as filed: “B9 makes
validity depend on the reference implementation's chosen mutation, although A6 permits any in-place method. For [p,q,r] with index 1
non-writable but configurable, removing p by splice or overwrite-and-shorten changes index 0 before failing at index 1, but a plugin can first
make index 1 writable with defineProperty and then remove p successfully. The reference would report a non-atomic failure and invalidate a
case for which a conforming plugin can produce [q,r].”

Reproduced (`minimax.repro.md`, entry 1; `minimax-probe-i6-2.mjs`). ✅ On `messages = [p, q, r]`
with index 1 non-writable and configurable, `splice(0, 1)` and the overwrite-and-shorten both throw `TypeError` after index 0 was changed and
leave `["q","q","r"]`; a stand-in that first calls `Object.defineProperty(messages, 1, { writable: true })` gives `["q","r"]`, the canonical
result, and PASSES. ✅ The two reference implementations handed in for round 7, run once each on a fresh copy of the fixture, return without an
exception, leave `["q","q","r"]` and report one record in `nonAtomicFailures`. So whether the paper is valid is decided by the way the reference
implementation removes the element, which is what the reason says.

Amends: B — B9 (I.2) is cancelled. A6 (v3) — stands; its condition holds from v6 on for every admissible paper. I.2 — *How the grader finds it*
and F13 are replaced. J.7 — the named export `nonAtomicFailures` is no longer required of a reference implementation. F — F22 is added.

**C7 (v6) — an array of a paper is ordinary or frozen.** [added to the rules of a supported value] Every array that is reached from
`messages` — `messages` itself, the `parts` array of a message when it is an array, and every array nested in either; *reached* as J.5 defines
it — is of one of two kinds, or the paper is INVALID (C6: exit code 3, cause *invalid*), with the case and the position of the array named:

- an *ordinary array*: the array is extensible, and `length`, every index and every other own key is a data property that is writable and
  configurable;
- a *frozen array*: `Object.isFrozen(array)` is `true` — the array is not extensible and no own property of it is writable or configurable. A
  frozen array may hold an accessor property, which `Object.freeze` leaves an accessor.

Every other array is of neither kind: one that is sealed or only not extensible; one with an index or a `length` that is not writable; one with
a property that is not configurable; and an otherwise ordinary array that holds an accessor property.

*Why these two.* ✅ `v6-array-kinds.mjs`, run as `node exam\facility\rounds\round7\v6-array-kinds.mjs`; raw output `v6-array-kinds.out.txt`. Eight
kinds of `[p, q, r]` were made in a realm of L.1, and ten in-place mutations were tried on each — `splice(0, 1)`, `splice(1, 1)`, `shift`, `pop`,
`push`, `unshift`, `reverse`, the overwrite-and-shorten, a shorter `length`, an assignment to index 0 — in strict code and in sloppy code, a fresh
array for every cell, 20 cells for a kind. Whether the array is changed is read from its length, its holes and the ids of its elements (A1, A2):

| Kind of `[p, q, r]` | returned and changed | threw, unchanged | threw, CHANGED | returned, unchanged |
|---|---|---|---|---|
| ordinary | 20 | 0 | 0 | 0 |
| frozen | 0 | 17 | 0 | 3 |
| index 2 not writable, not configurable (the fixture of F13) | 5 | 3 | 11 | 1 |
| index 1 not writable, configurable (MiniMax's fixture) | 11 | 2 | 7 | 0 |
| sealed | 5 | 7 | 7 | 1 |
| not extensible | 16 | 4 | 0 | 0 |
| index 0 held by a getter, configurable | 9 | 8 | 2 | 1 |
| frozen, index 0 held by a getter | 0 | 17 | 0 | 3 |

On an ordinary array every mutation returns and changes the array: nothing in the array can make a mutation fail. On a frozen array no
mutation changes it: the methods throw at their first write, and the three writes that sloppy code makes without an exception — an assignment,
a shorter `length`, the overwrite-and-shorten — are ignored. So on both kinds a mutation that throws has not changed the array, which is the
condition A6 (v3) puts on its fallback; from v6 on the condition holds for every admissible paper, and whether a case is exercisable does not
depend on the way a plugin, or a reference implementation, goes about the mutation. ✅ On each of the other kinds but one, at least one cell is a
failure that is not atomic. For MiniMax's fixture: `splice(0, 1)` throws after index 0 was changed and leaves `["q","q","r"]`, and the
overwrite-and-shorten in sloppy code returns and leaves `["q","q"]`. For the fixture of F13: eleven cells, `["q","r","r"]` among what they leave.
✅ The one is an array that is only not extensible: none of its 20 cells fails after a change — `push` and `unshift` throw before anything is
written and the rest succeed. It is of neither kind all the same, and the rule as written makes it INVALID (L.6).

*What becomes of B9.* B9 is cancelled. *How the grader finds it* of I.2 is replaced: the validator finds an array of neither kind by reading the
descriptors of the arrays of the paper, as it reads them for the supported-value check (J.5); no reference implementation reports anything for
it. The sentence of I.2 that a non-atomic failure is not a fault of the reference implementation has no object from v6 on; H.5 itself stands as
written — a reference implementation that throws is a fault of the facility, as before. A6 (v3) stands as
written: "the attempt has not changed the array" is now a condition that holds whenever the mutation throws.

*The reference implementation.* The named export `nonAtomicFailures` of I.2, of C1 (v4) in J.7 and of the assembly of J.7 is no longer required.
A reference implementation that exports it stays usable; the grader does not read the export. ✅ The two handed in for round 7 export it
(`rounds\round7\kimi.assemble.json`, `deepseek.assemble.json`: `{"defaultType":"function","nonAtomicFailuresIsArray":true}`). ✅
`exam\facility\meeting.py` requires an array as `nonAtomicFailures` when it checks an assembly — the check that each `assemble.json` records;
the facility was not changed in this window, and that requirement stands until the facility is changed (L.6).

**F13 (v6)** [replaces F13 of I.2] Module fixtures are INVALID, each with exit code 3, cause *invalid*, the case and the position of the array
named as neither an ordinary nor a frozen array, and the plugin under test is not run on them: a case whose `messages` is `[p, q, r]` with index
2 non-writable and non-configurable; one with index 1 non-writable and configurable — MiniMax's fixture; one whose `messages` is sealed; one
whose `parts` array is only not extensible; one whose `parts` array holds index 0 by a getter. A fixture whose array is the frozen array of F9
is valid, and so is one whose frozen `parts` array holds a part by a getter.

**F22** (new) (R7-M-I.6.2) On a case whose `messages` is the ordinary array `[p, q, r]`, `p` an empty assistant message, a stand-in that
removes `p` with `splice(0, 1)` PASSES, and so does one that overwrites and shortens. On a case whose `messages` is the frozen `[p, q, r]` a
stand-in that catches the exception of either way and changes nothing more PASSES; one written in sloppy code that assigns and shortens
without an exception FAILS, because the array still holds `p` (F9: a plugin is graded by what it leaves in the array).

### L.3 J.5 — inherited state of the values of a paper [reproduced in round 7] [for vote in round 8]

Source: MiniMax, round 7, `object` on I.6 item 4 (`rounds/round7/minimax.ballot-I6-chunk1.txt`, lines 8-10), reason as filed: “Checking
prototype identity does not make inherited state decidable because Object.prototype and Array.prototype remain mutable. A module can set
Object.prototype.x to 1 and a plugin can change it to 2; every retained value still has an approved prototype and unchanged own-key signature,
so both the supported-value check and S comparison pass despite changed inherited state. The proposed solution therefore does not close C4's
inherited-state case.”

Reproduced (`minimax.repro.md`, entry 2; `minimax-probe-i6-4.mjs`). ✅ A module paper, while it is evaluated, sets `Object.prototype.x = 1`; the
paper is valid. The plugin sets `Object.prototype.x = 2` and changes nothing else; `S` of the message is the same before the run and after it,
and the case PASSES; a read of `info.x` and of the part's `x` gives `1` before the run and `2` after it. ✅ The same on `Array.prototype`.

Amends: I.4 — the bullet *Inherited state* of *Choice*. J.5 — a sentence is added to *How the validator checks it*. F — F23 is added.

**J.5 (v6) — inherited state of a paper.** [added to *How the validator checks it*] A value of a paper inherits from the realm's
`Object.prototype`, from the realm's `Array.prototype`, or from nothing. No other prototype is reached from a paper, and the validator checks
nothing further for inherited state.

*Why that is enough for a paper.* Three findings of the probe, each with its raw line in `v6-realm-papers.out.txt`, P4 and P6:

1. The paper cannot write to the prototype its values inherit from. Its code is strict and the prototype is frozen (L.1): a paper whose source
   has `Object.prototype.inherited = 1` is INVALID — the evaluation throws `TypeError: Cannot add property inherited, object is not
   extensible`. ✅ In sloppy code the write would be ignored and nothing would change (`v6-realm-probe.out.txt`, Q4).
2. The plugin cannot write to it either, from the grader's environment. ✅ A plugin of the host that assigns to the prototype a message of the
   paper inherits from — `Object.getPrototypeOf(message).inherited = 3` — gets `TypeError: Cannot add property inherited, object is not
   extensible` in strict code, and in sloppy code the write is ignored without an exception; `Object.defineProperty` on that prototype throws
   alike. The message reads `undefined` before and after.
3. What the plugin writes in its own environment is another object. ✅ With `Object.prototype.inherited = 2` set by the plugin in the host, a
   message made in the host reads `2` and a message of the paper reads `undefined`.

So both directions are closed on a paper. What a value of a paper inherits is what the realm's frozen prototypes hold — the built-in methods
and nothing that any paper or any plugin wrote — and it is the same for every paper and every instance.

*What is not closed: the result.* A plugin may build new objects and arrays in the grader's environment (C4: no identity requirement), and
those inherit from the grader's prototypes, which are not frozen. ✅ P6: with `Object.prototype.inherited = 2` set by the plugin, a message built
by the plugin reads `2` where the message of the paper reads `undefined`; the own keys are the same. The signature lists own keys only (J.4),
so the comparison does not see the difference. v6 does not close this on the result. ✅ That the grader can see it: the own keys of the
grader's `Object.prototype` are 12 before the plugin wrote and 13 after (P6).

*Proposal* [for vote in round 8]. **The grader's prototypes do not change while the plugin is under test.** The grader records the own keys
and the descriptor of each of them for its own `Object.prototype` and `Array.prototype` before the plugin under test is loaded, again after it
is loaded, and again after the run of each case. When a later recording differs from the one before the plugin was loaded, the plugin FAILS:
the grader reports the prototype and the key, exits with code 1, and gives no verdict on a case. L.6 names the way not taken.

**F23** (new) (R7-M-I.6.4) Module fixtures are INVALID, each with exit code 3, cause *invalid*, the name and the message of the exception
recorded: one whose source sets a property on `Object.prototype`, and one whose source sets a property on `Array.prototype`. And on a valid
paper: a stand-in that assigns to the grader's `Object.prototype` and changes nothing else leaves every value of the paper reading what it read
— a property that is not an own key of a message reads `undefined` before the run and after it (✅ P4). On L.3 alone that stand-in PASSES; when
the proposal is adopted it FAILS.

### L.4 J.4, J.5 — an accessor property with neither a getter nor a setter [reproduced in round 7] [for vote in round 8]

Source: MiniMax, round 7, `object` on J.6 item 9 (`rounds/round7/minimax.ballot-J6-chunk2.txt`, lines 7-9), reason as filed: “This removes
an accessor kind that v3 admitted, contrary to item 6's stated no-removal premise; an empty accessor is well-defined and can instead receive
its own kind.”

Reproduced (`minimax.repro.md`, entry 3; `minimax-probe-j6-9.mjs`). ✅ Each fact of the reason holds under the filed text. The property is an
accessor whose descriptor has `get` and `set`, both `undefined`; reading it gives `undefined` and does not throw. Under v3 the paper is valid —
the entry is `["x", true, "accessor", ["undefined"]]`; under v5 it is INVALID by J.5; rule 6 (v4) of J.4 has no word for its kind. ✅ In a realm
of L.1 such a property is made with `Object.defineProperty(o, "x", { get: undefined, set: undefined })`: `"x" in o` is `true`; `Object.keys(o)`
lists it when it is enumerable; an assignment to it throws `TypeError` in strict code and returns in sloppy code; it reads `undefined`
afterwards (`v6-array-kinds.out.txt`, A4). No wrong verdict of a case was filed with the vote.

Amends: J.4 — rule 6 gets a sixth word. J.5 — the sentence on an accessor with neither is replaced. J.6 item 9 is disposed of. F — one fixture
of F19 is replaced.

*Adopted.* The reason is adopted: such an accessor gets a kind of its own.

- **J.4, rule 6 (v6).** `kind` is `"accessor:none"` for an accessor property whose descriptor has neither a getter nor a setter that is a
  function. The five words of rule 6 (v4) stand for the other kinds. The comparison of a `trim` entry compares the word like any other.
- **J.5 (v6).** Such a property is supported like any other accessor. What it reads is `undefined`. The two reads of K.2 apply to it: both give
  `["undefined"]`, so a paper that holds it is valid. A setter is never called; the property has none, and an assignment to it changes nothing
  that the signature records.
- The entry of the example of H.3 is, from v6 on, `["x", true, "accessor:none", ["undefined"]]`.

*What a plugin does to it.* A plugin that adds a getter to such a property changes its `kind` from `"accessor:none"` to `"accessor:get"`, and
FAILS the case as one that adds a setter to an accessor does (J.5, example 3).

**F19 (v6)** [replaces one fixture of F19 of J.5] The module fixture with an accessor property that has neither a getter nor a setter is valid
from v6 on: a stand-in that changes nothing PASSES it, and one that adds a getter to the property FAILS. The other fixtures of F19 stand.

### L.5 Record of round 7

**Signoff and votes on K.6.** ✅ Read from `rounds/round7/kimi.split-a.txt`, `deepseek.split-a.txt`, `kimi.k6.json`, `deepseek.k6.json`,
`minimax.parse.json`, `minimax.split-a-chunk1.txt`, and the signoff files (`kimi.signoff.txt` and `deepseek.signoff.txt` are 7 bytes each:
`object`):

| Member | SIGNOFF | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | Objections filed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Kimi | `object` | object | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | 1 (`K.1`) |
| DeepSeek | `object` | confirm | confirm | confirm | confirm | object | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | confirm | 1 (`K.6.5`) |
| MiniMax | no reply | object | confirm | confirm | confirm | object | — | — | — | — | — | — | — | — | — | — | — | — | — | 0 blocks; 5 `object` on a point |

MiniMax's SIGNOFF is not a `confirm` and not an `object`: it was not given. ✅ `minimax.parse.json` records `usable: false` with three errors —
no SIGNOFF, `K6` does not contain items 1 through 18, no reference implementation. Its votes on items 1 to 5 are in `minimax.split-a-chunk1.txt`
and are reproduced in L.1 with their reasons. ✅ Kimi's reason on item 1: “The 17-row table omits mutable WebAssembly internal-slot objects; a
prototype-disguised WebAssembly.Global supplies a concrete counterexample.” ✅ DeepSeek's reason on item 5: “K.1 leaves class instances with
private fields supported. A private field is mutable state the value signature cannot read, so a plugin can change it and the case passes.”
The 16 items 2 to 4 and 6 to 18 were confirmed by both members who answered.

**Objections.** Two OBJECTION blocks: Kimi's against `K.1` and DeepSeek's against `K.6.5`. Both were upheld by reproduction and are answered by
L.1. ✅ Five votes of `object` on a point by MiniMax, each upheld by reproduction: I.6 item 2, answered by L.2; I.6 item 4, by L.3; J.6 item 9, by
L.4; K.6 items 1 and 5, by L.1. No objection was judged not to hold; no objection was sent back for a recheck (✅ the three records, each ending
*Recheck: not applicable*).

**MiniMax on I.6 and J.6.** ✅ The files `rounds/round7/minimax.ballot-I6-chunk1.txt`, `minimax.ballot-J6-chunk1.txt`,
`minimax.ballot-J6-chunk2.txt` and the empty `minimax.ballot-J6-chunk3.txt`.

| Section | Item | Vote | Answered |
|---|---|---|---|
| I.6 | 1 | confirm | ✅ |
| I.6 | 2 | object — answered by L.2 | ✅ |
| I.6 | 3 | confirm | ✅ |
| I.6 | 4 | object — answered by L.3 | ✅ |
| J.6 | 1 to 5 | confirm | ✅ |
| J.6 | 6 to 8 | confirm | ✅ |
| J.6 | 9 | object — answered by L.4 | ✅ |
| J.6 | 10 | confirm | ✅ |
| J.6 | 11 to 15 | — | ⚠️ no reply: three attempts of 900 s each ended in a read time-out (`minimax.log`: `earlier-J6-chunk-3 MISSING 2790s`) |
| K.6 | 1 | object — answered by L.1 | ✅ |
| K.6 | 2 to 4 | confirm | ✅ |
| K.6 | 5 | object — answered by L.1 | ✅ |
| K.6 | 6 to 10 | — | ⚠️ no reply: three attempts of 900 s each ended in a read time-out (`decision-chunk-2 FAILED 2790s`) |
| K.6 | 11 to 18 | — | ⚠️ not requested |

MiniMax's stand on J.6 items 11 to 15 and on K.6 items 6 to 18 is unknown. The secretariat does not infer it.

**How MiniMax's round ended.** ✅ `rounds\round7\minimax.log`, 41 lines; its last line was written at 23:06:21 on 2026-12-23:
`round 7 minimax   split UNUSABLE: …`, after `split-a ok 8086s missing decision chunk 2; missing earlier ballot J6 chunk 3` and
`decision UNUSABLE: …`. The lock `rounds\round7\minimax.lock` is gone. ✅ No attempt was made to end the process, and nothing was re-run. ✅
After L.1 to L.4 were appended, `python exam\facility\meeting.py digest 7` was run twice, at 23:36 and at 23:52; the two outputs are the
same (SHA-256 `753748f0daa49b5fa4e68a892bc1a7fa881b60cb240143ad23662741302f0849`); the first is kept as `rounds\round7\v6-digest.out.txt`. The
digest prints for MiniMax: the four votes of I.6, the ten votes of J.6 — the rest `MISSING` —, and `UNUSABLE` with the three errors; it prints
no vote of K.6, since the answer is unusable as a whole. ✅ It prints `earlier ballot I6 chunk 2: MISSING`, and J.6 chunks 3, 4 and 5 as
`MISSING`; the archived blocks hold items 1 to 4 of I.6 and 1 to 10 of J.6.

**Reference implementations.** ✅ Kimi's and DeepSeek's, as assembled for round 7: `rounds\round7\kimi.assemble.json` and
`deepseek.assemble.json` each record `usable: true`, `errors: []`, three `node --check` with return code 0, and an import of the entry module
that gives `{"defaultType":"function","nonAtomicFailuresIsArray":true}`. The files and their SHA-256 are in `W4g-round7\REPORT.md`, section 6.
Neither was assembled again in this window. MiniMax handed in none: ✅ `exam\oracles` holds `deepseek`, `kimi` and `round4`, and no `minimax`.

**Round 7 did not pass.** ✅ Kimi and DeepSeek signed off `object`; MiniMax signed off nothing. ✅ Seven objections were upheld and none
rejected. The procedure that K.3 put to round 7 — a vote on I, J and K together — did not take place; L.7 moves it to round 8.

### L.6 Points the secretariat decided where the filed text left room

Listed so that round 8 can confirm or object to each one by itself. In each, the way not taken is named.

1. L.1: the table of K.1 stays whole, as a second line. ✅ Six kinds can still be made in the realm and pass the prototype rule, and rows 6, 10,
   11, 13 and 14 name them (Q6, P2). The way not taken: to delete the table with its seventeen rows — the six kinds would be supported values
   again; and to keep the five rows that are needed and to delete the twelve others, which renumbers rows that F16 (v5), U11 and the records of
   rounds 6 and 7 name.
2. L.1: K.6 item 5 asked round 7 "to accept the limit, or to ask for such a rule". Two members asked for a rule (DeepSeek by an OBJECTION block,
   MiniMax by its vote on the item); L.1 is the rule. The way not taken: to accept the limit, which one member confirmed.
3. L.1: the context is made on an object without a prototype and without an own property, and the paper is evaluated inside one strict
   function. ✅ On a context made on an ordinary `{}` the grader's `Object` is reached as `this.constructor` and `process` through it (Q2d,
   Q2f, Q2i). The way not taken: a strict Script without the function, which `vm.runInContext` runs with the realm's global object as `this`
   (Q2i); and a context made on an ordinary object with `constructor` shadowed, which was not probed.
4. L.1: `globalThis` is deleted with the other 56, and `constructor` is made `undefined` on every function and prototype that stays and on the
   global object of the realm. The way not taken: to leave `globalThis` in the realm, which keeps one more way to the global object.
5. L.1: `Object.getOwnPropertySymbols` and `values`, `keys` and `entries` of `Array.prototype` are made `undefined`. ✅ An array iterator with
   its prototype changed is named by no predicate of `types`, and the grader's own Array Iterator `next` advances it (A3). The way not taken:
   to leave the four and to add rows for an array iterator and for a boxed `Symbol` — there is no predicate of `types` to put in the row of the
   iterator; and `Object.getOwnPropertySymbols` hands the paper the well-known symbols, which J.1 takes off the papers as keys.
6. L.1: the scanner rejects the word `class` wherever it stands, a property name included. The way not taken: to let `obj.class` and
   `{ class: 1 }` pass, which takes a parser to tell a property name from the keyword. A paper names such a key with a string.
7. L.1: the scanner rejects `<!--` and `-->`. ✅ Without it a quote after `<!--` hides the keyword on the next line (S1). The way not taken: to
   read them as the comments a Script reads, which takes the rule of where `-->` is a comment; `i-->0` is to be written `i-- > 0`.
8. L.1: the scanner follows both readings of a slash that can be read two ways. ✅ A reading as a division only passes a source that holds the
   keyword, and a reading as a regular expression literal only passes two and makes two clean sources INVALID (S2). The way not taken: one
   reading, for either side of that result.
9. L.1: the error constructors are not in the realm. A throwing accessor throws an object literal with a `name` and a `message`, and the
   fixture of F7 is to be read with that in mind. The way not taken: to keep the constructors — an `Error` instance keeps internal slots that
   row 11 names, and the realm is to hold what makes plain values only.
10. L.1: `Number`, `String` and `Boolean` stay. The way not taken: to delete them; `Object(1)` boxes all the same, and row 10 names the result.
11. L.1: the time limit of the call that evaluates a paper is 5 000 ms, and the exception of the limit is recorded like any other. The way not
    taken: no limit — a paper whose microtask chain never ends keeps the grader waiting (H2). ✅ The grader had none for a module paper in v5
    (`exam\grade.mjs` holds no `timeout`: no match for the word).
12. L.1: a JSON paper is parsed in a realm of the facility, by the `JSON.parse` of the realm (✅ P7). The way not taken: to parse it in the
    grader's environment, whose `Object.prototype` the prototype rule of L.1 does not accept on a paper — every JSON paper would be INVALID.
13. L.1: on a result the grader's own `Object.prototype` and `Array.prototype` are accepted beside the realm's. The way not taken: the realm's
    only — a plugin that builds a new message object, which C4 allows, would FAIL every case.
14. L.1: *Binding at load* binds the functions before the plugin under test is loaded. The way not taken: to leave "before any module paper is
    evaluated", which from v6 on protects against nothing, the paper not running where those functions are.
15. L.1: a JavaScript paper is one text that assigns `paper`; `import` and `export` are not in it. The way not taken: to keep the module
    syntax and to evaluate the module inside the realm with `vm.SourceTextModule`, which was not probed in this window.
16. L.1: the values of a paper are given to the plugin as they are, in their realm (C2: no copy). ✅ They are not `instanceof Array` in the
    grader's environment (Q5); the plugin of this repository holds no `instanceof`. The way not taken: to copy them into the grader's
    environment, which C2 (v2) forbids.
17. L.2: a frozen array may hold an accessor property. ✅ On a frozen array no mutation of the twenty changes anything, with a getter in slot 0
    or without (A2). The way not taken: to require data properties only, which takes off the papers the cases of J.4 and F19 in which a kept
    part is held by a getter slot.
18. L.2: an array that is only not extensible is INVALID, by the rule as written. ✅ None of its twenty cells fails after a change (A2). The
    way not taken: to admit it as a third kind, which needs a proof of its own; the two kinds that are admitted have theirs in A2.
19. L.2: `nonAtomicFailures` is no longer required, and the reference implementations handed in for round 7 stay usable. ✅ The facility
    still requires the export when it checks an assembly (`exam\facility\meeting.py`), and it was not changed here. The way not taken: to ask
    the members for a reference implementation without the export; and to drop the facility's check in this window, which the window was not
    to do.
20. L.3: the proposal on the grader's prototypes is offered for the result, not adopted by this section. The way not taken: to leave the result
    as in v5, where what a plugin-built object inherits is not compared.
21. L.4: the word is `"accessor:none"`. The way not taken: to sign such a property as `"data"` with the value `undefined`, which hides that an
    assignment to it throws and that the property has no value of its own.
22. F16 is rewritten as F16 (v6); the self-checks added are F21 (the realm and the scanner), F22 (the two kinds of array) and F23 (inherited
    state). The way not taken: to amend F16 and F19 line by line.
23. The seven objections are recorded as `R7-K-K.1`, `R7-DS-K.6.5`, `R7-M-I.6.2`, `R7-M-I.6.4`, `R7-M-J.6.9`, `R7-M-K.6.1` and `R7-M-K.6.5`,
    after the pattern of sections I and K. The way not taken: a record for a vote of `object` that upheld a point and filed no OBJECTION
    block, as MiniMax's five did.
24. The probes, the scanner as probed and their outputs stay in `rounds/round7/`. The way not taken: to move them into the facility now; no
    file of the facility was to be changed in this window, and what the facility carries today of C7 (v3) to C7 (v5), J.4, J.5, K.1 and K.2
    is not said here.
25. L.5: MiniMax's missing answers are recorded as missing. The way not taken: to carry its five votes as the whole of its stand on I.6, J.6
    and K.6.
26. The last sentence of item 8 of K.6 is replaced by a sentence that is true today. The way not taken: to leave it, and to renumber the item
    by a new item of this list.

### L.7 Procedure of round 8 [for vote in round 8]

The procedure that K.3 put to round 7 is moved once more, with section L added and with the sentence K.3 added carried over: *round 8 votes on
sections I, J, K and L together. An approve of L is an approve of I, J and K as amended by L.* I.6 item 2 is disposed of by L.2, item 4 by L.3;
J.6 item 9 by L.4; K.6 item 5 by L.1. MiniMax has not answered on J.6 items 11 to 15 and on K.6 items 6 to 18 (L.5); whether its answers are
awaited before the vote is for the meeting. It is for round 8 to accept or reject this procedure.
