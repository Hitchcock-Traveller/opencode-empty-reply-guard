// One-off probe for round 6 objection kimi / J.5 (disguised Map).
// Implements C7 (v4) supported-value check and the J.4 (v4) value signature
// as far as the fixture needs, following spec.md A-J (later section wins).

import { types } from 'node:util';

const inSeen = new Set(); // path set for rule 4 (cycle)
const scopes = new Map(); // object -> scope number in current scope (rule 4b)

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
  const keys = Reflect.ownKeys(v);
  for (const k of keys) {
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
          items.push(itemEntry(v, String(i), d, seen, scope));
        }
      }
      const rest = [];
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== 'string') continue;
        if (k === 'length' || isIndexKey(k)) continue;
        rest.push(entry(v, k, Object.getOwnPropertyDescriptor(v, k), seen, scope));
      }
      rest.sort(cmpEntry);
      return ['array', n, items, rest];
    }
    const entries = [];
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string') continue;
      entries.push(entry(v, k, Object.getOwnPropertyDescriptor(v, k), seen, scope));
    }
    entries.sort(cmpEntry);
    return ['object', entries];
  } finally {
    seen.pop();
  }
}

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
      val = d.get.call(holder);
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

function entry(holder, key, d, seen, scope) {
  if (!d) return [key, false, 'unknown', ['throws', 'TypeError', 'descriptor']];
  return [key, !!d.enumerable, kindOf(d), readProp(holder, key, d, seen, scope)];
}
function itemEntry(holder, key, d, seen, scope) {
  return entry(holder, key, d, seen, scope);
}
function cmpEntry(a, b) {
  if (a[0] < b[0]) return -1;
  if (a[0] > b[0]) return 1;
  return 0;
}

// signature of the message root, with one scope per part element (J.4)
function signMessage(msg) {
  const seen = [];
  const rootScope = new Map();
  // root + everything not through parts share rootScope; each parts element its own scope.
  // For this fixture parts is a plain array on the root; sign rootScope part first then each element.
  // Implement: sign root with parts array items skipped? Simpler faithful approach:
  // sign message in root scope where parts array itself is in root scope, and each element in its own scope.
  return signRoot(msg);
}

function signRoot(msg) {
  const seen = [];
  const rootScope = new Map();
  function signWithPartsScopes(v) {
    // like sign(), but when visiting the root's own 'parts' array, sign its elements in fresh scopes
    const t = typeof v;
    if (v === null || t !== 'object') return sign(v, seen, rootScope);
    if (seen.includes(v)) return ['cycle', seen.indexOf(v)];
    if (rootScope.has(v)) return ['shared', rootScope.get(v)];
    rootScope.set(v, rootScope.size);
    seen.push(v);
    try {
      if (Array.isArray(v)) {
        const n = v.length;
        const items = [];
        for (let i = 0; i < n; i++) {
          if (!Object.prototype.hasOwnProperty.call(v, String(i))) items.push(['hole']);
          else {
            const d = Object.getOwnPropertyDescriptor(v, String(i));
            items.push(itemEntry(v, String(i), d, seen, rootScope));
          }
        }
        const rest = [];
        for (const k of Reflect.ownKeys(v)) {
          if (typeof k !== 'string' || k === 'length' || isIndexKey(k)) continue;
          rest.push(entry(v, k, Object.getOwnPropertyDescriptor(v, k), seen, rootScope));
        }
        rest.sort(cmpEntry);
        return ['array', n, items, rest];
      }
      const entries = [];
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== 'string') continue;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (v === msg && k === 'parts') {
          // entry for parts is signed in root scope; its elements get their own scopes
          const partsVal = d && !('get' in d || 'set' in d) ? d.value : undefined;
          const kind = kindOf(d);
          let items, rest, n, elScopes = [];
          if (Array.isArray(partsVal)) {
            n = partsVal.length;
            items = [];
            for (let i = 0; i < n; i++) {
              if (!Object.prototype.hasOwnProperty.call(partsVal, String(i))) items.push(['hole']);
              else {
                const del = Object.getOwnPropertyDescriptor(partsVal, String(i));
                const el = partsVal[i];
                if (el !== null && typeof el === 'object') {
                  if (seen.includes(el)) items.push(itemEntry(partsVal, String(i), del, seen, rootScope));
                  else {
                    const elSeen = [];
                    const elScope = new Map();
                    // item entry's kind/enumerable from partsVal slot, read from element's own value in new scope
                    let read;
                    try {
                      const val = ('get' in del || 'set' in del) ? (typeof del.get === 'function' ? del.get.call(partsVal) : undefined) : del.value;
                      read = sign(val, elSeen, elScope);
                    } catch (e) {
                      const nm = (e && typeof e.name === 'string') ? e.name : typeof e;
                      const ms = (e && typeof e.message === 'string') ? e.message : '';
                      read = ['throws', nm, ms];
                    }
                    items.push([del.enumerable, kindOf(del), read]);
                  }
                } else {
                  items.push(itemEntry(partsVal, String(i), del, seen, rootScope));
                }
              }
            }
            rest = [];
            for (const rk of Reflect.ownKeys(partsVal)) {
              if (typeof rk !== 'string' || rk === 'length' || isIndexKey(rk)) continue;
              rest.push(entry(partsVal, rk, Object.getOwnPropertyDescriptor(partsVal, rk), seen, rootScope));
            }
            rest.sort(cmpEntry);
            // record parts array itself in rootScope to match numbering
            rootScope.set(partsVal, rootScope.size);
          }
          const read = n === undefined ? readProp(v, k, d, seen, rootScope) : ['array', n, items, rest];
          entries.push([k, !!d.enumerable, kind, read]);
          continue;
        }
        entries.push(entry(v, k, d, seen, rootScope));
      }
      entries.sort(cmpEntry);
      return ['object', entries];
    } finally {
      seen.pop();
    }
  }
  return signWithPartsScopes(msg);
}

