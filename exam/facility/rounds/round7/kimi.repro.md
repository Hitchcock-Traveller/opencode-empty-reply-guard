# Round 7 reproduction — kimi, objection on K.1

## Objection (verbatim from `rounds/round7/kimi.objections.json`)

- clause: `K.1`
- reason: K.1 leaves the mutable-internal-slot disguise open for WebAssembly values. Changing the prototype defeats no listed check, and hidden state can change without changing own keys or signatures, so a plugin that modifies a retained part can PASS.
- counterexample: In an otherwise admissible module paper, create d = new WebAssembly.Global({value:"i32",mutable:true},1), set its prototype to Object.prototype, and use messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",state:d}]}], expected keep with sent_parts:["p"]. Validation accepts d. A stand-in invokes the original Global value setter with d and 2. The original getter then returns 2, while own keys and S remain unchanged, so the case PASSES.
- required_change: At minimum, add a WebAssembly.Global identity row using its value getter as a brand test, bound at load. Treat identified values as INVALID in papers and FAIL in results, add this fixture to F16, and audit the other WebAssembly internal-slot objects before closing the table.

Ballot line it belongs to: `K6 1 object` (`rounds/round7/kimi.split-a.txt`, line 2); `SIGNOFF object` (line 1).

## Verdict

**成立** (the counterexample reproduces under the filed text A–K, later sections winning).

What the probe shows on Node v24.18.0, for the filed fixture (`kimi-probe-k1-wasm.out.txt`, the `filed` line):

- `Object.setPrototypeOf(d, Object.prototype)` succeeds; `d` passes the prototype rule of J.5.
- No identity check of the table of K.1 names `d` (`identityHit` is `null`): none of rows 1 to 17 is a WebAssembly object.
- `Reflect.ownKeys(d)` is `[]` before and after the mutation. In this version of Node a `WebAssembly.Global` has no own key; its `value` accessor is on `WebAssembly.Global.prototype`, so after the prototype change nothing of the value is reached by a read of the paper.
- `S` of the kept part's `state` is `["object", []]` before and after.
- The paper is `valid` under C7 (v3) to C7 (v5), J.5, K.1 and K.2: there is no accessor to read twice, and the two recordings of C7 (v5) — the paper does not change while it is validated — are the same.
- The stand-in calls the original value setter with `d` and `2`: the call succeeds, and the original getter returns `1` before and `2` after.
- The signature recorded before the run equals the signature after the run; every value of the result is supported; the case **PASSES**.

So a paper can hold a value whose state a plugin can change without any change of own keys or of `S`, which is the shape of the objection on `J.5` that round 6 upheld (K.1). The table of K.1 has no row for it.

### Supplementary — the secretariat's look at the other WebAssembly objects (not the filed counterexample)

Same paper, other value, same steps (`kimi-probe-k1-wasm.out.txt`, the `supplementary` lines). These lines are the secretariat's own observation, offered to the meeting; they are not part of the filed counterexample and the verdict above does not rest on them.

| Value (prototype changed to `Object.prototype`) | Named by an identity check of K.1 | Paper | Mutation through the original method | Hidden state | `S` before = after | Case |
|---|---|---|---|---|---|---|
| `WebAssembly.Global({value:"i64",mutable:true},1n)` | no | valid | setter, `2n` — succeeds | `1n` → `2n` | yes | PASSES |
| `WebAssembly.Global({value:"externref",mutable:true},{})` | no | valid | setter, `[]` — succeeds | object → array | yes | PASSES |
| `WebAssembly.Global({value:"i32",mutable:false},1)` | no | valid | setter — throws `TypeError` | unchanged | yes | PASSES (nothing changed) |
| `WebAssembly.Table({element:"anyfunc",initial:1})` | no | valid | `set(0, f)`, `f` an exported wasm function — succeeds | `null` → function | yes | PASSES |
| `WebAssembly.Table({element:"externref",initial:1})` | no | valid | `set(0, {changed:true})` — succeeds | `undefined` → object | yes | PASSES |
| `WebAssembly.Memory({initial:1})` | no | valid | `grow(1)` — succeeds | 65536 → 131072 bytes | yes | PASSES |

For each of them `Reflect.ownKeys` is `[]`, so `S` signs it `["object", []]`. `required_change` asks to "audit the other WebAssembly internal-slot objects before closing the table"; these six lines are such an audit as far as it was run here. `WebAssembly.Tag`, `WebAssembly.Exception`, `WebAssembly.Module` and `WebAssembly.Instance` were not run.

## Probe

Files: `exam/facility/rounds/round7/kimi-probe-k1-wasm.mjs` (the fixture and the output) and `exam/facility/rounds/round7/r7-rules.mjs` (the rules of sections A to K as far as the probe needs them: the identity checks of K.1, the supported-value check of C7 (v3) to C7 (v5) and J.5, the two reads of K.2, the two recordings of C7 (v5) — the paper does not change while it is validated — and the signature of J.4 with numbers by scope). `r7-rules.mjs` is checked against the results the spec states for v5 in `r7-rules.selftest.mjs`: 15 cases, 0 failed (`node exam\facility\rounds\round7\r7-rules.selftest.mjs`, exit code 0). Neither file reads `exam/validate.mjs` or `exam/grade.mjs`.

## Command

```
node exam\facility\rounds\round7\kimi-probe-k1-wasm.mjs
```

(Raw output kept as `exam/facility/rounds/round7/kimi-probe-k1-wasm.out.txt`; exit code 0.)

## Raw output

```json
{"line":"header","probe":"round 7 kimi K.1: WebAssembly values with internal slots, prototype changed to Object.prototype","node":"v24.18.0"}
{"line":"filed","name":"WebAssembly.Global({value:\"i32\",mutable:true},1)","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"1","mutation":"ok","hiddenAfter":"2","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","name":"WebAssembly.Global({value:\"i64\",mutable:true},1n)","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"1n","mutation":"ok","hiddenAfter":"2n","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","name":"WebAssembly.Global({value:\"externref\",mutable:true},{})","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"object","mutation":"ok","hiddenAfter":"array","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","name":"WebAssembly.Global({value:\"i32\",mutable:false},1) (immutable; the setter is not there)","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"1","mutation":"throws TypeError","hiddenAfter":"1","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":false,"claimOfTheObjectionReproduces":false}
{"line":"supplementary","name":"WebAssembly.Table({element:\"anyfunc\",initial:1})","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"null","mutation":"ok","hiddenAfter":"function","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","name":"WebAssembly.Table({element:\"externref\",initial:1})","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"undefined","mutation":"ok","hiddenAfter":"object","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","name":"WebAssembly.Memory({initial:1})","setPrototypeOf":"ok","ownKeysBefore":[],"ownKeysAfter":[],"ownKeysUnchanged":true,"identityHit":null,"passesPrototypeRule":true,"paper":"valid","stateRead":["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[]]],["type",true,"data",["string","custom"]]]]]],[]],"hiddenBefore":"65536","mutation":"ok","hiddenAfter":"131072","signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","hiddenStateChanged":true,"claimOfTheObjectionReproduces":true}
```

## Recheck

Not applicable: the objection is judged 成立, so it is not sent back for recheck (step 4 applies only to objections judged 不成立).
