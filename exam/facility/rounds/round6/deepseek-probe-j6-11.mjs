// One-off probe for round 6 objection deepseek / J.6.11 (unstable accessor).
// Implements C7 (v4) supported-value check and the J.4 (v4) value signature
// as far as the fixture needs, following spec.md A-J (later section wins).

import { types } from 'node:util';

function isIndexKey(k) {
  if (typeof k !== 'string') return false;
  if (!/^(0|[1-9][0-9]*)$/.test(k)) return false;
  const n = Number(k);
  return n >= 0 && n <= 4294967294;
}

// ---------- C7 (v4) / J.5 supported-value check ----------
function checkSupported(v, path, invalid) {
  const t = typeof v;
  if (v === null) return;
  if (t === 'undefined' || t === 'boolean' || t === 'number' || t === 'bigint' || t === 'string') return;
  if (t === 'symbol') { invalid.push(path + ': symbol value'); return; }
  if (t === 'function') { invalid.push(path + ': function'); return; }
  if (types.isProxy(v)) { invalid.push(path + ': proxy'); return; }
  if (Array.isArray(v)) {
    if (Object.getPrototypeOf(v) !== Array.prototype) { invalid.push(path + ': array prototype'); return; }
  } else {
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) { invalid.push(path + ': object prototype'); return; }
  }
  for (const k of Reflect.ownKeys(v)) {
    if (typeof k !== 'string') { invalid.push(path + ': symbol key ' + String(k)); continue; }
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d) continue;
    if ('get' in d || 'set' in d) {
      const hasGet = typeof d.get === 'function';
      const hasSet = typeof d.set === 'function';
      if (!hasGet && !hasSet) { invalid.push(path + '.' + k + ': accessor with neither getter nor setter'); continue; }
      if (hasGet) {
        let r;
        try { r = v[k]; } catch (e) { invalid.push(path + '.' + k + ': getter threw ' + (e && e.name)); continue; }
        checkSupported(r, path + '.' + k, invalid);
      }
    } else {
      checkSupported(d.value, path + '.' + k, invalid);
    }
  }
}

// ---------- J.4 (v4) value signature ----------
function kindOf(d) {
  if (!d) return 'unknown';
  if ('get' in d || 'set' in d) {
    const g = typeof d.get === 'function';
    const s = typeof d.set === 'function';
    if (g && s) return 'accessor:get,set';
    if (g) return 'accessor:get';
    if (s) return 'accessor:set';
    return 'unknown';
  }
  return 'data';
}

function readProp(holder, key, d, seen, scope) {
  let val;
  try {
    if (d && ('get' in d || 'set' in d)) {
      if (typeof d.get !== 'function') return ['throws', 'TypeError', 'no getter'];
      const g = d.get;
      val = g.call(holder);
    } else {
      val = d ? d.value : undefined;
    }
  } catch (e) {
    const name = (e && typeof e.name === 'string') ? e.name : typeof e;
    const msg = (e && typeof e.message === 'string') ? e.message : '';
    return ['throws', name, msg];
  }
  return sign(val, seen, scope);
}

function sign(v, seen, scope) {
  const t = typeof v;
  if (v === null) return ['null'];
  if (t === 'string') return ['string', v];
  if (t === 'boolean') return ['boolean', v];
  if (t === 'undefined') return ['undefined'];
  if (t === 'number') {
    if (Number.isNaN(v)) return ['number', 'NaN'];
    if (Object.is(v, -0)) return ['number', '-0'];
    return ['number', String(v)];
  }
  if (t === 'bigint') return ['bigint', String(v)];
  if (t === 'function') return ['function'];
  if (t === 'symbol') return ['symbol'];
  if (seen.includes(v)) return ['cycle', seen.indexOf(v)];
  if (scope.has(v)) return ['shared', scope.get(v)];
  scope.set(v, scope.size);
  seen.push(v);
  try {
    if (Array.isArray(v)) {
      const n = v.length;
      const items = [];
      for (let i = 0; i < n; i++) {
        if (!Object.prototype.hasOwnProperty.call(v, String(i))) items.push(['hole']);
        else {
          const d = Object.getOwnPropertyDescriptor(v, String(i));
          items.push([!!d.enumerable, kindOf(d), readProp(v, String(i), d, seen, scope)]);
        }
      }
      const rest = [];
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== 'string' || k === 'length' || isIndexKey(k)) continue;
        const d = Object.getOwnPropertyDescriptor(v, k);
        rest.push([k, !!d.enumerable, kindOf(d), readProp(v, k, d, seen, scope)]);
      }
      rest.sort(cmpEntry);
      return ['array', n, items, rest];
    }
    const entries = [];
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string') continue;
      const d = Object.getOwnPropertyDescriptor(v, k);
      entries.push([k, !!d.enumerable, kindOf(d), readProp(v, k, d, seen, scope)]);
    }
    entries.sort(cmpEntry);
    return ['object', entries];
  } finally {
    seen.pop();
  }
}
function cmpEntry(a, b) {
  if (a[0] < b[0]) return -1;
  if (a[0] > b[0]) return 1;
  return 0;
}

