// One-off probe for round 7, minimax's vote `object` on K.6 item 1. Filed reason (verbatim,
// `rounds/round7/minimax.split-a-chunk1.txt`, lines 1-3):
//   "The added table is not exhaustive for the class used to justify the additions. For example, a
//    `WebAssembly.Memory`, `WebAssembly.Table`, or `WebAssembly.Global` can have its prototype set to
//    `Object.prototype`, is named by no listed predicate, and can still be changed through its prototype
//    methods while its own keys and signature remain unchanged. Add brand checks and fixtures for these
//    and audit other internal-slot host objects."
// Implemented per the text of sections A to K (later sections winning) through r7-rules.mjs.
// Prints one JSON document per line. Nothing here is part of the facility.

import { validatePaper, signMessage, checkSupported, identityHit, passesPrototypeRule } from './r7-rules.mjs';

const P = (ctor, name) => Object.getOwnPropertyDescriptor(ctor.prototype, name);
const GlobalValue = P(WebAssembly.Global, 'value'), TableGet = P(WebAssembly.Table, 'get').value, TableSet = P(WebAssembly.Table, 'set').value;
const MemoryGrow = P(WebAssembly.Memory, 'grow').value, MemoryBuffer = P(WebAssembly.Memory, 'buffer').get;
// a wasm module with one exported function f of type () -> (), for the anyfunc table
const wasmF = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x03, 0x02, 0x01, 0x00, 0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00, 0x0a, 0x04, 0x01, 0x02, 0x00, 0x0b,
]))).exports.f;

function show(v) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'object') return Array.isArray(v) ? 'array' : 'object';
  if (typeof v === 'function') return 'function';
  if (typeof v === 'bigint') return v.toString() + 'n';
  return String(v);
}
function ownKeys(v) { return Reflect.ownKeys(v).map(String); }

// the paper of the reason: the value as `state` of a kept part, its prototype set to Object.prototype
function run(name, make, mutateThroughPrototypeMethod, hidden) {
  const d = make();
  Object.setPrototypeOf(d, Object.prototype);
  const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state: d }] }];
  const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];
  const hit = identityHit(d);
  const keysBefore = ownKeys(d);
  const validation = validatePaper(messages);
  const before = messages.map(signMessage);
  const hiddenBefore = hidden(d);
  let mutation;
  try { mutateThroughPrototypeMethod(d); mutation = 'ok'; } catch (e) { mutation = 'throws ' + e.name; }
  const hiddenAfter = hidden(d);
  const after = messages.map(signMessage);
  const keysAfter = ownKeys(d);
  const invalidResult = [];
  checkSupported(messages, 'messages', invalidResult);
  const same = JSON.stringify(before) === JSON.stringify(after);
  const paperValid = validation.verdict === 'valid';
  const caseVerdict = paperValid && same && invalidResult.length === 0 ? 'PASSES' : 'FAILS';
  console.log(JSON.stringify({
    line: 'value', value: name,
    prototypeIsObjectPrototype: Object.getPrototypeOf(d) === Object.prototype, passesPrototypeRule: passesPrototypeRule(d),
    namedByAnIdentityCheckOfK1: hit, ownKeysBefore: keysBefore, ownKeysAfter: keysAfter,
    ownKeysUnchanged: JSON.stringify(keysBefore) === JSON.stringify(keysAfter),
    paper: validation.verdict, paperReasons: validation.reasons, expected,
    mutationThroughAPrototypeMethod: mutation, hiddenBefore: show(hiddenBefore), hiddenAfter: show(hiddenAfter),
    signaturesEqual: same, resultSupported: invalidResult.length === 0, caseVerdict,
    claimOfTheVoteReproduces: paperValid && hit === null && mutation === 'ok' && show(hiddenBefore) !== show(hiddenAfter)
      && JSON.stringify(keysBefore) === JSON.stringify(keysAfter) && same && invalidResult.length === 0 && caseVerdict === 'PASSES',
  }));
}

console.log(JSON.stringify({ line: 'header', probe: 'round 7 minimax K.6 item 1: WebAssembly.Memory, WebAssembly.Table, WebAssembly.Global with prototype Object.prototype', node: process.version }));
run('WebAssembly.Global({value:"i32",mutable:true},1)', () => new WebAssembly.Global({ value: 'i32', mutable: true }, 1), (d) => { GlobalValue.set.call(d, 2); }, (d) => GlobalValue.get.call(d));
run('WebAssembly.Table({element:"anyfunc",initial:1})', () => new WebAssembly.Table({ element: 'anyfunc', initial: 1 }), (d) => { TableSet.call(d, 0, wasmF); }, (d) => TableGet.call(d, 0));
run('WebAssembly.Table({element:"externref",initial:1})', () => new WebAssembly.Table({ element: 'externref', initial: 1 }), (d) => { TableSet.call(d, 0, 'changed'); }, (d) => TableGet.call(d, 0));
run('WebAssembly.Memory({initial:1})', () => new WebAssembly.Memory({ initial: 1 }), (d) => { MemoryGrow.call(d, 1); }, (d) => MemoryBuffer.call(d).byteLength);
