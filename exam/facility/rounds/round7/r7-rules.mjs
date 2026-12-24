// One-off helper for the round 7 probes (objections of kimi and deepseek against section K of v5).
// The rules of sections A to K as far as these probes need them, later sections winning:
//   - K.1: the identity checks (the table of 17 rows), made before the prototype is read;
//   - C7 (v3) / J.5 / C7 (v5): the supported-value check;
//   - K.2: every accessor with a getter is read twice; the paper is INVALID when the outcomes differ;
//   - C7 (v5) — the paper does not change while it is validated: S of every message recorded before
//     the validation and again after it;
//   - J.4: the value signature with numbers counted by scope (rule 4b).
// Nothing here is part of the facility. The facility's own files are not read.

import { types } from 'node:util';

const O = Object.prototype;

// ---------- K.1: the identity checks ----------
// A value is named by a row when one of the row's checks returns true for it (rows 1 to 15), or
// when the primordial call of the row does not throw (rows 16 and 17).
const K1_PREDICATES = [
  'isProxy',                                                                             // row 1
  'isMap', 'isSet', 'isWeakMap', 'isWeakSet',                                             // row 2
  'isMapIterator', 'isSetIterator',                                                      // row 3
  'isDate',                                                                              // row 4
  'isRegExp',                                                                            // row 5
  'isPromise',                                                                           // row 6
  'isTypedArray', 'isInt8Array', 'isUint8Array', 'isUint8ClampedArray', 'isInt16Array',
  'isUint16Array', 'isInt32Array', 'isUint32Array', 'isFloat16Array', 'isFloat32Array',
  'isFloat64Array', 'isBigInt64Array', 'isBigUint64Array',                               // row 7
  'isAnyArrayBuffer', 'isArrayBuffer', 'isSharedArrayBuffer',                            // row 8
  'isArrayBufferView', 'isDataView',                                                     // row 9
  'isBoxedPrimitive', 'isNumberObject', 'isStringObject', 'isBooleanObject', 'isSymbolObject',
  'isBigIntObject',                                                                      // row 10
  'isNativeError',                                                                       // row 11
  'isModuleNamespaceObject',                                                             // row 12
  'isGeneratorObject',                                                                   // row 13
  'isArgumentsObject',                                                                   // row 14
  'isKeyObject', 'isCryptoKey',                                                          // row 15
];
function isWeakRef(v) { try { WeakRef.prototype.deref.call(v); return true; } catch (e) { return false; } }               // row 16
function isFinalizationRegistry(v) { try { FinalizationRegistry.prototype.unregister.call(v, {}); return true; } catch (e) { return false; } } // row 17

// the name of the check that names the value, or null; a check that throws counts as one that names
function identityHit(v) {
  for (const n of K1_PREDICATES) {
    let r;
    try { r = types[n](v); } catch (e) { return n + ' (throws ' + (e && e.name) + ')'; }
    if (r === true) return n;
  }
  let weakRef;
  try { weakRef = isWeakRef(v); } catch (e) { weakRef = 'throws'; }
  if (weakRef === true) return 'WeakRef (WeakRef.prototype.deref)';
  if (weakRef === 'throws') return 'WeakRef (WeakRef.prototype.deref throws)';
  let fin;
  try { fin = isFinalizationRegistry(v); } catch (e) { fin = 'throws'; }
  if (fin === true) return 'FinalizationRegistry (FinalizationRegistry.prototype.unregister)';
  if (fin === 'throws') return 'FinalizationRegistry (FinalizationRegistry.prototype.unregister throws)';
  return null;
}

// the prototype rule of J.5
function passesPrototypeRule(v) {
  if (Array.isArray(v)) return Object.getPrototypeOf(v) === Array.prototype;
  const p = Object.getPrototypeOf(v);
  return p === O || p === null;
}

