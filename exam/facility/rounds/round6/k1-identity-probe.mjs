// One-off probe for the amendment K.1 of v5 (round 6: kimi / J.5, disguised Map).
// Questions:
//  (1) For built-in values whose prototype was changed to Object.prototype — so that
//      they pass the prototype rule of C7 (v3) / J.5 — does the prototype-independent
//      check of node:util `types` still say true, and does the primordial brand call
//      of the kind still go through?
//  (2) What does the rule proposed in K.1 (prototype rule AND no identity check hit)
//      do to a paper that holds each value, compared with the rule of v4?
//  (3) Kimi's counterexample: admitted under v4, INVALID under K.1; the pair U11.
// Prints one JSON document per line. Nothing here is part of the facility.

import { types } from 'node:util';
import { createSecretKey, webcrypto } from 'node:crypto';
import { serialize } from 'node:v8';

const O = Object.prototype;
const allPredicates = Object.keys(types).filter((k) => /^is[A-Z]/.test(k)).sort();

// the identity checks K.1 names, as predicates of `types`
const K1 = [
  'isProxy',
  'isMap', 'isSet', 'isWeakMap', 'isWeakSet', 'isMapIterator', 'isSetIterator',
  'isDate', 'isRegExp', 'isPromise',
  'isTypedArray', 'isArrayBufferView', 'isAnyArrayBuffer', 'isArrayBuffer', 'isSharedArrayBuffer', 'isDataView',
  'isInt8Array', 'isUint8Array', 'isUint8ClampedArray', 'isInt16Array', 'isUint16Array', 'isInt32Array', 'isUint32Array',
  'isFloat16Array', 'isFloat32Array', 'isFloat64Array', 'isBigInt64Array', 'isBigUint64Array',
  'isBoxedPrimitive', 'isNumberObject', 'isStringObject', 'isBooleanObject', 'isSymbolObject', 'isBigIntObject',
  'isNativeError', 'isModuleNamespaceObject', 'isArgumentsObject', 'isGeneratorObject', 'isKeyObject', 'isCryptoKey',
];

function run(fn) {
  try {
    const r = fn();
    return { returned: r === undefined ? 'undefined' : typeof r === 'object' ? (r === null ? 'null' : 'object') : String(r) };
  } catch (e) {
    return { threw: e && typeof e.name === 'string' ? e.name : typeof e };
  }
}

// the two kinds `types` has no predicate for: primordial brand calls
function isWeakRef(v) { try { WeakRef.prototype.deref.call(v); return true; } catch (e) { return false; } }
function isFinalizationRegistry(v) { try { FinalizationRegistry.prototype.unregister.call(v, {}); return true; } catch (e) { return false; } }

function identityHit(v) {
  for (const n of K1) if (types[n](v) === true) return n;
  if (isWeakRef(v)) return 'WeakRef (WeakRef.prototype.deref)';
  if (isFinalizationRegistry(v)) return 'FinalizationRegistry (FinalizationRegistry.prototype.unregister)';
  return null;
}

// the prototype rule of C7 (v3) / J.5 alone
function passesPrototypeRule(v) {
  if (Array.isArray(v)) return Object.getPrototypeOf(v) === Array.prototype;
  const p = Object.getPrototypeOf(v);
  return p === O || p === null;
}

// the validator's check of C7 (v4) / J.5 as far as these fixtures need it;
// withIdentity=false is the rule of v4, true the rule proposed in K.1
function checkSupported(v, path, invalid, withIdentity) {
  const t = typeof v;
  if (v === null) return;
  if (t === 'undefined' || t === 'boolean' || t === 'number' || t === 'bigint' || t === 'string') return;
  if (t === 'symbol') { invalid.push(path + ': symbol value'); return; }
  if (t === 'function') { invalid.push(path + ': function'); return; }
  if (types.isProxy(v)) { invalid.push(path + ': proxy'); return; }
  if (withIdentity) {
    const hit = identityHit(v);
    if (hit) { invalid.push(path + ': identity check ' + hit); return; }
  }
  if (Array.isArray(v)) {
    if (Object.getPrototypeOf(v) !== Array.prototype) { invalid.push(path + ': array prototype'); return; }
  } else {
    const p = Object.getPrototypeOf(v);
    if (p !== O && p !== null) { invalid.push(path + ': object prototype'); return; }
  }
  for (const k of Reflect.ownKeys(v)) {
    if (typeof k !== 'string') { invalid.push(path + ': symbol key ' + String(k)); continue; }
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d) continue;
    if ('get' in d || 'set' in d) {
      if (typeof d.get !== 'function' && typeof d.set !== 'function') { invalid.push(path + '.' + k + ': accessor with neither getter nor setter'); continue; }
      if (typeof d.get === 'function') {
        let r;
        try { r = d.get.call(v); } catch (e) { invalid.push(path + '.' + k + ': getter threw ' + (e && e.name)); continue; }
        checkSupported(r, path + '.' + k, invalid, withIdentity);
      }
    } else {
      checkSupported(d.value, path + '.' + k, invalid, withIdentity);
    }
  }
}

