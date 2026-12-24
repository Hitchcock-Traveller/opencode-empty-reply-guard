// One-off probe for the amendment K.2 of v5 (round 6: deepseek / J.6.11, unstable accessor).
// Question: what does the rule proposed in K.2 give — every accessor with a getter is read
// twice in a row while the paper is validated, and the paper is INVALID when the two reads
// do not give the same value signature or throw with the same name and message — compared
// with one read, which is what the rule of v4 does?
// The signature used to compare two reads is the one of H.3 / I.4 rule 6 as far as these
// fixtures need it (no scope numbers). Prints one JSON document per line.
// Nothing here is part of the facility.

const msg = (part) => [{ info: { id: 'a', role: 'assistant' }, parts: [part] }];

function S(v, seen = []) {
  if (v === null) return ['null'];
  const t = typeof v;
  if (t === 'string' || t === 'boolean' || t === 'undefined') return [t, v];
  if (t === 'number') return ['number', Number.isNaN(v) ? 'NaN' : Object.is(v, -0) ? '-0' : String(v)];
  if (t === 'bigint') return ['bigint', String(v)];
  if (t === 'symbol' || t === 'function') return [t];
  if (seen.includes(v)) return ['cycle'];
  seen.push(v);
  try {
    const keys = Reflect.ownKeys(v).filter((k) => typeof k === 'string').sort();
    const entries = keys.map((k) => {
      const d = Object.getOwnPropertyDescriptor(v, k);
      const isAccessor = 'get' in d || 'set' in d;
      let read;
      try { read = ['value', S(isAccessor && typeof d.get === 'function' ? d.get.call(v) : d.value, seen)]; }
      catch (e) { read = ['throws', e.name, e.message]; }
      return [k, !!d.enumerable, isAccessor ? 'accessor' : 'data', read];
    });
    return [Array.isArray(v) ? 'array' : 'object', entries];
  } finally { seen.pop(); }
}

// the outcome of one read: its value signature, or the name and message of what it threw
function read(holder, getter) {
  try { const value = getter.call(holder); return { kind: 'value', sig: S(value), value }; }
  catch (e) { return { kind: 'throws', name: e.name, message: e.message }; }
}
function sameRead(a, b) {
  if (a.kind !== b.kind) return false;
  return a.kind === 'value' ? JSON.stringify(a.sig) === JSON.stringify(b.sig) : a.name === b.name && a.message === b.message;
}

// the validator's check of C7 (v4) / J.5 as far as these fixtures need it;
// twice=false reads each getter once (the rule of v4), twice=true as K.2 proposes
let reads;
function check(v, path, invalid, twice) {
  const t = typeof v;
  if (v === null || ['undefined', 'boolean', 'number', 'bigint', 'string'].includes(t)) return;
  if (t === 'symbol') { invalid.push(path + ': symbol value'); return; }
  if (t === 'function') { invalid.push(path + ': function'); return; }
  const p = Object.getPrototypeOf(v);
  if (Array.isArray(v) ? p !== Array.prototype : (p !== Object.prototype && p !== null)) { invalid.push(path + ': prototype'); return; }
  for (const k of Reflect.ownKeys(v)) {
    if (typeof k !== 'string') { invalid.push(path + ': symbol key'); continue; }
    const d = Object.getOwnPropertyDescriptor(v, k);
    if ('get' in d || 'set' in d) {
      if (typeof d.get !== 'function' && typeof d.set !== 'function') { invalid.push(path + '.' + k + ': accessor with neither getter nor setter'); continue; }
      if (typeof d.get !== 'function') continue; // a setter-only accessor is not read
      const first = (reads++, read(v, d.get));
      if (!twice) {
        if (first.kind === 'value') check(first.value, path + '.' + k, invalid, false);
        continue;
      }
      const second = (reads++, read(v, d.get));
      if (!sameRead(first, second)) { invalid.push(path + '.' + k + ': accessor is not stable (first ' + JSON.stringify(first.kind === 'value' ? first.sig : first) + ', second ' + JSON.stringify(second.kind === 'value' ? second.sig : second) + ')'); continue; }
      for (const r of [first, second]) if (r.kind === 'value') check(r.value, path + '.' + k, invalid, true);
    } else {
      check(d.value, path + '.' + k, invalid, twice);
    }
  }
}

function verdict(build, twice) {
  reads = 0;
  const part = build();
  const invalid = [];
  check(msg(part), 'messages', invalid, twice);
  return { verdict: invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0], getterReads: reads, nAfter: typeof part.n === 'number' ? part.n : undefined };
}

