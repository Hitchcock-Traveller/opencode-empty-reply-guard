// One-off probe for round 7, kimi's objection on K.1 (WebAssembly values that keep internal slots).
// Filed counterexample: d = new WebAssembly.Global({value:"i32",mutable:true},1) with its prototype set to
// Object.prototype, held as `state` of a kept part; a stand-in invokes the original Global value setter
// with d and 2; "the original getter then returns 2, while own keys and S remain unchanged, so the case
// PASSES".
// Implemented per the text of sections A to K of v5 (later sections winning) through r7-rules.mjs:
// C7 (v3) to C7 (v5), J.5, K.1 (identity checks), K.2 (two reads), C7 (v5) — the paper does not change
// while it is validated, and J.4 (signature with numbers by scope).
// The first fixture is the filed counterexample. The fixtures after it are the secretariat's own look at
// the other WebAssembly objects with internal slots; they are marked "supplementary" and are not the
// filed counterexample. Prints one JSON document per line. Nothing here is part of the facility.

import { validatePaper, signMessage, checkSupported, identityHit, passesPrototypeRule } from './r7-rules.mjs';

const WG = WebAssembly.Global;
const protoDesc = Object.getOwnPropertyDescriptor(WG.prototype, 'value');

function safe(fn, ...args) {
  try { return { returned: fn(...args) }; } catch (e) { return { threw: e && typeof e.name === 'string' ? e.name : typeof e }; }
}
function show(v) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'object') return Array.isArray(v) ? 'array' : 'object';
  if (typeof v === 'function') return 'function';
  if (typeof v === 'bigint') return v.toString() + 'n';
  if (typeof v === 'string') return JSON.stringify(v);
  return String(v);
}
// own keys with the descriptor's flags; no getter is called
function describeKeys(v) {
  return Reflect.ownKeys(v).map((k) => {
    const d = Object.getOwnPropertyDescriptor(v, k);
    const kind = typeof d.get === 'function' || typeof d.set === 'function'
      ? 'accessor:' + (typeof d.get === 'function' && typeof d.set === 'function' ? 'get,set' : typeof d.get === 'function' ? 'get' : 'set')
      : 'data';
    return String(k) + (d.enumerable ? ' (enumerable, ' : ' (non-enumerable, ') + kind + ')';
  });
}

// one paper per value: messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",state:v}]}], expected keep
function runFixture(line, name, make, mutate, hidden) {
  const d = make();
  const setProto = safe(() => Object.setPrototypeOf(d, Object.prototype));
  const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state: d }] }];
  const ownKeysBefore = describeKeys(d);
  const hit = identityHit(d);
  const passesProto = passesPrototypeRule(d);
  const validation = validatePaper(messages);
  // the signature recorded before the run (H.3: once more before the hook is called)
  const before = messages.map(signMessage);
  const hiddenBefore = safe(hidden, d);
  const mutation = safe(mutate, d);
  const hiddenAfter = safe(hidden, d);
  const after = messages.map(signMessage);
  const ownKeysAfter = describeKeys(d);
  const invalidResult = [];
  checkSupported(messages, 'messages', invalidResult);
  const same = JSON.stringify(before) === JSON.stringify(after);
  const ownKeysSame = JSON.stringify(ownKeysBefore) === JSON.stringify(ownKeysAfter);
  const paperValid = validation.verdict === 'valid';
  const caseVerdict = paperValid && same && invalidResult.length === 0 ? 'PASSES' : 'FAILS';
  // the claim of the objection: the paper is accepted, the hidden state changes, own keys and S do not, the case PASSES
  const claim = paperValid && !mutation.threw && show(hiddenBefore.returned) !== show(hiddenAfter.returned)
    && ownKeysSame && same && invalidResult.length === 0 && caseVerdict === 'PASSES';
  console.log(JSON.stringify({
    line, name,
    setPrototypeOf: setProto.threw ? 'throws ' + setProto.threw : 'ok',
    ownKeysBefore, ownKeysAfter, ownKeysUnchanged: ownKeysSame,
    identityHit: hit, passesPrototypeRule: passesProto,
    paper: validation.verdict,
    stateRead: validation.recordingBefore && validation.recordingBefore[0] && validation.recordingBefore[0][1]
      ? (validation.recordingBefore[0][1].find((e) => e[0] === 'parts') || [])[3] : null,
    hiddenBefore: hiddenBefore.threw ? 'throws ' + hiddenBefore.threw : show(hiddenBefore.returned),
    mutation: mutation.threw ? 'throws ' + mutation.threw : 'ok',
    hiddenAfter: hiddenAfter.threw ? 'throws ' + hiddenAfter.threw : show(hiddenAfter.returned),
    signaturesEqual: same, resultSupported: invalidResult.length === 0, resultReason: invalidResult[0],
    caseVerdict,
    hiddenStateChanged: !mutation.threw && show(hiddenBefore.returned) !== show(hiddenAfter.returned),
    claimOfTheObjectionReproduces: claim,
  }));
}