// one paper per value: messages=[{info:{...},parts:[{id:"p",type:"custom",state:v}]}]
function paperVerdicts(v) {
  const paper = () => [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state: v }] }];
  const out = {};
  for (const withIdentity of [false, true]) {
    const invalid = [];
    checkSupported(paper(), 'messages', invalid, withIdentity);
    out[withIdentity ? 'ruleOfK1' : 'ruleOfV4'] = invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0];
  }
  return out;
}

const getter = (obj, key) => Object.getOwnPropertyDescriptor(obj, key).get;
const brand = {
  map: (v) => Map.prototype.has.call(v, 'x'),
  set: (v) => Set.prototype.has.call(v, 1),
  weakmap: (v) => WeakMap.prototype.has.call(v, O),
  weakset: (v) => WeakSet.prototype.has.call(v, O),
  mapiterator: (v) => Object.getPrototypeOf(new Map().entries()).next.call(v).done,
  setiterator: (v) => Object.getPrototypeOf(new Set().values()).next.call(v).done,
  date: (v) => Date.prototype.getTime.call(v),
  regexp: (v) => getter(RegExp.prototype, 'source').call(v),
  promise: (v) => { Promise.prototype.then.call(v); return 'no throw'; },
  typedarray: (v) => getter(Object.getPrototypeOf(Uint8Array.prototype), 'length').call(v),
  arraybuffer: (v) => getter(ArrayBuffer.prototype, 'byteLength').call(v),
  sharedarraybuffer: (v) => getter(SharedArrayBuffer.prototype, 'byteLength').call(v),
  dataview: (v) => getter(DataView.prototype, 'byteLength').call(v),
  number: (v) => Number.prototype.valueOf.call(v),
  string: (v) => String.prototype.valueOf.call(v),
  boolean: (v) => Boolean.prototype.valueOf.call(v),
  symbol: (v) => Symbol.prototype.valueOf.call(v),
  bigint: (v) => BigInt.prototype.valueOf.call(v),
  weakref: (v) => { WeakRef.prototype.deref.call(v); return 'no throw'; },
  finalizationregistry: (v) => FinalizationRegistry.prototype.unregister.call(v, {}),
  generatorobject: (v) => Object.getPrototypeOf((function* () {})()).next.call(v).value,
  error: (v) => types.isNativeError(v),
  arguments: (v) => types.isArgumentsObject(v),
  namespace: (v) => types.isModuleNamespaceObject(v),
  keyobject: (v) => types.isKeyObject(v),
  cryptokey: (v) => types.isCryptoKey(v),
};