const fixtures = [
  ['deepseek counterexample: n:1, get x(){return this.n++}', () => ({ id: 'p', type: 'custom', n: 1, get x() { return this.n++; } })],
  ['stable getter: get x(){return 1}', () => ({ id: 'p', type: 'custom', get x() { return 1; } })],
  ['stable in value, another object on every read: get x(){return [1]}', () => ({ id: 'p', type: 'custom', get x() { return [1]; } })],
  ['throws a new error of the same kind on every read: get x(){throw new TypeError("boom")}', () => ({ id: 'p', type: 'custom', get x() { throw new TypeError('boom'); } })],
  ['F7 shape: non-enumerable getter type that throws', () => { const p = { id: 'p' }; Object.defineProperty(p, 'type', { enumerable: false, get() { throw new TypeError('cannot read type'); } }); return p; }],
  ['setter only: set x(v){}', () => ({ id: 'p', type: 'custom', set x(v) {} })],
  ['returns on the first read, throws on the second', () => { let i = 0; return { id: 'p', type: 'custom', get x() { if (i++ === 0) return 1; throw new TypeError('later'); } }; }],
  ['throws on the first read, returns on the second', () => { let i = 0; return { id: 'p', type: 'custom', get x() { if (i++ === 0) throw new TypeError('first'); return 1; } }; }],
  ['throws with another message on the second read', () => { let i = 0; return { id: 'p', type: 'custom', get x() { throw new TypeError('read ' + i++); } }; }],
  ['getter that returns 1 on every read and changes a sibling property when read: n:0, get x(){this.n++; return 1}', () => ({ id: 'p', type: 'custom', n: 0, get x() { this.n++; return 1; } })],
  ['unstable getter below the part: state:{get x(){return ++c}}', () => { let c = 0; return { id: 'p', type: 'custom', state: { get x() { return ++c; } } }; }],
  ['unstable getter on the message root: get tag(){return ++c}', () => { let c = 0; const m = { info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom' }], get tag() { return ++c; } }; return { __root: m }; }],
  ['unstable getter on a slot of parts', () => { let c = 0; return { __slot: () => ++c }; }],
];

console.log(JSON.stringify({ line: 'header', probe: 'K.2 every accessor read twice while the paper is validated', node: process.version }));
for (const [name, build] of fixtures) {
  const special = name.includes('message root') || name.includes('slot of parts');
  const run = (twice) => {
    reads = 0;
    const invalid = [];
    if (name.includes('message root')) check([build().__root], 'messages', invalid, twice);
    else if (name.includes('slot of parts')) {
      const arr = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom' }] }];
      const g = build().__slot;
      Object.defineProperty(arr[0].parts, '0', { enumerable: true, configurable: true, get: g });
      check(arr, 'messages', invalid, twice);
    } else return verdict(build, twice);
    return { verdict: invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0], getterReads: reads };
  };
  console.log(JSON.stringify({ line: 'fixture', name, oneRead_ruleOfV4: run(false), twoReads_ruleOfK2: run(true), special: special ? 'yes' : undefined }));
}

// the second residual of the Limit (v5): a getter that gives the same value on every read
// and changes another value of the paper when it is read. Validation as K.2 proposes, then
// the signature of the message before and after a plugin that changes nothing.
{
  const m = { info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', z: 0, get a() { this.z++; return 1; } }] };
  const invalid = [];
  check([m], 'messages', invalid, true);
  const zAfterValidation = m.parts[0].z;
  const before = S(m);
  const zAfterSignatureBefore = m.parts[0].z;
  const after = S(m);
  console.log(JSON.stringify({
    line: 'residual',
    paper: invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0],
    readsAlike: 'the getter returns 1 on every read',
    zAfterValidation: zAfterValidation,
    zAfterSignatureBefore,
    zAfterSignatureAfter: m.parts[0].z,
    noOpPlugin: JSON.stringify(before) === JSON.stringify(after) ? 'PASSES' : 'FAILS',
    sameSignature: JSON.stringify(before) === JSON.stringify(after),
  }));
}

// the wider rule that K.6 item 8 names and does not adopt: S of the case before the validation
// and again after it; INVALID when the two differ
{
  const m = { info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', z: 0, get a() { this.z++; return 1; } }] };
  const beforeValidation = S(m);
  const invalid = [];
  check([m], 'messages', invalid, true);
  const afterValidation = S(m);
  console.log(JSON.stringify({
    line: 'widerRule',
    ruleOfK2: invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0],
    widerRule: JSON.stringify(beforeValidation) === JSON.stringify(afterValidation) ? 'valid' : 'INVALID',
  }));
}