// ---------- H.3 / I.4 / J.4: the value signature ----------
function isIndexKey(k) {
  if (typeof k !== 'string') return false;
  if (!/^(0|[1-9][0-9]*)$/.test(k)) return false;
  const n = Number(k);
  return n >= 0 && n <= 4294967294;
}

// S of a value that is its own root (rule 6 of H.3, rules 4b, 5, 6, 7 of J.4); one scope.
// Seen is the list of objects on the path (rule 4, a cycle); scope numbers the objects signed in full.
function S(v, seen = [], scope = new Map()) {
  const t = typeof v;
  if (v === null) return ['null'];
  if (t === 'undefined') return ['undefined']; // rule 1: `undefined` → ["undefined"]
  if (t === 'string' || t === 'boolean') return [t, v];
  if (t === 'number') return ['number', Number.isNaN(v) ? 'NaN' : Object.is(v, -0) ? '-0' : String(v)];
  if (t === 'bigint') return ['bigint', String(v)];
  if (t === 'function' || t === 'symbol') return [t];
  // rule 4 (v3): a cycle; rule 4b (v4): a repeated object of the scope
  if (seen.includes(v)) return ['cycle', seen.indexOf(v)];
  if (scope.has(v)) return ['shared', scope.get(v)];
  scope.set(v, scope.size);
  seen.push(v);
  try {
    let keys;
    try { keys = Reflect.ownKeys(v); } catch (e) { return ['throws'].concat(thrownOf(e)); } // rule 7
    // own keys: string keys sorted by code unit, then symbol keys by String(symbol)
    const strKeys = keys.filter((k) => typeof k === 'string');
    const symKeys = keys.filter((k) => typeof k === 'symbol').map((k) => String(k)).sort();
    if (Array.isArray(v)) {
      const n = v.length;
      const items = [];
      for (let i = 0; i < n; i++) {
        const k = String(i);
        if (!Object.prototype.hasOwnProperty.call(v, k)) { items.push(['hole']); continue; }
        items.push(entry(v, k, seen, scope));
      }
      const rest = [];
      for (const k of strKeys) {
        if (k === 'length' || isIndexKey(k)) continue;
        rest.push(entry(v, k, seen, scope));
      }
      rest.sort(cmpEntry);
      for (const k of symKeys) rest.push(entry(v, k, seen, scope));
      return ['array', n, items, rest];
    }
    const entries = [];
    for (const k of strKeys) entries.push(entry(v, k, seen, scope));
    entries.sort(cmpEntry);
    for (const k of symKeys) entries.push(entry(v, k, seen, scope));
    return ['object', entries];
  } finally {
    seen.pop();
  }
}

function thrownOf(e) {
  const name = e !== null && typeof e === 'object' && typeof e.name === 'string' ? e.name : typeof e;
  const message = e !== null && typeof e === 'object' && typeof e.message === 'string' ? e.message : '';
  return [name, message];
}

function kindOf(d) {
  if (!d) return 'unknown';
  const g = typeof d.get === 'function';
  const s = typeof d.set === 'function';
  if (g && s) return 'accessor:get,set';
  if (g) return 'accessor:get';
  if (s) return 'accessor:set';
  if ('get' in d || 'set' in d) return 'accessor'; // neither a getter nor a setter: rule 6 (v4) names no kind; such a paper is INVALID (J.5)
  return 'data';
}

function entry(holder, key, seen, scope) {
  let d;
  try { d = Object.getOwnPropertyDescriptor(holder, key); } catch (e) { return [key, false, 'unknown', ['throws'].concat(thrownOf(e))]; } // rule 7
  if (!d) return [key, false, 'unknown', ['throws', 'TypeError', 'descriptor']];
  let read;
  if ('get' in d || 'set' in d) {
    // an accessor: read through its getter when it has one; a setter and no getter reads `undefined`
    if (typeof d.get === 'function') {
      try { read = S(d.get.call(holder), seen, scope); }
      catch (e) { read = ['throws'].concat(thrownOf(e)); } // rule 6
    } else {
      read = S(undefined);
    }
  } else {
    read = S(d.value, seen, scope);
  }
  return [key, !!d.enumerable, kindOf(d), read];
}