class WithPrivateField { #x = 1; read() { return this.#x; } bump() { this.#x++; } }

// [name, value, brand key, disguise?]
const rows = [
  ['control: plain object {}', {}, null, false],
  ['control: object with prototype null', Object.create(null), null, false],
  ['control: array []', [], null, false],
  ['Map new Map([["x",1]])', new Map([['x', 1]]), 'map', true],
  ['Set new Set([1])', new Set([1]), 'set', true],
  ['WeakMap new WeakMap()', new WeakMap(), 'weakmap', true],
  ['WeakSet new WeakSet()', new WeakSet(), 'weakset', true],
  ['Map iterator new Map([["x",1]]).entries()', new Map([['x', 1]]).entries(), 'mapiterator', true],
  ['Set iterator new Set([1]).values()', new Set([1]).values(), 'setiterator', true],
  ['Date new Date(0)', new Date(0), 'date', true],
  ['RegExp /ab/g', /ab/g, 'regexp', true],
  ['Promise new Promise(() => {})', new Promise(() => {}), 'promise', true],
  ['Uint8Array new Uint8Array([1,2])', new Uint8Array([1, 2]), 'typedarray', true],
  ['Float64Array new Float64Array(0)', new Float64Array(0), 'typedarray', true],
  ['ArrayBuffer new ArrayBuffer(8)', new ArrayBuffer(8), 'arraybuffer', true],
  ['SharedArrayBuffer new SharedArrayBuffer(8)', new SharedArrayBuffer(8), 'sharedarraybuffer', true],
  ['DataView new DataView(new ArrayBuffer(8))', new DataView(new ArrayBuffer(8)), 'dataview', true],
  ['boxed number new Number(1)', new Number(1), 'number', true],
  ['boxed string new String("ab")', new String('ab'), 'string', true],
  ['boxed boolean new Boolean(true)', new Boolean(true), 'boolean', true],
  ['boxed symbol Object(Symbol("s"))', Object(Symbol('s')), 'symbol', true],
  ['boxed bigint Object(1n)', Object(1n), 'bigint', true],
  ['Error new TypeError("m")', new TypeError('m'), 'error', true],
  ['WeakRef new WeakRef({})', new WeakRef({}), 'weakref', true],
  ['FinalizationRegistry new FinalizationRegistry(() => {})', new FinalizationRegistry(() => {}), 'finalizationregistry', true],
  ['generator object (function*(){yield 1})()', (function* () { yield 1; })(), 'generatorobject', true],
  ['arguments object of (1, 2), strict as every module is', (function () { return arguments; })(1, 2), 'arguments', true],
  ['KeyObject createSecretKey(Buffer.from("k"))', createSecretKey(Buffer.from('k')), 'keyobject', true],
  ['CryptoKey webcrypto.subtle.importKey(raw AES-GCM)', await webcrypto.subtle.importKey('raw', new Uint8Array(16), 'AES-GCM', false, ['encrypt']), 'cryptokey', true],
  ['class instance with a private field, new WithPrivateField()', new WithPrivateField(), null, true],
];

console.log(JSON.stringify({ line: 'header', probe: 'K.1 identity checks on values whose prototype is Object.prototype', node: process.version, typesPredicates: allPredicates }));

for (const [name, v, brandKey, disguise] of rows) {
  const sp = disguise ? run(() => Object.setPrototypeOf(v, O)) : { returned: 'undefined' };
  const typesTrue = [];
  for (const n of allPredicates) {
    const r = run(() => types[n](v));
    if (r.returned === 'true') typesTrue.push(n);
    else if (r.threw) typesTrue.push(n + ' (throws ' + r.threw + ')');
  }
  console.log(JSON.stringify({
    line: 'fixture',
    name,
    setPrototypeOf: sp.threw ? 'threw ' + sp.threw : disguise ? 'done' : 'not attempted',
    passesPrototypeRule: passesPrototypeRule(v),
    ownKeys: Reflect.ownKeys(v).map(String),
    toStringTag: Object.prototype.toString.call(v),
    typesTrue,
    brandCall: brandKey === null ? null : run(() => brand[brandKey](v)),
    v8Serialize: run(() => serialize(v)),
    paper: paperVerdicts(v),
  }));
}

// a module namespace object: prototype null from the start; Object.setPrototypeOf throws
const ns = await import('data:text/javascript,export {}');
console.log(JSON.stringify({
  line: 'fixture',
  name: 'module namespace object of an empty module',
  setPrototypeOf: (() => { const r = run(() => Object.setPrototypeOf(ns, O)); return r.threw ? 'threw ' + r.threw : 'done'; })(),
  passesPrototypeRule: passesPrototypeRule(ns),
  ownKeys: Reflect.ownKeys(ns).map(String),
  toStringTag: Object.prototype.toString.call(ns),
  typesTrue: allPredicates.filter((n) => run(() => types[n](ns)).returned === 'true'),
  brandCall: run(() => brand.namespace(ns)),
  v8Serialize: run(() => serialize(ns)),
  paper: paperVerdicts(ns),
}));

// (3) Kimi's counterexample, verbatim
const d = new Map([['x', 1]]);
Object.setPrototypeOf(d, Object.prototype);
const kimi = () => [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state: d }] }];
const verdict = (withIdentity) => { const invalid = []; checkSupported(kimi(), 'messages', invalid, withIdentity); return invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0]; };
const stateOf = (m) => ({ mapGet: Map.prototype.get.call(m[0].parts[0].state, 'x'), ownKeys: Reflect.ownKeys(m[0].parts[0].state).map(String), identityHit: identityHit(m[0].parts[0].state) });
const paper = kimi();
const before = stateOf(paper);
Map.prototype.set.call(paper[0].parts[0].state, 'x', 2);
const after = stateOf(paper);
console.log(JSON.stringify({
  line: 'kimi',
  paperRuleOfV4: verdict(false),
  paperRuleOfK1: verdict(true),
  pairU11: { before, after, sameOwnKeys: JSON.stringify(before.ownKeys) === JSON.stringify(after.ownKeys), entryChanged: before.mapGet !== after.mapGet },
}));
