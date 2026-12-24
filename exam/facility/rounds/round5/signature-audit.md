# Round 5 — systematic audit of the value signature (secretariat)

Record of the secretariat. It audits; it does not vote and does not speak for any member.

Question: *within the supported values, are there two different values — different in the sense of A7 — whose value
signatures are the same?* After three rounds of amendments, each of which brought a new blind spot, this probe lists the
pairs the secretariat could think of and answers the question for each, under the signature of v3 and under the rules
proposed in section J.4 of the specification.

All commands are run from the repository root `C:\Users\rog\tools\opencode-empty-reply-guard` (Node v24.18.0).
Spec state before this work: `exam/facility/spec.md`, 950 lines, SHA-256 of the first 165 lines
`41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`.

---

## 1. Script and command

- Script: `exam\facility\rounds\round5\signature-audit.mjs` — 43,796 bytes, SHA-256
  `c1d0e11ac587685befa14c6ecec42adb196fe101099f22a8aaefff31783ff4fa`. Written from the specification text only; it borrows no
  repository code.
- Command:

```
node exam\facility\rounds\round5\signature-audit.mjs
```

- Raw output of the whole run, kept as it was written: `exam\facility\rounds\round5\signature-audit.out.txt` — 29,329 bytes,
  SHA-256 `c651787ddc893ea53991c2b0781ae37f33c1f50e3acb3847d29af6206d3befe8`. It was taken with
  `cmd /c "node exam\facility\rounds\round5\signature-audit.mjs > exam\facility\rounds\round5\signature-audit.out.txt 2>&1"`
  (exit 0). The record below quotes its sections verbatim.

## 2. How to read the list

Two signatures are implemented side by side:

- `S3` — v3 as it stands: H.3 rules 1, 2, 3, 5, 7; rules 4 and 6 as replaced by I.4.
- `S4` — the rules proposed in J.4: rule 4b (a repeated object is `["shared", k]`; numbering per scope), rule 5 with item entries
  `[enumerable, kind, read]`, rule 6 with the kind vocabulary `data` / `accessor:get` / `accessor:set` / `accessor:get,set`.

Every item of the list is a pair of values that A7 says are different, built as the `messages` array of a one-case module paper, so
that the validator's check applies to it too. Columns: `same(v3)`, `same(v4)` — are the two signatures alike; `unsupported by J.5` — does
the list of supported values proposed in J.5 reject one of the two values. The verdict follows from the three:

| verdict | meaning |
|---|---|
| distinguished since v3 | the signatures of v3 already differ; nothing to amend |
| distinguished by v4 | alike under v3, different under J.4 |
| unsupported under v4 | alike under both signatures, and one of the two values is rejected by J.5 |
| acceptable equivalence (listed in J.5) | alike by decision; J.5 lists it with its reason |
| UNRESOLVED | alike, supported, not listed — a blind spot left open; the count must be 0 |

## 3. Result

```text
--- tally ---
acceptable equivalence (listed in J.5)      17
distinguished since v3                      54
unsupported under v4                        17
distinguished by v4                         11
UNRESOLVED: 0
```

99 pairs. The dispositions, item by item, are in section J.3 of the specification; the ids there are the ids of the script.

## 4. Facts the amendment rests on

```text
=== FACTS ===
F1 a slot that is a non-enumerable getter, moved by splice:  kind after -> data, enumerable after -> true, value after is the held part -> true
F2 a slot that is a getter, not moved by splice:             kind after -> accessor
F3 a lone surrogate through UTF-8 text: Buffer.from(s,'utf8').toString('utf8') === '\uFFFD' -> true | through JSON text: JSON.parse(JSON.stringify([s]))[0] === s -> true | structuredClone(s) === s -> true
```

- F1, F2: `Array.prototype.splice` writes an element it moves as an ordinary data property (enumerable, writable, configurable) and
  leaves an element it does not move as it was. So in a trimmed message the way a retained part is held cannot be compared: a plugin
  that shortens the array in place and one that builds a new array would get different verdicts (J.4).
- F3: a lone surrogate does not survive UTF-8 text and does survive JSON text and `structuredClone`. The signature records it; what
  must be forbidden is comparing signatures through text (J.4).

## 5. Grading on two instances

The canonical is computed from the signatures recorded on one instance of the case; a plugin runs on another, freshly built, equal
instance. `canonical(A)==canonical(B)` says the canonical does not depend on which instance it is computed from — the property J.4
needs, because the examiner's canonical and the reference implementation's result are computed on two instances that share no object.