function cmpEntry(a, b) {
  if (a[0] < b[0]) return -1;
  if (a[0] > b[0]) return 1;
  return 0;
}

// S of a message: the message is the root. One scope for the root and everything reached from it
// without passing through an element of its `parts` array; one scope for each own element of that array.
export function signMessage(msg) {
  try { return signRoot(msg); } catch (e) { return ['throws'].concat(thrownOf(e)); }
}

function signRoot(msg) {
  const t = typeof msg;
  if (msg === null || t !== 'object') return S(msg);
  const seen = [];
  const rootScope = new Map();
  if (seen.includes(msg)) return ['cycle', seen.indexOf(msg)];
  if (rootScope.has(msg)) return ['shared', rootScope.get(msg)];
  rootScope.set(msg, rootScope.size);
  seen.push(msg);
  try {
    let keys;
    try { keys = Reflect.ownKeys(msg); } catch (e) { return ['throws'].concat(thrownOf(e)); }
    if (Array.isArray(msg)) return S(msg, [], new Map());
    const entries = [];
    for (const k of keys) {
      if (typeof k !== 'string') continue;
      const d = (() => { try { return Object.getOwnPropertyDescriptor(msg, k); } catch (e) { return undefined; } })();
      if (msg !== null && k === 'parts' && d && typeof d.get !== 'function' && Array.isArray(d.value)) {
        // the `parts` array is signed in the scope of the root; each own element in a scope of its own
        const arr = d.value;
        const n = arr.length;
        const items = [];
        for (let i = 0; i < n; i++) {
          const key = String(i);
          if (!Object.prototype.hasOwnProperty.call(arr, key)) { items.push(['hole']); continue; }
          let del;
          try { del = Object.getOwnPropertyDescriptor(arr, key); } catch (e) { del = undefined; }
          if (!del) { items.push([!!del.enumerable, 'unknown', ['throws', 'TypeError', 'descriptor']]); continue; }
          // the element is signed as the first object of a scope of its own
          let read;
          try {
            const val = typeof del.get === 'function' ? del.get.call(arr) : del.value;
            if (val !== null && typeof val === 'object' && !Array.isArray(val)) read = SElement(val);
            else read = S(val, [], new Map());
          } catch (e) { read = ['throws'].concat(thrownOf(e)); }
          items.push([!!del.enumerable, kindOf(del), read]);
        }
        const rest = [];
        for (const rk of keysOf(arr)) {
          if (typeof rk !== 'string' || rk === 'length' || isIndexKey(rk)) continue;
          rest.push(entry(arr, rk, seen, rootScope));
        }
        rest.sort(cmpEntry);
        rootScope.set(arr, rootScope.size);
        entries.push([k, !!d.enumerable, kindOf(d), ['array', n, items, rest]]);
        continue;
      }
      entries.push(entry(msg, k, seen, rootScope));
    }
    entries.sort(cmpEntry);
    return ['object', entries];
  } finally {
    seen.pop();
  }
}

function keysOf(v) { try { return Reflect.ownKeys(v); } catch (e) { return []; } }

// S of an element of `parts` with the element as the first object of its own scope
function SElement(el) {
  const seen = [];
  const scope = new Map();
  return S(el, seen, scope);
}

// ---------- K.2: one read of an accessor ----------
// The outcome of a read: the value signature of what the getter returned (the returned value signed as
// its own root), or the name and the message of what it threw, taken as rule 6 takes them.
export function readAccessor(holder, getter) {
  try {
    const value = getter.call(holder);
    return { kind: 'value', sig: S(value), value };
  } catch (e) {
    const [name, message] = thrownOf(e);
    return { kind: 'throws', name, message };
  }
}
function sameOutcome(a, b) {
  if (a.kind !== b.kind) return false;
  return a.kind === 'value' ? JSON.stringify(a.sig) === JSON.stringify(b.sig) : a.name === b.name && a.message === b.message;
}
function showOutcome(a) { return a.kind === 'value' ? 'value ' + JSON.stringify(a.sig) : 'throws ' + a.name + ': ' + a.message; }

