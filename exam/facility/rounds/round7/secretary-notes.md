# Round 7 — secretary's working notes

Window: W4g-round7. Role: secretariat (no vote, no speaking for a member).

## Step 0 — pre-checks (2026-12-23)

- `python test/facility/test_meeting.py` → `Ran 39 tests in 2.104s` / `OK`.
- `Select-String -Path exam\facility\meeting.py -Pattern 'MINIMAX_EARLIER_BALLOT_SECTIONS'` → found, line 31
  `MINIMAX_EARLIER_BALLOT_SECTIONS = ("I", "J")` (and lines 1155, 1157, 1162).

## Step 1 — four edits in section K of `exam\facility\spec.md`

- (a) K.2 *Limit (v5)*, case (2): "is valid as well" → INVALID by C7 (v5) — the paper does not change while it is validated;
  what is not established is only a change at a later read. Probe evidence sentence now cites the `residual` line and the
  `widerRule` line (both exist in `rounds/round6/k2-double-read-probe.out.txt`, lines 15 and 16).
  Last sentence → "K.6 item 8 records that the rule was adopted."
- (b) K.5 script list: "the wider rule that item 8 of K.6 does not adopt" → "the wider rule that item 8 of K.6 adopts,
  C7 (v5) — the paper does not change while it is validated"; added `k1-binding-probe.mjs` and `k1-binding-probe.out.txt`;
  "The last two were written" → "The last three were written".
- (c) C7 (v5) — the paper does not change while it is validated: added two sentences (value signature itself does not throw,
  rule 7 of H.3; a step the validator records first that still throws makes the paper INVALID alike).
- (d) same paragraph: added one sentence (the two recordings are compared with each other alone; the signature recorded
  before the run of H.3 is still taken once more before the hook of each question, and is neither of the two).
- Fingerprint of the first 165 lines after the edits: `41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f` (unchanged).
- Whole-file SHA-256 after the edits: `9e1e9ff836cfad8528811e3c700a571b80a6b25026e967a96253ac8e7051d073`; 1648 lines.

### Left as found (not one of the four places; reported, not changed)

- K.6 item 8, last sentence still reads "*Limit (v5)* and the list of scripts of K.5 are not rewritten with this item; where
  they say that this rule was not adopted, this rule is the one put to round 7." After edits (a) and (b) that sentence is stale.

## Step 2 — round 7

(filled in below as it happens)

- `python exam\facility\meeting.py detach 7` at 2026-12-23T20:51:35+08:00 → `round 7 kimi started`, `round 7 deepseek started`,
  `round 7 minimax started`. Waiting limit: 120 min → not later than 22:51:35+08:00.
- Note: `meeting.py status` has no branch of its own in `main()`; it prints the tails of the `.log` files of rounds 1 to 5 only.
  Round 7 progress is read from `rounds\round7\<member>.log`.

### kimi — complete at 20:57:56 (no rerun)

`kimi.log`: split-a 148 s, split-b1 64 s, split-b2 137 s, split-b3 31 s, all `finish=stop`; `assemble 7 kimi usable=True`;
`round 7 kimi      split signoff=object k6=18 objections=1 oracle=index.mjs`.
`kimi.assemble.json`: usable true, errors [], three `node --check` returncode 0, entry-module import returncode 0
(`{"defaultType":"function","nonAtomicFailuresIsArray":true}`), path `exam\oracles\kimi`.
Ballot (`kimi.split-a.txt`): K6 1 `object` (WebAssembly values), K6 2 to 18 `confirm`; `OBJECTION K.1`.

### deepseek — complete at 21:03:18 (no rerun)

`deepseek.log`: split-a 219 s, split-b1 237 s, split-b2 222 s, split-b3 24 s, all `finish=stop`; `assemble 7 deepseek usable=True`;
`round 7 deepseek  split signoff=object k6=18 objections=1 oracle=index.mjs`.
`deepseek.assemble.json`: usable true, errors [] (checks: three `node --check` and the entry-module import).
Ballot (`deepseek.split-a.txt`): K6 5 `object` (class instances with private fields), all other 17 items `confirm`; `OBJECTION K.6.5`.

### minimax — in progress

- 20:51:35 started. First file at 21:09:48: `minimax.ballot-I6-chunk1.txt` (I.6 chunk 1, 1024 bytes) — about 18 min for one request.
- I.6 chunk 1 (`minimax.ballot-I6-chunk1.txt`): I6 1 confirm, I6 2 object (reason on B9 / A6, non-atomic failure with a non-writable index),
  I6 3 confirm, I6 4 object (reason on Object.prototype / Array.prototype remaining mutable).

## Step 3 — reproductions (started while minimax was still running; kimi and deepseek were complete)

Helper `r7-rules.mjs` (v5 rules as far as needed); self-test `r7-rules.selftest.mjs`: 15 cases, 0 failed, exit 0.

