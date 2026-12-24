// Self-test of r7-rules.mjs against the results the spec states for v5
// (K.1 Examples, K.2 Examples (2) and (3), F20). Prints one JSON document per line.
// Nothing here is part of the facility.

import { validatePaper, signMessage, identityHit } from './r7-rules.mjs';

const msg = (part) => [{ info: { id: 'a', role: 'assistant' }, parts: [part] }];

const cases = [
  // [name, expected verdict under v5, build]
  ['K.1 (1) Kimi\'s counterexample: Map with prototype Object.prototype', 'INVALID', () => { const d = new Map([['x', 1]]); Object.setPrototypeOf(d, Object.prototype); return msg({ id: 'p', type: 'custom', state: d }); }],
  ['K.1 (3) ordinary object {x:1}', 'valid', () => msg({ id: 'p', type: 'custom', state: { x: 1 } })],
  ['K.1 (3) object whose prototype is null', 'valid', () => msg({ id: 'p', type: 'custom', state: Object.setPrototypeOf({ x: 1 }, null) })],
  ['K.1 row 4: Date with prototype Object.prototype', 'INVALID', () => { const d = new Date(); Object.setPrototypeOf(d, Object.prototype); return msg({ id: 'p', type: 'custom', state: d }); }],
  ['K.1 row 16: WeakRef with prototype Object.prototype', 'INVALID', () => { const d = new WeakRef({}); Object.setPrototypeOf(d, Object.prototype); return msg({ id: 'p', type: 'custom', state: d }); }],
  ['K.1 row 17: FinalizationRegistry with prototype Object.prototype', 'INVALID', () => { const d = new FinalizationRegistry(() => {}); Object.setPrototypeOf(d, Object.prototype); return msg({ id: 'p', type: 'custom', state: d }); }],
  ['K.2 (1) DeepSeek\'s counterexample: n:1, get x(){return this.n++}', 'INVALID', () => msg({ id: 'p', type: 'custom', n: 1, get x() { return this.n++; } })],
  ['K.2 (2) stable: get x(){return 1}', 'valid', () => msg({ id: 'p', type: 'custom', get x() { return 1; } })],
  ['K.2 (2) another, equal object on every read: get x(){return [1]}', 'valid', () => msg({ id: 'p', type: 'custom', get x() { return [1]; } })],
  ['K.2 (2) throws a new TypeError("boom") on every read', 'valid', () => msg({ id: 'p', type: 'custom', get x() { throw new TypeError('boom'); } })],
  ['K.2 (2) setter and no getter', 'valid', () => msg({ id: 'p', type: 'custom', set x(v) {} })],
  ['K.2 (3) returns on the first read, throws on the second', 'INVALID', () => { let i = 0; return msg({ id: 'p', type: 'custom', get x() { if (i++ === 0) return 1; throw new TypeError('later'); } }); }],
  ['K.2 (3) throws on the first read, returns on the second', 'INVALID', () => { let i = 0; return msg({ id: 'p', type: 'custom', get x() { if (i++ === 0) throw new TypeError('first'); return 1; } }); }],
  ['K.2 (3) throws with another message on the second read', 'INVALID', () => { let i = 0; return msg({ id: 'p', type: 'custom', get x() { throw new TypeError('read ' + i++); } }); }],
  ['K.2 residual / F20: z:0, get a(){this.z++; return 1}', 'INVALID', () => msg({ id: 'p', type: 'custom', z: 0, get a() { this.z++; return 1; } })],
];

console.log(JSON.stringify({ line: 'header', probe: 'self-test of r7-rules.mjs against the stated results of v5', node: process.version }));
let failed = 0;
for (const [name, expected, build] of cases) {
  const r = validatePaper(build());
  const got = r.verdict === 'valid' ? 'valid' : 'INVALID';
  const ok = got === expected;
  if (!ok) failed++;
  console.log(JSON.stringify({ line: 'case', name, expected, got, ok, reason: r.verdict === 'valid' ? undefined : r.verdict.slice(10) }));
}
// a disguised Map is named by isMap
{
  const d = new Map([['x', 1]]); Object.setPrototypeOf(d, Object.prototype);
  console.log(JSON.stringify({ line: 'identity', value: 'Map with prototype Object.prototype', hit: identityHit(d) }));
  console.log(JSON.stringify({ line: 'identity', value: 'ordinary object', hit: identityHit({ x: 1 }) }));
}
console.log(JSON.stringify({ line: 'summary', cases: cases.length, failed }));
process.exit(failed === 0 ? 0 : 1);
