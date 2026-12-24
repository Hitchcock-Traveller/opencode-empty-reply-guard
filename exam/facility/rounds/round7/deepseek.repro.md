# Round 7 reproduction — deepseek, objection on K.6.5

## Objection (verbatim from `rounds/round7/deepseek.objections.json`)

- clause: `K.6.5`
- reason: K.1 explicitly leaves class instances with private fields supported. A private field is mutable internal state that no signature records, so a kept part can be changed with no signature difference.
- counterexample: JS module paper: class C { #x=0; constructor(){ Object.defineProperty(this,'x',{get:()=>{this.#x++; return 1;}}); } }; const state=new C(); Object.setPrototypeOf(state,Object.prototype); messages=[{info:{id:'a',role:'assistant'},parts:[{id:'p',type:'custom',state}]}]; expected=[{id:'a',action:'keep',sent_parts:['p']}]. Plugin reads messages[0].parts[0].state.x. The paper passes C7(v5) and K.2; signatures before and after are equal; the case PASSES although the kept part's private state changed.
- required_change: Reject instances of classes with private fields as supported values. Require that every object in a module paper is created by an object literal or Object.create(Object.prototype/null) and never by a class constructor, enforced by checking the module source for class declarations and new expressions.

Ballot line it belongs to: `K6 5 object` (`rounds/round7/deepseek.split-a.txt`, lines 10-12); `SIGNOFF object` (line 1).

## Verdict

**成立** (the counterexample reproduces under the filed text A–K, later sections winning).

What the probe shows on Node v24.18.0 (`deepseek-probe-k6-5.out.txt`, the `filed` line):

- `state` has one own key, `x`: a non-enumerable, non-configurable accessor with a getter and no setter. Its prototype is `Object.prototype`, so it passes the prototype rule of J.5. No identity check of the table of K.1 names it (`identityHit` is `null`).
- Under K.2 the validator reads `x` twice; both reads return `1`, so the outcomes are the same. The two recordings of C7 (v5) — the paper does not change while it is validated — are the same. The paper is `valid`; there is no reason against it.
- `S` of the message is the same before the run and after it: the entry for `x` reads `["number","1"]` each time.
- The private field `#x` changes at every read of `x`: `0` after construction, `4` after the validation (one recording before it, two reads, one recording after), `5` after the signature recorded before the run, `6` after the plugin's read.
- The plugin of the objection reads `messages[0].parts[0].state.x` and does nothing else. Every value of the result is supported; the signature recorded before the run equals the signature after the run; the case **PASSES**. The private state of the kept part changed.

So the filed counterexample does what it says. Two things are recorded beside the verdict, as facts of the text and not as a judgement of the secretariat:

1. The spec says so itself. The last paragraph of K.1 (*What this item does not close*) states that such an instance "is still a supported value under this item" and that "No check is proposed for it"; K.6 item 5 says the same and asks round 7 "to accept the limit, or to ask for such a rule". The objection is the answer that asks for a rule.
2. The change in this fixture is made by a read of an accessor, as in the second residual of the Limit (v5). There the changed value (`z`) is one the signature reads, so the two recordings of C7 (v5) find it; here the changed value is a private field, which no signature can read (I.4), so nothing finds it.

### Supplementary — what the checks named in K.1 and K.6 item 4 say about such a value

`identityHit` is `null` and `serialize` of `node:v8` returns for the value (`deepseek-probe-k6-5.out.txt`, the `supplementary` line). So neither the table of K.1 nor the check K.6 item 4 did not take names an instance of a class with a private field. This is an observation; what rule, if any, to write is for the meeting.

## Probe

Files: `exam/facility/rounds/round7/deepseek-probe-k6-5.mjs` (the fixture and the output) and `exam/facility/rounds/round7/r7-rules.mjs` (the rules of sections A to K as far as the probe needs them; see `kimi.repro.md`). The class is the filed one with one method added by which the probe reads the private field; the method is on `C.prototype`, which the instance no longer has after its prototype was changed. `r7-rules.mjs` is checked against the results the spec states for v5 in `r7-rules.selftest.mjs`: 15 cases, 0 failed (`node exam\facility\rounds\round7\r7-rules.selftest.mjs`, exit code 0). Neither file reads `exam/validate.mjs` or `exam/grade.mjs`.

## Command

```
node exam\facility\rounds\round7\deepseek-probe-k6-5.mjs
```

(Raw output kept as `exam/facility/rounds/round7/deepseek-probe-k6-5.out.txt`; exit code 0.)

## Raw output

```json
{"line":"header","probe":"round 7 deepseek K.6.5: instance of a class with a private field, prototype changed to Object.prototype","node":"v24.18.0"}
{"line":"filed","ownKeysOfState":["x (non-enumerable, non-configurable, accessor:get)"],"SOfState":["object",[["x",false,"accessor:get",["number","1"]]]],"identityHit":null,"passesPrototypeRule":true,"paper":"valid","paperReasons":[],"twoRecordingsOfTheValidationEqual":true,"expected":[{"id":"a","action":"keep","sent_parts":["p"]}],"privateAfterConstruction":0,"privateBeforeValidation":0,"privateAfterValidation":4,"privateBeforeRun":5,"privateAfterRun":6,"signatureBeforeRun":["object",[["info",true,"data",["object",[["id",true,"data",["string","a"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[["x",false,"accessor:get",["number","1"]]]]],["type",true,"data",["string","custom"]]]]]],[]]]]],"signatureAfterRun":["object",[["info",true,"data",["object",[["id",true,"data",["string","a"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[[true,"data",["object",[["id",true,"data",["string","p"]],["state",true,"data",["object",[["x",false,"accessor:get",["number","1"]]]]],["type",true,"data",["string","custom"]]]]]],[]]]]],"signaturesEqual":true,"resultSupported":true,"caseVerdict":"PASSES","privateStateChangedByThePlugin":true,"claimOfTheObjectionReproduces":true}
{"line":"supplementary","identityHit":null,"serializeOfNodeV8":"returns","note":"neither the table of K.1 nor serialize of node:v8 names an instance of a class with a private field"}
```

## Recheck

Not applicable: the objection is judged 成立, so it is not sent back for recheck (step 4 applies only to objections judged 不成立).