- kimi / `K.1` (WebAssembly.Global disguised): **成立**. `kimi-probe-k1-wasm.mjs` → `kimi-probe-k1-wasm.out.txt`, `kimi.repro.md`.
  ownKeys `[]`, no identity check names it, paper valid, hidden 1 → 2, signatures equal, case PASSES.
  Supplementary: i64/externref Global, anyfunc/externref Table, Memory — all the same (hidden state changes, S equal).
- deepseek / `K.6.5` (class instance with a private field): **成立**. `deepseek-probe-k6-5.mjs` → `deepseek-probe-k6-5.out.txt`,
  `deepseek.repro.md`. Paper valid, private field 5 → 6 by the plugin's read, signatures equal, case PASSES.
  The spec states this limit itself (K.1 last paragraph, K.6 item 5).

Encoding note: PowerShell `>` writes UTF-16; raw outputs were re-taken with `cmd /c "node ... > file"` (UTF-8 bytes from node).

## Reference implementations — `exam\oracles\` (taken 21:19)

kimi (all written 2026-12-23 20:57:56):
- 0e3b2000a516dad9ba945989a943b5c480e482f6d5851897a5b027ab69f7b13a  classify.mjs  3183 bytes
- 6a58aa2d07a366d0963d8514afa9e78e816a4a9b4c9bfc2451aa6fa4fe6b4a7f  index.mjs     93 bytes
- c72211aa96ca2fe996c14bd3018a42f4743b3e2b9a0cb4743a8459d26699b48e  rewrite.mjs  2866 bytes
- 8251c03d3538d657809ebe506d0d4b25e19fbee380054e4fd2d71ff4b51e06b7  sanitize.mjs  722 bytes

deepseek (all written 2026-12-23 21:03:18):
- 0bb4bb52331b26f7bdd29736aacbf511c9036c24ae0aa7e865b3dc8059abbf75  classify.mjs  2688 bytes
- 6a58aa2d07a366d0963d8514afa9e78e816a4a9b4c9bfc2451aa6fa4fe6b4a7f  index.mjs     93 bytes
- 835d7572f1a4d6828e90886fb058b437f5e3f2b095c491d08b3741b619b9f658  rewrite.mjs  3672 bytes
- bc8e87e288bd66e9336068eed1297b9db48f737b845fa23f865b5561b25ef5f8  sanitize.mjs  725 bytes

minimax: no directory `exam\oracles\minimax` at 21:19.

- minimax I.6 item 2 (`object`, B9 / chosen mutation): **成立**. `minimax-probe-i6-2.mjs` → `minimax-probe-i6-2.out.txt`, entry 1 of `minimax.repro.md`.
  Filed fixture: splice and overwrite-and-shorten both fail non-atomically (["q","q","r"]); defineProperty(1,{writable:true}) then either → ["q","r"], PASSES.
  Controls match the spec (F13 index 2 nw+nc → non-atomic; frozen → atomic). Supplementary: both handed-in references (kimi, deepseek)
  report `nonAtomicFailures: [{array:"messages", index:0, name:"TypeError"}]` on the filed fixture, array left ["q","q","r"].
- minimax I.6 item 4 (`object`, prototypes remain mutable): **成立**. `minimax-probe-i6-4.mjs` → `minimax-probe-i6-4.out.txt`, entry 2 of `minimax.repro.md`.
  Object.prototype.x 1 → 2 (and Array.prototype.x): paper valid, signatures equal, case PASSES.