// ---------- the fixture of kimi / J.5 ----------
const d = new Map([['x', 1]]);
Object.setPrototypeOf(d, Object.prototype);
const messages = [{
  info: { id: 'a', role: 'assistant' },
  parts: [{ id: 'p', type: 'custom', state: d }],
}];
const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];

const invalidPaper = [];
checkSupported(messages, 'messages', invalidPaper);
const admitted = invalidPaper.length === 0;

const ownKeys = Reflect.ownKeys(d).map(String);
const protoIsObjectProto = Object.getPrototypeOf(d) === Object.prototype;
const toStringCall = Object.prototype.toString.call(d);
const mapBrand = (() => { try { return Map.prototype.has.call(d, 'x'); } catch (e) { return 'throws ' + e.name; } })();

const Sbefore = signMessage(messages[0]);
const getBefore = Map.prototype.get.call(d, 'x');
const hasBefore = Map.prototype.has.call(d, 'x');

// the stand-in of the objection: mutate the Map entries through the primordial methods
Map.prototype.set.call(messages[0].parts[0].state, 'x', 2);

const invalidResult = [];
checkSupported(messages, 'messages', invalidResult);
const resultSupported = invalidResult.length === 0;
const Safter = signMessage(messages[0]);
const getAfter = Map.prototype.get.call(d, 'x');
const hasAfter = Map.prototype.has.call(d, 'x');
const ownKeysAfter = Reflect.ownKeys(d).map(String);

const sigsEqual = JSON.stringify(Sbefore) === JSON.stringify(Safter);
const casePasses = admitted && resultSupported && sigsEqual;

const out = {
  probe: 'kimi J.5 disguised Map',
  paperAdmitted: admitted,
  paperInvalidReasons: invalidPaper,
  getPrototypeOfIsObjectPrototype: protoIsObjectProto,
  ownKeys,
  ObjectPrototypeToString: toStringCall,
  MapBrandHasCall: mapBrand,
  Sbefore,
  mutation: 'Map.prototype.set.call(state,"x",2)',
  Safter,
  signaturesEqual: sigsEqual,
  mapGetBefore: getBefore,
  mapGetAfter: getAfter,
  mapHasBefore: hasBefore,
  mapHasAfter: hasAfter,
  ownKeysAfter,
  resultSupported,
  caseVerdict: casePasses ? 'PASS (wrongly accepts the mutation)' : 'FAIL',
  objectionHolds: admitted && resultSupported && sigsEqual && getAfter === 2,
};
console.log(JSON.stringify(out, null, 2));