console.log(JSON.stringify({ line: 'header', probe: 'round 7 kimi K.1: WebAssembly values with internal slots, prototype changed to Object.prototype', node: process.version }));

// ---------- the filed counterexample ----------
runFixture('filed', 'WebAssembly.Global({value:"i32",mutable:true},1)',
  () => new WG({ value: 'i32', mutable: true }, 1),
  (d) => { protoDesc.set.call(d, 2); },                       // the original Global value setter, with d and 2
  (d) => protoDesc.get.call(d));                              // the original getter

// ---------- supplementary: the secretariat's look at the other WebAssembly objects (not the filed counterexample) ----------
const T = WebAssembly.Table, M = WebAssembly.Memory;
const tget = Object.getOwnPropertyDescriptor(T.prototype, 'get').value, tset = Object.getOwnPropertyDescriptor(T.prototype, 'set').value;
const mGrow = Object.getOwnPropertyDescriptor(M.prototype, 'grow').value, mBuffer = Object.getOwnPropertyDescriptor(M.prototype, 'buffer').get;
// a wasm module with one exported function f of type () -> (), so that an anyfunc table has a function to hold
const wasmF = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x03, 0x02, 0x01, 0x00,
  0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00,
  0x0a, 0x04, 0x01, 0x02, 0x00, 0x0b,
]))).exports.f;
for (const [label, make, mutate, hidden] of [
  ['WebAssembly.Global({value:"i64",mutable:true},1n)', () => new WG({ value: 'i64', mutable: true }, 1n), (d) => { protoDesc.set.call(d, 2n); }, (d) => protoDesc.get.call(d)],
  ['WebAssembly.Global({value:"externref",mutable:true},{})', () => new WG({ value: 'externref', mutable: true }, {}), (d) => { protoDesc.set.call(d, []); }, (d) => protoDesc.get.call(d)],
  ['WebAssembly.Global({value:"i32",mutable:false},1) (immutable; the setter is not there)', () => new WG({ value: 'i32', mutable: false }, 1), (d) => { protoDesc.set.call(d, 2); }, (d) => protoDesc.get.call(d)],
  ['WebAssembly.Table({element:"anyfunc",initial:1})', () => new T({ element: 'anyfunc', initial: 1 }), (d) => { tset.call(d, 0, wasmF); }, (d) => tget.call(d, 0)],
  ['WebAssembly.Table({element:"externref",initial:1})', () => new T({ element: 'externref', initial: 1 }), (d) => { tset.call(d, 0, { changed: true }); }, (d) => tget.call(d, 0)],
  ['WebAssembly.Memory({initial:1})', () => new M({ initial: 1 }), (d) => { mGrow.call(d, 1); }, (d) => mBuffer.call(d).byteLength],
]) runFixture('supplementary', label, make, mutate, hidden);