// ---------- C7 (v3) to C7 (v5), J.5, K.1, K.2: the supported-value check of a paper ----------
export function checkSupported(v, path, invalid) {
  const t = typeof v;
  if (v === null) return;
  if (t === 'undefined' || t === 'boolean' || t === 'number' || t === 'bigint' || t === 'string') return;
  if (t === 'symbol') { invalid.push(path + ': symbol value (J.1)'); return; }
  if (t === 'function') { invalid.push(path + ': function'); return; }
  // every check of the table is made before the prototype is read (K.1)
  const hit = identityHit(v);
  if (hit) { invalid.push(path + ': identity check names it — ' + hit); return; }
  if (!passesPrototypeRule(v)) { invalid.push(path + ': prototype is not ' + (Array.isArray(v) ? 'Array.prototype' : 'Object.prototype or null')); return; }
  for (const k of keysOf(v)) {
    if (typeof k !== 'string') { invalid.push(path + ': symbol key ' + String(k) + ' (J.1)'); continue; }
    const d = (() => { try { return Object.getOwnPropertyDescriptor(v, k); } catch (e) { return undefined; } })();
    if (!d) continue;
    if (typeof d.get === 'function' || typeof d.set === 'function' || 'get' in d || 'set' in d) {
      // J.5: an accessor property with neither a getter nor a setter is not a supported value
      if (typeof d.get !== 'function' && typeof d.set !== 'function') { invalid.push(path + '.' + k + ': accessor with neither a getter nor a setter (J.5)'); continue; }
      if (typeof d.get !== 'function') continue; // a setter and no getter: not read (K.2, K.6 item 12)
      const first = readAccessor(v, d.get);
      const second = readAccessor(v, d.get);
      if (!sameOutcome(first, second)) {
        invalid.push(path + '.' + k + ': the two reads differ (first ' + showOutcome(first) + ', second ' + showOutcome(second) + ')');
        continue;
      }
      if (first.kind === 'throws') continue; // it threw the same way twice: nothing to check the supported value of
      for (const r of [first, second]) checkSupported(r.value, path + '.' + k, invalid);
    } else {
      checkSupported(d.value, path + '.' + k, invalid);
    }
  }
}

// ---------- the validation of a paper under v5 ----------
// Returns what the validator would report. `verdict` is 'valid' or 'INVALID: <first reason>'.
export function validatePaper(messages) {
  const recordingBefore = messages.map(signMessage);
  const invalid = [];
  checkSupported(messages, 'messages', invalid);
  let recordingAfter;
  let secondThrew = null;
  try { recordingAfter = messages.map(signMessage); } catch (e) { secondThrew = e && e.name; recordingAfter = null; }
  let verdict = invalid.length === 0 ? 'valid' : 'INVALID: ' + invalid[0];
  let firstDifference = null;
  if (verdict === 'valid') {
    if (secondThrew) { verdict = 'INVALID: the second recording threw ' + secondThrew; }
    else {
      const a = JSON.stringify(recordingBefore), b = JSON.stringify(recordingAfter);
      if (a !== b) {
        verdict = 'INVALID: the two recordings differ (C7 (v5) — the paper does not change while it is validated)';
        firstDifference = firstDiff(recordingBefore, recordingAfter);
      }
    }
  }
  return { verdict, reasons: invalid, recordingBefore, recordingAfter, firstDifference };
}

function firstDiff(a, b, path = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return { path, before: a, after: b };
    for (let i = 0; i < a.length; i++) {
      const d = firstDiff(a[i], b[i], path + '[' + i + ']');
      if (d) return d;
    }
  }
  return { path, before: a, after: b };
}

export { S, identityHit, passesPrototypeRule };