// signature of the message root with one scope per part element (J.4)
function signMessage(msg) {
  const seen = [];
  const scope = new Map();
  // This fixture's part is a plain data slot in a plain array; signing the root
  // in one root scope and each parts element in its own fresh scope:
  function walk(v) {
    const t = typeof v;
    if (v === null || t !== 'object') return sign(v, seen, scope);
    if (seen.includes(v)) return ['cycle', seen.indexOf(v)];
    if (scope.has(v)) return ['shared', scope.get(v)];
    scope.set(v, scope.size);
    seen.push(v);
    try {
      if (Array.isArray(v)) {
        const n = v.length;
        const items = [];
        for (let i = 0; i < n; i++) {
          if (!Object.prototype.hasOwnProperty.call(v, String(i))) {
            items.push(['hole']);
            continue;
          }
          const d = Object.getOwnPropertyDescriptor(v, String(i));
          if (v === msg.parts) {
            const el = d.value;
            const elSeen = [];
            const elScope = new Map();
            items.push([!!d.enumerable, kindOf(d), sign(el, elSeen, elScope)]);
          } else {
            items.push([!!d.enumerable, kindOf(d), readProp(v, String(i), d, seen, scope)]);
          }
        }
        const rest = [];
        for (const k of Reflect.ownKeys(v)) {
          if (typeof k !== 'string' || k === 'length' || isIndexKey(k)) continue;
          const d = Object.getOwnPropertyDescriptor(v, k);
          rest.push([k, !!d.enumerable, kindOf(d), readProp(v, k, d, seen, scope)]);
        }
        rest.sort(cmpEntry);
        return ['array', n, items, rest];
      }
      const entries = [];
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== 'string') continue;
        const d = Object.getOwnPropertyDescriptor(v, k);
        entries.push([k, !!d.enumerable, kindOf(d), readProp(v, k, d, seen, scope)]);
      }
      entries.sort(cmpEntry);
      return ['object', entries];
    } finally {
      seen.pop();
    }
  }
  // make parts array be signed in root scope
  return walk(msg);
}

// ---------- the fixture of deepseek / J.6.11 ----------
const p = {
  id: 'p',
  type: 'custom',
  n: 1,
  get x() { return this.n++; },
};
const messages = [{
  info: { id: 'a', role: 'assistant' },
  parts: [p],
}];
const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];
const reads = [];
const origGetter = Object.getOwnPropertyDescriptor(p, 'x').get;
Object.defineProperty(p, 'x', {
  enumerable: true,
  configurable: true,
  get() { const val = this.n++; reads.push(val); return val; },
});

const invalidPaper = [];
checkSupported(messages, 'messages', invalidPaper);
const admitted = invalidPaper.length === 0;
const nAfterValidation = p.n;

const Sbefore = signMessage(messages[0]);
const nAfterRecord = p.n;

// the correct no-op plugin under test
const plugin = async ({}, { messages: m }) => { return undefined; };
await plugin({}, { messages });
const nAfterPlugin = p.n;
const retainedPartUnchanged = (messages[0].parts[0] === p) && (p.id === 'p') && (p.type === 'custom');

const invalidResult = [];
checkSupported(messages, 'messages', invalidResult);
const resultSupported = invalidResult.length === 0;
const Safter = signMessage(messages[0]);
const nAfterResult = p.n;

const sigsEqual = JSON.stringify(Sbefore) === JSON.stringify(Safter);
const casePasses = admitted && resultSupported && sigsEqual;

function xReadOf(sig) {
  // find entry 'x' under part object and return its read value
  function find(node) {
    if (!Array.isArray(node)) return null;
    if (node[0] === 'object') {
      for (const e of node[1]) {
        if (e[0] === 'x') return e[3];
        const f = find(e[3]);
        if (f !== null) return f;
      }
    }
    if (node[0] === 'array') {
      for (const it of node[2]) {
        const f = find(it[it.length - 1]);
        if (f !== null) return f;
      }
    }
    return null;
  }
  return find(sig);
}

const out = {
  probe: 'deepseek J.6.11 unstable accessor',
  paperAdmitted: admitted,
  paperInvalidReasons: invalidPaper,
  getterReadsInOrder: reads,
  nAfterValidation, // validator read the accessor once while checking supported values
  Sbefore,
  nAfterRecord,
  noOpPluginRan: true,
  retainedPartUnchanged,
  nAfterPlugin,
  Safter,
  nAfterResult,
  xReadBefore: xReadOf(Sbefore),
  xReadAfter: xReadOf(Safter),
  resultSupported,
  signaturesEqual: sigsEqual,
  caseVerdictForCorrectNoOpPlugin: casePasses ? 'PASS' : 'FAIL',
  objectionHolds: admitted && resultSupported && !sigsEqual,
};
console.log(JSON.stringify(out, null, 2));
