// One-off probe for round 7, minimax's vote `object` on I.6 item 2 (B9 and the reference implementation's
// chosen mutation). Filed reason (verbatim, `rounds/round7/minimax.ballot-I6-chunk1.txt`):
//   "B9 makes validity depend on the reference implementation's chosen mutation, although A6 permits any
//    in-place method. For [p,q,r] with index 1 non-writable but configurable, removing p by splice or
//    overwrite-and-shorten changes index 0 before failing at index 1, but a plugin can first make index 1
//    writable with defineProperty and then remove p successfully. The reference would report a non-atomic
//    failure and invalidate a case for which a conforming plugin can produce [q,r]."
// Implemented per the text of sections A to K (later sections winning): A6 (v3) on how a plugin may remove
// an element; B9 and its paragraph "How the grader finds it" (the reference implementation records the value
// signature of each own property of the array before each required mutation it attempts, and compares after
// an exception); I.6 item 2; J.4 for the signature and the comparison of a `keep` entry.
// Prints one JSON document per line. Nothing here is part of the facility.

import { S, signMessage, checkSupported, validatePaper } from './r7-rules.mjs';

// the fixture: messages = [p, q, r], p an empty assistant message (R1 removes it)
function build(index, attributes) {
  const p = { info: { id: 'p', role: 'assistant' }, parts: [] };
  const q = { info: { id: 'q', role: 'user' }, parts: [{ id: 'q1', type: 'text', text: 'hello' }] };
  const r = { info: { id: 'r', role: 'assistant' }, parts: [{ id: 'r1', type: 'text', text: 'hi' }] };
  const messages = [p, q, r];
  if (index !== undefined) Object.defineProperty(messages, index, { value: messages[index], ...attributes });
  return messages;
}

// B9, "How the grader finds it": the value signature of each own property of the array — its length, each
// index, each other own key
function ownPropertySignatures(arr) {
  const out = { length: S(arr.length) };
  for (const k of Reflect.ownKeys(arr)) out[String(k)] = S(arr[k]);
  return out;
}
function firstDifference(before, after) {
  for (const k of Object.keys(before)) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) return k;
  return null;
}

// one attempt of a required mutation (R1: remove p at index 0) on a fresh fixture
function attempt(label, makeFixture, method) {
  const messages = makeFixture();
  const recordedBefore = messages.slice(1).map(signMessage); // canonical of the case: keep q, keep r
  const validation = validatePaper(messages);
  const before = ownPropertySignatures(messages);
  let name = null;
  try { method(messages); } catch (e) { name = e && typeof e.name === 'string' ? e.name : typeof e; }
  const after = ownPropertySignatures(messages);
  const changed = JSON.stringify(before) !== JSON.stringify(after);
  const nonAtomic = name !== null && changed;
  let passes = null, matchesCanonical = null, ids;
  if (name === null) {
    ids = messages.map((m) => m.info.id);
    const actual = messages.map(signMessage);
    matchesCanonical = actual.length === recordedBefore.length
      && actual.every((s, i) => JSON.stringify(s) === JSON.stringify(recordedBefore[i]));
    const invalidResult = [];
    checkSupported(messages, 'messages', invalidResult);
    passes = matchesCanonical && invalidResult.length === 0 && validation.verdict === 'valid';
  }
  console.log(JSON.stringify({
    line: 'attempt', fixture: label, method: method.name,
    paperBeforeTheAttempt: validation.verdict,
    exception: name, arrayChanged: changed, firstDifference: firstDifference(before, after),
    arrayAfter: messages.map((m) => m.info.id),
    nonAtomicFailure: nonAtomic,
    caseByB9: nonAtomic ? 'INVALID (exit code 3; the plugin under test is not run)' : name === null ? (passes ? 'PASSES' : 'FAILS') : 'atomic failure: the fallback of A6 applies',
    result: ids, matchesCanonical, resultSupportedAndPasses: passes,
  }));
}

// the ways of removing an element that A6 (v3) names; a module is in strict mode, so a write to a non-writable index throws
function splice(messages) { messages.splice(0, 1); }
function overwriteAndShorten(messages) { messages[0] = messages[1]; messages[1] = messages[2]; messages.length = 2; }
// the plugin of the objection: first make index 1 writable, then remove p
function definePropertyThenSplice(messages) { Object.defineProperty(messages, 1, { writable: true }); messages.splice(0, 1); }
function definePropertyThenOverwrite(messages) { Object.defineProperty(messages, 1, { writable: true }); overwriteAndShorten(messages); }

console.log(JSON.stringify({ line: 'header', probe: 'round 7 minimax I.6 item 2: B9 and the chosen mutation; [p,q,r] with index 1 non-writable but configurable', node: process.version }));

// ---------- controls: the results the spec states ----------
attempt('control F13: index 2 non-writable and non-configurable', () => build(2, { writable: false, configurable: false }), splice);
attempt('control F13: frozen array', () => Object.freeze(build()), splice);
attempt('control: ordinary writable array', () => build(), splice);

// ---------- the filed fixture ----------
const filed = () => build(1, { writable: false, configurable: true });
attempt('filed: index 1 non-writable, configurable', filed, splice);
attempt('filed: index 1 non-writable, configurable', filed, overwriteAndShorten);
attempt('filed: index 1 non-writable, configurable', filed, definePropertyThenSplice);
attempt('filed: index 1 non-writable, configurable', filed, definePropertyThenOverwrite);

// ---------- supplementary: what the two handed-in reference implementations report on the filed fixture ----------
for (const member of ['kimi', 'deepseek']) {
  try {
    const oracle = await import(new URL('../../../oracles/' + member + '/index.mjs', import.meta.url).href);
    const messages = filed();
    let threw = null, returned;
    try { returned = oracle.default(messages); } catch (e) { threw = e && e.name; }
    console.log(JSON.stringify({
      line: 'supplementary', referenceImplementation: 'exam/oracles/' + member + '/index.mjs (handed in for round 7)',
      exception: threw, arrayAfter: messages.map((m) => m.info && m.info.id),
      nonAtomicFailures: Array.isArray(oracle.nonAtomicFailures) ? oracle.nonAtomicFailures.map((f) => ({ array: f.array, index: f.index, name: f.name })) : String(oracle.nonAtomicFailures),
      index1After: Object.getOwnPropertyDescriptor(messages, 1) ? { writable: Object.getOwnPropertyDescriptor(messages, 1).writable, configurable: Object.getOwnPropertyDescriptor(messages, 1).configurable } : null,
    }));
  } catch (e) {
    console.log(JSON.stringify({ line: 'supplementary', referenceImplementation: member, error: String(e && e.message) }));
  }
}