- 21:24: minimax still on J.6 chunk 1 (second request, started 21:09:48).
- 21:26:46: `minimax.ballot-J6-chunk1.txt` — J6 1 to 5 all `confirm` (93 bytes). Request time about 17 min (21:09:48 → 21:26:46).
- Pace: about 17 min per request; 9 requests remain for minimax (J6 chunks 2-3, K6 chunks 1-3, SIGNOFF, b1-b3) — more than the 120 min limit allows.
- `digest()` reads `<member>.parse.json` first; for a member still running it prints `UNUSABLE: no parsed round-7 answer` and does not list the earlier ballots. Those are read from `minimax.ballot-*.txt` directly.
- 21:29:53: `minimax.ballot-J6-chunk2.txt` — J6 6, 7, 8 `confirm`; J6 9 `object` ("This removes an accessor kind that v3 admitted,
  contrary to item 6's stated no-removal premise; an empty accessor is well-defined and can instead receive its own kind."); J6 10 `confirm`.
- Helper `r7-rules.mjs` corrected twice after first use: (1) J.5 rule "accessor with neither getter nor setter is not supported" was missing in
  `checkSupported`; (2) `S(undefined)` returned `["undefined", null]` instead of `["undefined"]`. After the corrections all probes were rerun:
  self-test 15/15, and the outputs of the kimi, deepseek, i6-2 and i6-4 probes are byte-identical to those recorded (sha256 checked).
- A property made with an empty descriptor `{}` is a data property; the fixture for J.6 item 9 uses `{ get: undefined, set: undefined }`.
- minimax J.6 item 9 (`object`, empty accessor): **成立** as to the stated facts; no wrong-verdict counterexample filed.
  `minimax-probe-j6-9.mjs` → `minimax-probe-j6-9.out.txt`, entry 3 of `minimax.repro.md`. v3 valid; v5 INVALID (J.5); rule 6 (v4) names no kind for it.

## Ballots on K.6 (from `<member>.k6.json`; SIGNOFF from `<member>.signoff.txt`)

| Item | kimi | deepseek |
|---|---|---|
| SIGNOFF | object | object |
| 1 | object | confirm |
| 2 | confirm | confirm |
| 3 | confirm | confirm |
| 4 | confirm | confirm |
| 5 | confirm | object |
| 6 | confirm | confirm |
| 7 | confirm | confirm |
| 8 | confirm | confirm |
| 9 | confirm | confirm |
| 10 | confirm | confirm |
| 11 | confirm | confirm |
| 12 | confirm | confirm |
| 13 | confirm | confirm |
| 14 | confirm | confirm |
| 15 | confirm | confirm |
| 16 | confirm | confirm |
| 17 | confirm | confirm |
| 18 | confirm | confirm |

kimi item 1 reason: "The 17-row table omits mutable WebAssembly internal-slot objects; a prototype-disguised WebAssembly.Global supplies a concrete counterexample."
deepseek item 5 reason: "K.1 leaves class instances with private fields supported. A private field is mutable state the value signature cannot read, so a plugin can change it and the case passes."
Items 2-4 and 6-18 confirmed by both members; item 1 confirmed by deepseek only, item 5 by kimi only.

### minimax — log (flushed 22:00:39; process still running, lock present)

`minimax.log`:
- I6 chunk 1: attempt 1 900.159 s `TimeoutError: The read operation timed out`; attempt 2 177.642 s ok → `earlier-I6-chunk-1 ok 1093s stop=end_turn`
- J6 chunk 1: attempt 1 900.112 s TimeoutError; attempt 2 102.723 s ok → `earlier-J6-chunk-1 ok 1018s`
- J6 chunk 2: attempt 1 187.548 s ok → `earlier-J6-chunk-2 ok 188s`
- J6 chunk 3: attempt 1 (21:29:53) 900.119 s TimeoutError; attempt 2 (21:45:09) 900.108 s TimeoutError;
  attempt 3 started 22:00:39 (timeout 900 s).
- 22:16:24: `earlier-J6-chunk-3 MISSING 2790s TimeoutError` (three attempts, each 900 s). `minimax.ballot-J6-chunk3.txt` is 0 bytes.
- 22:19:51: `decision-chunk-1 ok 207s` → `minimax.split-a-chunk1.txt`: K6 1 object (WebAssembly.Memory/Table/Global), K6 2-4 confirm, K6 5 object (invisible mutable state; source-only rule not enforceable: eval / Function / imported class).
- minimax K.6 item 1: **成立**. `minimax-probe-k6-1.mjs` → `.out.txt`, entry 4 of `minimax.repro.md` (Global, Table anyfunc/externref, Memory: hidden state changes, S equal, PASSES).
- minimax K.6 item 5: **成立**. `minimax-probe-k6-5.mjs` (+ three paper modules + imported helper) → `.out.txt`, entry 5 of `minimax.repro.md`
  (eval / Function / import: paper text has no `class` or `new` token; private field 5 → 6 by the plugin's read; PASSES).
- K6 decision chunk 1: attempt 1 207.031 s ok (22:16:24 → 22:19:51) → `decision-chunk-1 ok 207s`.
- K6 decision chunk 2: attempt 1 (22:19:51) 900.108 s TimeoutError; attempt 2 started 22:35:06.

## Waiting limit reached — 22:51:35 (120 min after `detach 7`)

- `minimax.log` at the limit: K6 decision chunk 2 — attempt 1 900.108 s TimeoutError, attempt 2 900.103 s TimeoutError,
  attempt 3 started 22:50:36 (still running). The detached process keeps running; the lock `minimax.lock` is present.
- K.6 has 18 items and `MINIMAX_DECISION_CHUNK_SIZE` is 5, so the script makes **four** K.6 chunks for minimax
  (1-5, 6-10, 11-15, 16-18), not three.
- `python exam\facility\meeting.py digest 7` at 22:52 → `digest.out.txt`: deepseek `signoff: object`, K6.5 object, [objection] K.6.5;
  kimi `signoff: object`, K6.1 object, [objection] K.1. No `=== minimax ===` block: `minimax.json` / `minimax.parse.json` do not exist.
- Rerun attempt for the failed segment (J.6 chunk 3): `python exam\facility\meeting.py round 7 minimax` at 22:52 →
  `round 7 minimax   LOCKED: ...\rounds\round7\minimax.lock exists; no files written` (exit 1). The one permitted rerun could not be started
  within the window.
- Final: spec.md first-165 fingerprint `41370ebe…da1a7f`; whole-file `9e1e9ff8…1d073`; 1648 lines.
- `exam\oracles\minimax`: no such directory at 22:52.