```text
=== GRADING: canonical from instance A, result on instance B; canonical(A) == canonical(B) must hold ===
G1 keep, a part holds one object under a and b
  v3 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | breakPartAlias         | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | breakPartAlias         | paper: valid                    | canonical(A)==canonical(B): true | FAIL
G2 trim, the kept text part holds one object under a and b
  v3 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | breakPartAliasThenSplice | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | breakPartAliasThenSplice | paper: valid                    | canonical(A)==canonical(B): true | FAIL
G3 trim, the kept part t2 is held by a getter slot (index 4)
  v3 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
G4 trim, after it the kept slot is made a getter that returns the same part
  v3 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
G5 keep, a slot of the kept parts array is made a getter that returns the same part
  v3 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | keptSlotBecomesGetter  | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | keptSlotBecomesGetter  | paper: valid                    | canonical(A)==canonical(B): true | FAIL
G6 keep, a setter is added to a retained part's getter
  v3 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | addSetter              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | addSetter              | paper: valid                    | canonical(A)==canonical(B): true | FAIL
G7 keep, the message holds one object under x and y, outside parts
  v3 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | breakMsgAlias          | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | noOp                   | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | breakMsgAlias          | paper: valid                    | canonical(A)==canonical(B): true | FAIL
G8 trim, one object under a key of a removed part and of a kept part
  v3 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | splice3                | paper: INVALID (m0: an object first signed in full under m0/part1, reached again under m0/part4) | canonical(A)==canonical(B): true | PASS
G9 trim, the message holds one object under tag and z (after parts in key order)
  v3 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v3 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | splice3                | paper: valid                    | canonical(A)==canonical(B): true | PASS
  v4 | newParts3              | paper: valid                    | canonical(A)==canonical(B): true | PASS
```

Reading: under v4 a correct plugin still PASSES the trim cases (G2, G3, G9), whether it shortens the array in place or builds a new one,
and the canonical is the same from either instance. Three changes that v3 lets PASS fail under v4: breaking a shared reference (G1, G2,
G7), turning a slot of a kept `parts` array into a getter (G5), adding a setter to a retained accessor (G6). G4 PASSES under v4 because of
F1 and F2 (J.4). G8 is the case J.5 takes off the papers: an object shared between a removed part and a kept part.

## 6. Numbers by scope: the control that the rule of J.4 rests on

The last section of the run takes two of the trim cases above and counts the numbers in one scope for the whole message instead of one
scope per element of `parts`:

```text
=== J.4: numbers counted in ONE scope for the whole message — does the signature after a correct plugin equal the canonical? ===
G2 trim, the kept text part holds one object under a and b
  numbers by scope (J.4): result equals canonical -> true (PASS) | numbers in one scope: result equals canonical -> false (FAIL)
G9 trim, the message holds one object under tag and z (after parts in key order)
  numbers by scope (J.4): result equals canonical -> true (PASS) | numbers in one scope: result equals canonical -> false (FAIL)
```

Reading: with one scope, the number of an object depends on how many objects were signed before it, and a trim removes some of those; the
canonical, recorded before the run, then disagrees with the result of a plugin that does exactly what the contract asks. Counted by scope,
the two agree. This is why J.4 counts by scope, and why J.5 takes references that cross a scope off the papers rather than numbering them.

## 7. The two objections of round 5 under the list of J.5

```text
=== J.1: papers that hold a symbol (the two counterexamples, two more) — INVALID by the list of J.5 ===
Kimi's counterexample: kept part x: Symbol("before")                       -> INVALID (m0 holds a symbol as a value)
DeepSeek's counterexample: the message's tag: Symbol("x")                  -> INVALID (m0 holds a symbol as a value)
a kept part with the symbol key Symbol("k")                                -> INVALID (m0 holds a symbol key)
a kept part with x: Symbol.for("x") (registered in the global registry)    -> INVALID (m0 holds a symbol as a value)
--- stand-ins on papers without a symbol: a result that holds a symbol FAILS ---
x: "before" in a kept part; stand-in sets x = Symbol("after")              -> FAIL (signature of the result equals the canonical: false; the result m0 holds a symbol as a value)
tag: "x" on the message; stand-in sets tag = Symbol("x")                   -> FAIL (signature of the result equals the canonical: false; the result m0 holds a symbol as a value)
k: 1 on a kept part; stand-in replaces the key by Symbol("k")              -> FAIL (signature of the result equals the canonical: false; the result m0 holds a symbol key)
```

## 8. What the probe shows about its own drafts (three bugs found and fixed while writing it)

Recorded so that the final output is not mistaken for a first try:

1. `entriesOf` of an array first signed every own key, the indices included, and dropped the indices afterwards. So every element was signed
   a second time in the scope of the message, and every pair reported a sharing that did not exist. Fixed: an array signs its rest keys
   only; its elements are signed once, as items.
2. The comparison at a position expected `trim` compared a whole item entry with what the canonical item reads. Fixed under v4: both
   sides give what the item reads.
3. Two constructors were wrong, not the rules: the fixture with a getter slot was built in an order `splice` refuses, and the accessor
   "with neither a getter nor a setter" was enumerable `false` where its partner was `true`.

The verdicts of this record are those of the final run (`signature-audit.out.txt`).
