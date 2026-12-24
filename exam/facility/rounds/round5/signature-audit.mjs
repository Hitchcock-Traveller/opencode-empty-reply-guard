// One-off probe — systematic audit of the value signature of spec v3 (section I.4).
// Question: within the supported values, are there two DIFFERENT values whose signatures are the same?
// Two signatures are implemented from text:
//   S3 — v3 as voted in round 5: H.3 rules 1, 2, 3, 5, 7; rules 4 and 6 as replaced by I.4.
//   S4 — the rules proposed in section J.4 (rule 4b, rule 5 with item entries, rule 6 with the kind vocabulary).
// Every item of the list is a pair of values that A7 says are different. For each, the probe reports whether the two
// signatures are the same under S3 and under S4, whether one of the values is unsupported by the list of J.5, and a verdict:
//   distinguished since v3 | distinguished by v4 | unsupported under v4 | acceptable equivalence (listed) | UNRESOLVED
// Run from the repository root:  node exam\facility\rounds\round5\signature-audit.mjs
import { types } from "node:util";
"use strict";

// ---------- helpers ----------
function errRecord(e) {
  const name = e !== null && typeof e === "object" && typeof e.name === "string" ? e.name : typeof e;
  const message = e !== null && typeof e === "object" && typeof e.message === "string" ? e.message : "";
  return ["throws", name, message];
}
// an own key of an array is an index when it is a canonical numeric string from 0 to 2^32 - 2
const isIndex = (k) => typeof k === "string" && Number.isInteger(Number(k)) && Number(k) >= 0 && Number(k) <= 4294967294 && String(Number(k)) === k;
const eq = (a, b) => (Array.isArray(a) && Array.isArray(b)) ? a.length === b.length && a.every((x, i) => eq(x, b[i])) : a === b;
const eqAll = (xs, ys) => xs.length === ys.length && xs.every((x, i) => eq(x, ys[i]));
const J = JSON.stringify;

// ---------- S3: the signature of v3 ----------
function S3(root) {
  const seen = [];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function entry(o, key) {
    const keyName = typeof key === "symbol" ? String(key) : key;
    let d, read;
    try { d = Object.getOwnPropertyDescriptor(o, key); } catch (e) { return [keyName, null, "unknown", errRecord(e)]; }
    const kind = "get" in d || "set" in d ? "accessor" : "data";
    try { read = sign(o[key]); } catch (e) { read = errRecord(e); }
    return [keyName, d.enumerable, kind, read];
  }
  function entriesOf(o, keysOf) { // keysOf, when given, selects the keys to sign (an array signs its rest keys only: its elements are signed once, as items)
    let keys;
    try { keys = Reflect.ownKeys(o); } catch (e) { return [["<ownKeys>", null, "unknown", errRecord(e)]]; }
    const pick = keysOf ? keys.filter(keysOf) : keys;
    const str = pick.filter((k) => typeof k === "string").sort();
    const sym = pick.filter((k) => typeof k === "symbol").sort((x, y) => { const a = String(x), b = String(y); return a < b ? -1 : a > b ? 1 : 0; });
    return [...str, ...sym].map((k) => entry(o, k));
  }
  function sign(v) {
    if (v === null) return ["null"];
    const t = typeof v;
    if (t === "string") return ["string", v];
    if (t === "boolean") return ["boolean", v];
    if (t === "undefined") return ["undefined"];
    if (t === "number") return ["number", Number.isNaN(v) ? "NaN" : Object.is(v, -0) ? "-0" : String(v)];
    if (t === "bigint") return ["bigint", String(v)];
    if (t === "function") return ["function"];
    if (t === "symbol") return ["symbol"];
    const at = seen.indexOf(v);
    if (at !== -1) return ["cycle", at];
    seen.push(v);
    let out;
    try {
      if (Array.isArray(v)) {
        const n = v.length, items = [];
        for (let i = 0; i < n; i++) items.push(own(v, i) ? sign(v[i]) : ["hole"]);
        const rest = entriesOf(v, (k) => !isIndex(k) && k !== "length");
        out = ["array", n, items, rest];
      } else out = ["object", entriesOf(v)];
    } catch (e) { out = errRecord(e); }
    seen.pop();
    return out;
  }
  return sign(root);
}

// ---------- S4: the signature proposed in J.4 ----------
// rule 4 (v3) stands: ["cycle", j], j the position of the target on the path.
// rule 4b (v4): an object met again, not on the path, in the scope where it was first signed in full -> ["shared", k].
//   Objects are numbered 0, 1, 2, ... in order of their first full signing, and the numbering restarts for every
//   element of the array that is the value of the root's own property `parts` (a scope of its own per element).
// rule 5 (v4): a present index is an item entry [enumerable, kind, read]; rule 6 (v4): kind says which of getter and
//   setter an accessor has.
// `reg` is shared by every root of one case: it lets the probe see an object that is signed in full under two scopes
// or under two roots (the restriction of J.5); such an event is appended to `violations`.
function S4(root, reg = new Map(), rootLabel = "r0", violations = []) {
  const seen = [];
  const scopes = [new Map()];
  const labels = [rootLabel + "/message"];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isAccessor = (d) => "get" in d || "set" in d;
  const hasGet = (d) => typeof d.get === "function";
  const hasSet = (d) => typeof d.set === "function";
  const kindOf = (d) => !isAccessor(d) ? "data" : hasGet(d) && hasSet(d) ? "accessor:get,set" : hasGet(d) ? "accessor:get" : hasSet(d) ? "accessor:set" : "accessor:none";
  function entry(o, key) {
    const keyName = typeof key === "symbol" ? String(key) : key;
    let d;
    try { d = Object.getOwnPropertyDescriptor(o, key); } catch (e) { return [keyName, null, "unknown", errRecord(e)]; }
    let read;
    try { const raw = o[key]; read = sign(raw, o === root && key === "parts" && Array.isArray(raw)); } catch (e) { read = errRecord(e); }
    return [keyName, d.enumerable, kindOf(d), read];
  }
  function item(o, i) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(o, i); } catch (e) { return [null, "unknown", errRecord(e)]; }
    try { return [d.enumerable, kindOf(d), sign(o[i])]; } catch (e) { return [d.enumerable, kindOf(d), errRecord(e)]; }
  }
  function entriesOf(o, keysOf) {
    let keys;
    try { keys = Reflect.ownKeys(o); } catch (e) { return [["<ownKeys>", null, "unknown", errRecord(e)]]; }
    const pick = keysOf ? keys.filter(keysOf) : keys;
    const str = pick.filter((k) => typeof k === "string").sort();
    const sym = pick.filter((k) => typeof k === "symbol").sort((x, y) => { const a = String(x), b = String(y); return a < b ? -1 : a > b ? 1 : 0; });
    return [...str, ...sym].map((k) => entry(o, k));
  }
  function sign(v, boundary = false) {
    if (v === null) return ["null"];
    const t = typeof v;
    if (t === "string") return ["string", v];
    if (t === "boolean") return ["boolean", v];
    if (t === "undefined") return ["undefined"];
    if (t === "number") return ["number", Number.isNaN(v) ? "NaN" : Object.is(v, -0) ? "-0" : String(v)];
    if (t === "bigint") return ["bigint", String(v)];
    if (t === "function") return ["function"];
    if (t === "symbol") return ["symbol"];
    const at = seen.indexOf(v);
    if (at !== -1) return ["cycle", at];
    const scope = scopes[scopes.length - 1];
    if (scope.has(v)) return ["shared", scope.get(v)];
    const here = labels[labels.length - 1];
    const known = reg.get(v);
    if (known === undefined) reg.set(v, here);
    else if (known !== here) violations.push("first signed in full under " + known + ", reached again under " + here);
    scope.set(v, scope.size);
    seen.push(v);
    let out;
    try {
      if (Array.isArray(v)) {
        const n = v.length, items = [];
        for (let i = 0; i < n; i++) {
          if (!own(v, i)) items.push(["hole"]);
          else if (boundary) {
            scopes.push(new Map()); labels.push(rootLabel + "/part" + i);
            try { items.push(item(v, i)); } finally { scopes.pop(); labels.pop(); }
          } else items.push(item(v, i));
        }
        const rest = entriesOf(v, (k) => !isIndex(k) && k !== "length");
        out = ["array", n, items, rest];
      } else out = ["object", entriesOf(v)];
    } catch (e) { out = errRecord(e); }
    seen.pop();
    return out;
  }
  return sign(root);
}

// ---------- the validator's check of the values a case holds ----------
function unsupported3(v, path = []) { // C7 (v3) as written
  if (v === null) return false;
  const t = typeof v;
  if (t !== "object" && t !== "function") return false;
  if (t === "function") return "function";
  if (types.isProxy(v)) return "Proxy";
  if (path.includes(v)) return false;
  path.push(v);
  let bad = false;
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v)) { if (proto !== Array.prototype) bad = "array with another prototype"; }
  else if (proto !== Object.prototype && proto !== null) bad = "object with another prototype";
  if (!bad) for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!("get" in d || "set" in d)) bad = unsupported3(d.value, path);
    else if (d.get) { let val; try { val = d.get.call(v); } catch (e) { continue; } bad = unsupported3(val, path); }
    if (bad) break;
  }
  path.pop();
  return bad;
}
function valueProblem(v, path = []) { // C7 (v3) with the additions of J.1 and J.5
  if (v === null) return false;
  const t = typeof v;
  if (t === "symbol") return "a symbol as a value";
  if (t !== "object" && t !== "function") return false;
  if (t === "function") return "a function";
  if (types.isProxy(v)) return "a Proxy";
  if (path.includes(v)) return false;
  path.push(v);
  let bad = false;
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v)) { if (proto !== Array.prototype) bad = "an array whose prototype is not Array.prototype"; }
  else if (proto !== Object.prototype && proto !== null) bad = "an object whose prototype is neither Object.prototype nor null";
  if (!bad) for (const k of Reflect.ownKeys(v)) {
    if (typeof k === "symbol") { bad = "a symbol key"; break; }
    const d = Object.getOwnPropertyDescriptor(v, k);
    if ("get" in d || "set" in d) {
      if (typeof d.get !== "function" && typeof d.set !== "function") { bad = "an accessor property with neither a getter nor a setter"; break; }
      if (typeof d.get === "function") { let val; try { val = d.get.call(v); } catch (e) { continue; } bad = valueProblem(val, path); }
    } else bad = valueProblem(d.value, path);
    if (bad) break;
  }
  path.pop();
  return bad;
}
function problems4(messages) { // applied to the paper's messages before the run and to the result's messages after it
  const out = [];
  const reg = new Map();
  messages.forEach((m, i) => {
    const p = valueProblem(m);
    if (p) out.push("m" + i + " holds " + p);
    const violations = [];
    S4(m, reg, "m" + i, violations);
    for (const x of violations) out.push("m" + i + ": an object " + x);
  });
  return out;
}
const problems3 = (messages) => messages.flatMap((m, i) => { const p = unsupported3(m); return p ? ["m" + i + " holds " + p] : []; });

// ---------- constructors for the list ----------
const info = () => ({ id: "a", role: "assistant" });
const wrap = (v) => [{ info: info(), parts: [{ id: "p", type: "custom", v }] }];                 // v is the value of a kept part's key `v`
const wrapPart = (part) => [{ info: info(), parts: [Object.assign({ id: "p", type: "custom" }, part)] }];
const acc = (get, set) => { const o = {}; Object.defineProperty(o, "x", set === undefined ? { get, enumerable: true, configurable: true } : { get, set, enumerable: true, configurable: true }); return o; };
const nonEnum = (o, k) => { Object.defineProperty(o, k, { value: o[k], enumerable: false, writable: true, configurable: true }); return o; };
const arrWith = (props) => { const a = [1, 2]; Object.defineProperties(a, props); return a; };
const K = (value, enumerable = true) => ({ value, enumerable, writable: true, configurable: true });

// ---------- the list: [id, what differs, class, A, B]; class "EQ" = declared an acceptable equivalence in J.5 ----------
const LIST = [
  // --- acceptable equivalences ---
  ["E01", "object identity: two equal objects", "EQ", () => wrap({ z: 1 }), () => wrap({ z: 1 })],
  ["E02", "key order of an object", "EQ", () => wrap({ a: 1, b: 2 }), () => wrap({ b: 2, a: 1 })],
  ["E03", "key order of the part's own keys", "EQ", () => [{ info: info(), parts: [{ id: "p", type: "custom", text: "t" }] }], () => [{ info: info(), parts: [{ text: "t", type: "custom", id: "p" }] }]],
  ["E04", "frozen object / ordinary object", "EQ", () => wrap({ z: 1 }), () => wrap(Object.freeze({ z: 1 }))],
  ["E05", "writable / non-writable data property", "EQ", () => wrap({ z: 1 }), () => wrap(Object.defineProperty({ z: 1 }, "z", { writable: false, configurable: true }))],
  ["E06", "ordinary / sealed object", "EQ", () => wrap({ z: 1 }), () => wrap(Object.seal({ z: 1 }))],
  ["E07", "ordinary / non-extensible object", "EQ", () => wrap({ z: 1 }), () => wrap(Object.preventExtensions({ z: 1 }))],
  ["E08", "ordinary / frozen array", "EQ", () => wrap([1, 2]), () => wrap(Object.freeze([1, 2]))],
  ["E09", "writable / non-writable array length", "EQ", () => wrap([1, 2]), () => wrap(Object.defineProperty([1, 2], "length", { writable: false }))],
  ["E10", "the whole case frozen (array, message, parts, part) / not", "EQ",
    () => [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }] }],
    () => { const m = { info: info(), parts: [{ id: "p", type: "text", text: "x" }] }; Object.freeze(m.parts[0]); Object.freeze(m.info); Object.freeze(m.parts); Object.freeze(m); const a = [m]; Object.freeze(a); return a; }],
  ["E11", "prototype Object.prototype / null", "EQ", () => wrap({ z: 1 }), () => { const o = Object.create(null); o.z = 1; return wrap(o); }],
  ["E12", "a stable getter / another stable getter with the same result", "EQ", () => wrap(acc(() => 1)), () => wrap(acc(() => 1))],
  ["E13", "a setter / another setter (the getter is the same result)", "EQ", () => wrap(acc(() => 1, () => {})), () => wrap(acc(() => 1, () => { throw new Error("other"); }))],
  ["E14", "throws TypeError(\"x\") / throws {name, message} equal to it", "EQ", () => wrap(acc(() => { throw new TypeError("x"); })), () => wrap(acc(() => { throw { name: "TypeError", message: "x" }; }))],
  ["E15", "throws the string \"a\" / throws the string \"b\"", "EQ", () => wrap(acc(() => { throw "a"; })), () => wrap(acc(() => { throw "b"; }))],
  ["E16", "an accessor that is configurable / the same accessor non-configurable", "EQ", () => wrap(acc(() => 1)), () => { const o = {}; Object.defineProperty(o, "x", { get: () => 1, enumerable: true, configurable: false }); return wrap(o); }],
  ["E17", "insertion order of an array's rest keys", "EQ", () => wrap(arrWith({ a: K(1), b: K(2) })), () => wrap(arrWith({ b: K(2), a: K(1) }))],
  // --- distinguished since v3 (the signature already tells them apart) ---
  ["D01", "data property 1 / getter that returns 1", "D", () => wrap({ x: 1 }), () => wrap(acc(() => 1))],
  ["D02", "array [hole,1] / [undefined,1]", "D", () => wrap([, 1]), () => wrap([undefined, 1])],
  ["D03", "key absent / key whose value is undefined", "D", () => wrap({}), () => wrap({ x: undefined })],
  ["D04", "enumerable / non-enumerable object key", "D", () => wrap({ x: 1 }), () => wrap(nonEnum({ x: 1 }, "x"))],
  ["D05", "array with own key note=1 / without", "D", () => wrap(arrWith({ note: K(1) })), () => wrap([1, 2])],
  ["D06", "array rest key enumerable / non-enumerable", "D", () => wrap(arrWith({ note: K(1) })), () => wrap(arrWith({ note: K(1, false) }))],
  ["D07", "array with own key \"01\" / without (not an index)", "D", () => wrap(arrWith({ "01": K(9) })), () => wrap([1, 2])],
  ["D08", "array with own key \"4294967295\" / without (not an index)", "D", () => wrap(arrWith({ 4294967295: K(9) })), () => wrap([1, 2])],
  ["D09", "NaN / 0", "D", () => wrap(NaN), () => wrap(0)],
  ["D10", "NaN / the string \"NaN\"", "D", () => wrap(NaN), () => wrap("NaN")],
  ["D11", "-0 / 0", "D", () => wrap(-0), () => wrap(0)],
  ["D12", "-0 / the string \"0\"", "D", () => wrap(-0), () => wrap("0")],
  ["D13", "the number 1 / the string \"1\"", "D", () => wrap(1), () => wrap("1")],
  ["D14", "the number 1 / the bigint 1n", "D", () => wrap(1), () => wrap(1n)],
  ["D15", "1n / 2n", "D", () => wrap(1n), () => wrap(2n)],
  ["D16", "9007199254740993n / 9007199254740992n", "D", () => wrap(9007199254740993n), () => wrap(9007199254740992n)],
  ["D17", "2n**70n / the number 2**70", "D", () => wrap(2n ** 70n), () => wrap(2 ** 70)],
  ["D18", "string \"\\uD800\" / \"\\uDC00\" (lone surrogates)", "D", () => wrap("\uD800"), () => wrap("\uDC00")],
  ["D19", "string \"\\uD800\" / \"\\uD800\\uDC00\" (lone high surrogate / one astral character)", "D", () => wrap("\uD800"), () => wrap("\uD800\uDC00")],
  ["D20", "string \"\\uDC00\\uD800\" / \"\\uD800\\uDC00\"", "D", () => wrap("\uDC00\uD800"), () => wrap("\uD800\uDC00")],
  ["D21", "string \"\\uD800\" / \"\\uFFFD\"", "D", () => wrap("\uD800"), () => wrap("\uFFFD")],
  ["D22", "string \"\\uD83D\\uDE00\" / \"\\uFFFD\\uFFFD\"", "D", () => wrap("\uD83D\uDE00"), () => wrap("\uFFFD\uFFFD")],
  ["D23", "a part that refers to itself / a copy that refers to the original", "D", () => { const p = { x: 1 }; p.self = p; return wrapPart(p); }, () => { const p = { x: 1 }; p.self = { x: 1 }; return wrapPart(p); }],
  ["D24", "a child cycle aimed at the part / aimed at the child", "D", () => { const p = { child: {} }; p.child.up = p; return wrapPart(p); }, () => { const p = { child: {} }; p.child.up = p.child; return wrapPart(p); }],
  ["D25", "setter only / data property undefined", "D", () => wrap(acc(undefined, () => {})), () => wrap({ x: undefined })],
  ["D26", "an accessor that throws / one that returns", "D", () => wrap(acc(() => { throw new TypeError("x"); })), () => wrap(acc(() => 1))],
  ["D27", "array [hole] / [getter that returns undefined]", "D", () => wrap([,]), () => wrap(arrWith({ 0: { get: () => undefined, enumerable: true, configurable: true } }))],
  ["D28", "array rest key absent / present with undefined", "D", () => wrap([1, 2]), () => wrap(arrWith({ note: K(undefined) }))],
  ["D29", "the number 1 / the boolean true", "D", () => wrap(1), () => wrap(true)],
  ["D30", "Infinity / 1e308", "D", () => wrap(Infinity), () => wrap(1e308)],
  ["D31", "NaN / Infinity", "D", () => wrap(NaN), () => wrap(Infinity)],
  ["D32", "0.1+0.2 / 0.3", "D", () => wrap(0.1 + 0.2), () => wrap(0.3)],
  ["D33", "5e-324 / 0", "D", () => wrap(5e-324), () => wrap(0)],
  ["D34", "Number.MAX_SAFE_INTEGER / 2**53", "D", () => wrap(Number.MAX_SAFE_INTEGER), () => wrap(2 ** 53)],
  ["D35", "the empty string / a string of one NUL", "D", () => wrap(""), () => wrap("\u0000")],
  ["D36", "string in NFC / in NFD", "D", () => wrap("\u00E9"), () => wrap("e\u0301")],
  ["D37", "throws TypeError(\"x\") / throws RangeError(\"x\")", "D", () => wrap(acc(() => { throw new TypeError("x"); })), () => wrap(acc(() => { throw new RangeError("x"); }))],
  ["D38", "throws TypeError(\"x\") / throws TypeError(\"y\")", "D", () => wrap(acc(() => { throw new TypeError("x"); })), () => wrap(acc(() => { throw new TypeError("y"); }))],
  ["D39", "undefined / null", "D", () => wrap(undefined), () => wrap(null)],
  ["D40", "the array [1] / the object {0:1}", "D", () => wrap([1]), () => wrap({ 0: 1 })],
  ["D41", "own key \"__proto__\" absent / present", "D", () => wrap({}), () => wrap(JSON.parse('{"__proto__":1}'))],
  ["D42", "a cycle aimed at the message / aimed at its part", "D", () => { const m = { info: info(), parts: [{ id: "p", type: "custom" }] }; m.up = m; return [m]; }, () => { const m = { info: info(), parts: [{ id: "p", type: "custom" }] }; m.up = m.parts[0]; return [m]; }],
  ["D43", "array of length 1 with a hole / the empty array", "D", () => wrap([,]), () => wrap([])],
  ["D44", "array [hole] / [getter that throws]", "D", () => wrap([,]), () => wrap(arrWith({ 0: { get() { throw new TypeError("x"); }, enumerable: true, configurable: true } }))],
  ["D45", "the value under a symbol key: 1 / 2", "D", () => wrapPart({ [Symbol("k")]: 1 }), () => { const o = {}; o[Symbol("k")] = 2; return wrapPart(o); }],
  ["D46", "non-writable and enumerable / non-writable and non-enumerable data property", "D", () => wrap(Object.defineProperty({}, "x", { value: 1, enumerable: true, writable: false })), () => wrap(Object.defineProperty({}, "x", { value: 1, enumerable: false, writable: false }))],
  ["D47", "own key \"\\uD800\" / own key \"\\uDC00\" (keys with a lone surrogate)", "D", () => wrap({ "\uD800": 1 }), () => wrap({ "\uDC00": 1 })],
  ["D48", "own key \"\" (the empty string) absent / present", "D", () => wrap({}), () => wrap({ "": 1 })],
  ["D49", "non-enumerable accessor that returns 1 / non-enumerable data property 1", "D", () => { const o = {}; Object.defineProperty(o, "x", { get: () => 1, enumerable: false }); return wrap(o); }, () => wrap(nonEnum({ x: 1 }, "x"))],
  ["D50", "array slot: a hole / a setter-only accessor", "D", () => wrap([,]), () => wrap(arrWith({ 0: { set() {}, enumerable: true, configurable: true } }))],
  // --- same signature under v3; the value is already unsupported since v3 ---
  ["U01", "a function f1 / a function f2", "D", () => wrap(() => 1), () => wrap(() => 2)],
  ["U02", "a Map with one entry / another Map", "D", () => wrap(new Map([["x", 1]])), () => wrap(new Map([["x", 2]]))],
  ["U03", "an instance of a class / another instance", "D", () => { class C { constructor(n) { this.n = n; } } return wrap(new C(1)); }, () => { class C { constructor(n) { this.n = n; } } return wrap(new C(2)); }],
  ["U04", "a Proxy / another Proxy", "D", () => wrap(new Proxy({}, {})), () => wrap(new Proxy({ a: 1 }, {}))],
  ["U05", "an array / the array with its prototype switched to null", "D", () => wrap([1, 2]), () => { const a = [1, 2]; Object.setPrototypeOf(a, null); return wrap(a); }],
  ["U06", "an ordinary object / an object whose prototype is Array.prototype", "D", () => wrap({ a: 1 }), () => wrap(Object.assign(Object.create(Array.prototype), { a: 1 }))],
  ["U07", "a getter that returns a Map / one that returns another Map", "D", () => wrap(acc(() => new Map([["x", 1]]))), () => wrap(acc(() => new Map([["x", 2]])))],
  ["U08", "a boxed Boolean / the boxed Boolean with another value", "D", () => wrap(new Boolean(true)), () => wrap(new Boolean(false))],
  ["U09", "a boxed Number / the number", "D", () => wrap(new Number(1)), () => wrap(1)],
  ["U10", "an accessor property with neither a getter nor a setter / a setter-only accessor", "D", () => { const o = {}; Object.defineProperty(o, "x", { get: undefined, set: undefined, enumerable: true, configurable: true }); return wrap(o); }, () => wrap(acc(undefined, () => {}))],
  // --- same signature under v3; disposed of by section J ---
  ["V01", "Symbol(\"x\") / another Symbol(\"x\") as a value", "D", () => wrap(Symbol("x")), () => wrap(Symbol("x"))],
  ["V02", "key Symbol(\"k\") / another Symbol(\"k\"), same value", "D", () => wrapPart({ [Symbol("k")]: 1 }), () => wrapPart({ [Symbol("k")]: 1 })],
  ["V03", "key Symbol(\"k\") / the string key \"Symbol(k)\" on a part whose only other key is \"ID\" (both keys sort last)", "D", () => [{ info: info(), parts: [{ ID: "p", [Symbol("k")]: 1 }] }], () => [{ info: info(), parts: [{ ID: "p", "Symbol(k)": 1 }] }]],
  ["V04", "Symbol.for(\"a\") / Symbol.for(\"b\") as a value", "D", () => wrap(Symbol.for("a")), () => wrap(Symbol.for("b"))],
  ["V05", "one object under a and b of a part / two equal copies", "D",
    () => { const o = { z: 1 }; return wrapPart({ a: o, b: o }); }, () => wrapPart({ a: { z: 1 }, b: { z: 1 } })],
  ["V06", "one object under x and y of the message (outside parts) / two equal copies", "D",
    () => { const o = { z: 1 }; return [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }], x: o, y: o }]; },
    () => [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }], x: { z: 1 }, y: { z: 1 } }]],
  ["V07", "one object under parts[0].s and parts[1].s / two equal copies", "D",
    () => { const o = { z: 1 }; return [{ info: info(), parts: [{ id: "p", type: "text", text: "x", s: o }, { id: "q", type: "text", text: "y", s: o }] }]; },
    () => [{ info: info(), parts: [{ id: "p", type: "text", text: "x", s: { z: 1 } }, { id: "q", type: "text", text: "y", s: { z: 1 } }] }]],
  ["V08", "the same part object in two slots / two equal parts", "D",
    () => { const p = { id: "p", type: "text", text: "x" }; return [{ info: info(), parts: [p, p] }]; },
    () => [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }, { id: "p", type: "text", text: "x" }] }]],
  ["V09", "the message's key tag refers to its part / to an equal copy", "D",
    () => { const m = { info: info(), parts: [{ id: "p", type: "text", text: "x" }] }; m.tag = m.parts[0]; return [m]; },
    () => { const m = { info: info(), parts: [{ id: "p", type: "text", text: "x" }] }; m.tag = { id: "p", type: "text", text: "x" }; return [m]; }],
  ["V10", "the parts array's own key note refers to an object below a part / to an equal copy", "D",
    () => { const o = { z: 1 }; const parts = [{ id: "p", type: "text", text: "x", s: o }]; parts.note = o; return [{ info: info(), parts }]; },
    () => { const parts = [{ id: "p", type: "text", text: "x", s: { z: 1 } }]; parts.note = { z: 1 }; return [{ info: info(), parts }]; }],
  ["V11", "one object under a key of each of two messages / two equal copies", "D",
    () => { const o = { z: 1 }; return [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x", s: o }] }, { info: { id: "b", role: "assistant" }, parts: [{ id: "q", type: "text", text: "y", s: o }] }]; },
    () => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x", s: { z: 1 } }] }, { info: { id: "b", role: "assistant" }, parts: [{ id: "q", type: "text", text: "y", s: { z: 1 } }] }]],
  ["V12", "a getter / the same getter with a setter added", "D", () => wrap(acc(() => 1)), () => wrap(acc(() => 1, () => {}))],
  ["V13", "a setter only / the same setter with a getter added", "D", () => wrap(acc(undefined, () => {})), () => wrap(acc(() => 1, () => {}))],
  ["V14", "array slot: the data element 1 / a getter that returns 1", "D", () => wrap([1, 2]), () => wrap(arrWith({ 0: { get: () => 1, enumerable: true, configurable: true } }))],
  ["V15", "array slot: enumerable / non-enumerable element", "D", () => wrap([1, 2]), () => wrap(arrWith({ 0: K(1, false) }))],
  ["V16", "array rest key: a getter / the same getter with a setter added", "D", () => wrap(arrWith({ note: { get: () => 1, enumerable: true, configurable: true } })), () => wrap(arrWith({ note: { get: () => 1, set() {}, enumerable: true, configurable: true } }))],
  ["V17", "one object with a self-cycle under a and b of a part / two copies, each with a self-cycle", "D",
    () => { const o = { z: 1 }; o.self = o; return wrapPart({ a: o, b: o }); }, () => { const a = { z: 1 }; a.self = a; const b = { z: 1 }; b.self = b; return wrapPart({ a, b }); }],
  ["V18", "one object under info and z of the message / two equal copies", "D",
    () => { const o = { id: "a", role: "assistant" }; return [{ info: o, parts: [{ id: "p", type: "text", text: "x" }], z: o }]; },
    () => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x" }], z: { id: "a", role: "assistant" } }]],
  ["V19", "one object under the parts array's note and the message's tag / two equal copies", "D",
    () => { const o = { z: 1 }; const parts = [{ id: "p", type: "text", text: "x" }]; parts.note = o; const m = { info: info(), parts }; m.tag = o; return [m]; },
    () => { const parts = [{ id: "p", type: "text", text: "x" }]; parts.note = { z: 1 }; const m = { info: info(), parts }; m.tag = { z: 1 }; return [m]; }],
  ["V20", "an array / the array with its prototype switched to Object.prototype", "D", () => wrap([1, 2]), () => { const a = [1, 2]; Object.setPrototypeOf(a, Object.prototype); return wrap(a); }],
  ["V21", "one object under info.role2 of the message and under a part / two equal copies", "D",
    () => { const o = { z: 1 }; return [{ info: { id: "a", role: "assistant", role2: o }, parts: [{ id: "p", type: "text", text: "x", s: o }] }]; },
    () => [{ info: { id: "a", role: "assistant", role2: { z: 1 } }, parts: [{ id: "p", type: "text", text: "x", s: { z: 1 } }] }]],
  ["V22", "one object inside two arrays of one part / two equal copies", "D",
    () => { const o = { z: 1 }; return wrapPart({ a: [o], b: [o] }); }, () => wrapPart({ a: [{ z: 1 }], b: [{ z: 1 }] })],
];

// ---------- evaluation of the list ----------
const tally = {};
const unresolved = [];
console.log("=== LIST: pairs of values that differ; same(v3) = the signatures of v3 are alike; same(v4) = alike under section J.4 ===");
console.log("id   | same(v3) | same(v4) | unsupported by J.5 | verdict | what differs");
for (const [id, title, cls, fa, fb] of LIST) {
  const A = fa(), B = fb();
  const same3 = eqAll(A.map((m) => S3(m)), B.map((m) => S3(m)));
  const same4 = eqAll(A.map((m) => S4(m)), B.map((m) => S4(m)));
  const pr = [...problems4(A), ...problems4(B)];
  let verdict;
  if (cls === "EQ") verdict = same4 ? "acceptable equivalence (listed in J.5)" : "!! listed as equivalent, but v4 tells them apart";
  else if (!same3) verdict = "distinguished since v3";
  else if (!same4) verdict = "distinguished by v4";
  else if (pr.length) verdict = "unsupported under v4";
  else verdict = "UNRESOLVED";
  if (verdict === "UNRESOLVED") unresolved.push(id);
  tally[verdict] = (tally[verdict] || 0) + 1;
  const uns = pr.length ? "yes: " + [...new Set(pr.map((x) => x.replace(/^m\d+(: an object)? /, "")))].join(" / ") : "no";
  console.log(id.padEnd(4) + " | " + String(same3).padEnd(8) + " | " + String(same4).padEnd(8) + " | " + uns.padEnd(50) + " | " + verdict.padEnd(38) + " | " + title);
}
console.log("--- tally ---");
for (const [k, n] of Object.entries(tally)) console.log(k.padEnd(44) + n);
console.log("UNRESOLVED: " + unresolved.length + (unresolved.length ? " -> " + unresolved.join(",") : ""));

// ---------- facts the amendment rests on ----------
console.log("=== FACTS ===");
{
  const held = { id: "t" };
  const parts = [{ id: "s" }, { id: "f" }];
  Object.defineProperty(parts, 2, { get() { return held; }, enumerable: false, configurable: true });
  parts.splice(0, 2);
  const d = Object.getOwnPropertyDescriptor(parts, 0);
  console.log("F1 a slot that is a non-enumerable getter, moved by splice:  kind after -> " + ("get" in d ? "accessor" : "data") + ", enumerable after -> " + d.enumerable + ", value after is the held part -> " + (parts[0] === held));
  const p2 = [{ id: "a" }, { id: "b" }];
  Object.defineProperty(p2, 0, { get() { return { id: "a" }; }, enumerable: true, configurable: true });
  p2.splice(1, 1);
  console.log("F2 a slot that is a getter, not moved by splice:             kind after -> " + ("get" in Object.getOwnPropertyDescriptor(p2, 0) ? "accessor" : "data"));
  const lone = "\uD800";
  console.log("F3 a lone surrogate through UTF-8 text: Buffer.from(s,'utf8').toString('utf8') === '\\uFFFD' -> " + (Buffer.from(lone, "utf8").toString("utf8") === "\uFFFD")
    + " | through JSON text: JSON.parse(JSON.stringify([s]))[0] === s -> " + (JSON.parse(JSON.stringify([lone]))[0] === lone)
    + " | structuredClone(s) === s -> " + (structuredClone(lone) === lone));
}

// ---------- grading a case: the canonical from one instance, the result from another, structurally equal instance ----------
// Instance A is the paper's instance for the plugin under test; instance B is built afresh, as the instance of a
// reference implementation is. The canonical computed from A must equal the canonical computed from B, or the two
// gradings would disagree; and after a correct plugin has run on B, the signature of B's result must equal it.
const impls = {
  v3: { S: (m) => S3(m), problems: problems3, canonItem: (it) => it, itemRead: (it) => it },
  v4: { S: (m) => S4(m), problems: problems4, canonItem: (it) => (it[0] === "hole" ? it : it[2]), itemRead: (it) => (it[0] === "hole" ? it : it[2]) },
};
function canonical(sig, message, sent, impl) { // sig: the signature of the message recorded before the run
  return ["object", sig[1].map((e) => {
    if (e[0] !== "parts") return e;
    const arr = e[3];
    const items = sent.map((id) => impl.canonItem(arr[2][message.parts.findIndex((p) => p && p.id === id)]));
    return [e[0], e[1], e[2], ["array", sent.length, items, arr[3]]];
  })];
}
function compareMsg(res, can, trimmed, impl) {
  if (!trimmed) return eq(res, can);
  if (res[0] !== "object" || can[0] !== "object" || res[1].length !== can[1].length) return false;
  return res[1].every((re, i) => {
    const ce = can[1][i];
    if (ce[0] !== "parts") return eq(re, ce);
    if (!eq(re.slice(0, 3), ce.slice(0, 3))) return false;               // key, enumerable flag, kind
    const ra = re[3], ca = ce[3];
    if (ra[0] !== "array" || ca[0] !== "array" || ra[1] !== ca[1] || !eq(ra[3], ca[3])) return false; // length and rest
    return ra[2].every((it, j) => { const cj = ca[2][j]; if (cj[0] === "hole") return it[0] === "hole"; return it[0] !== "hole" && eq(impl.itemRead(it), cj); }); // each item by what it reads
  });
}
async function grade(build, plugin, impl) {
  const a = build(), b = build();
  const recorded = (x) => x.messages.map((m) => impl.S(m));
  const can = (x) => recorded(x).map((s, i) => (x.sent[i] ? canonical(s, x.messages[i], x.sent[i], impl) : s));
  const paper = impl.problems(a.messages);
  const canA = can(a), canB = can(b);
  await plugin({}, { messages: b.messages });
  const after = recorded(b);
  const sigOk = after.length === canA.length && after.every((s, i) => compareMsg(s, canA[i], Boolean(b.sent[i]), impl));
  const pr = impl.problems(b.messages);
  return { verdict: sigOk && pr.length === 0 ? "PASS" : "FAIL", cross: eqAll(canA, canB), pr, paper, sigOk };
}
const P = {
  noOp: async () => {},
  splice3: async (i, o) => { o.messages[0].parts.splice(0, 3); },
  newParts3: async (i, o) => { const p = o.messages[0].parts; o.messages[0].parts = p.slice(3); },
  newParts2: async (i, o) => { const p = o.messages[0].parts; o.messages[0].parts = p.slice(2); },
  splice2: async (i, o) => { o.messages[0].parts.splice(0, 2); },
  breakPartAlias: async (i, o) => { for (const m of o.messages) for (const p of m.parts) if (p && typeof p.a === "object" && p.a !== null && p.a === p.b) p.b = { ...p.a }; },
  breakPartAliasThenSplice: async (i, o) => { await P.breakPartAlias(i, o); await P.splice3(i, o); },
  breakMsgAlias: async (i, o) => { const m = o.messages[0]; if (m.x === m.y) m.y = { ...m.x }; },
  keptSlotBecomesGetter: async (i, o) => { const parts = o.messages[0].parts; const held = parts[0]; Object.defineProperty(parts, 0, { get() { return held; }, enumerable: true, configurable: true }); },
  addSetter: async (i, o) => { const p = o.messages[0].parts[0]; Object.defineProperty(p, "x", { get() { return 1; }, set() {}, enumerable: true, configurable: true }); },
};
const CASES = [
  ["G1 keep, a part holds one object under a and b", () => { const o = { z: 1 }; return { messages: [{ info: info(), parts: [{ id: "p", type: "text", text: "x", a: o, b: o }] }], sent: [null] }; }, ["noOp", "breakPartAlias"]],
  ["G2 trim, the kept text part holds one object under a and b", () => { const o = { z: 1 }; return { messages: [{ info: { id: "m", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" }, { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x", a: o, b: o }, { id: "f2", type: "step-finish" }] }], sent: [["s2", "t2", "f2"]] }; }, ["splice3", "newParts3", "breakPartAliasThenSplice"]],
  ["G3 trim, the kept part t2 is held by a getter slot (index 4)", () => { const parts = [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" }, { id: "s2", type: "step-start" }]; parts.length = 6; Object.defineProperty(parts, 4, { get() { return { id: "t2", type: "text", text: "x" }; }, enumerable: true, configurable: true }); parts[5] = { id: "f2", type: "step-finish" }; return { messages: [{ info: { id: "m", role: "assistant" }, parts }], sent: [["s2", "t2", "f2"]] }; }, ["splice3", "newParts3"]],
  ["G4 trim, after it the kept slot is made a getter that returns the same part", () => ({ messages: [{ info: { id: "m", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" }, { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }, { id: "f2", type: "step-finish" }] }], sent: [["s2", "t2", "f2"]] }), ["splice3", "newParts3"]],
  ["G5 keep, a slot of the kept parts array is made a getter that returns the same part", () => ({ messages: [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }] }], sent: [null] }), ["noOp", "keptSlotBecomesGetter"]],
  ["G6 keep, a setter is added to a retained part's getter", () => ({ messages: [{ info: info(), parts: [Object.defineProperty({ id: "p", type: "text", text: "x" }, "x", { get() { return 1; }, enumerable: true, configurable: true })] }], sent: [null] }), ["noOp", "addSetter"]],
  ["G7 keep, the message holds one object under x and y, outside parts", () => { const o = { z: 1 }; return { messages: [{ info: info(), parts: [{ id: "p", type: "text", text: "x" }], x: o, y: o }], sent: [null] }; }, ["noOp", "breakMsgAlias"]],
  ["G8 trim, one object under a key of a removed part and of a kept part", () => { const o = { z: 1 }; return { messages: [{ info: { id: "m", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "", s: o }, { id: "f1", type: "step-finish" }, { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x", s: o }, { id: "f2", type: "step-finish" }] }], sent: [["s2", "t2", "f2"]] }; }, ["splice3"]],
  ["G9 trim, the message holds one object under tag and z (after parts in key order)", () => { const o = { z: 1 }; const m = { info: { id: "m", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" }, { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }, { id: "f2", type: "step-finish" }] }; m.tag = o; m.zz = o; return { messages: [m], sent: [["s2", "t2", "f2"]] }; }, ["splice3", "newParts3"]],
];
console.log("=== GRADING: canonical from instance A, result on instance B; canonical(A) == canonical(B) must hold ===");
for (const [title, build, plugins] of CASES) {
  console.log(title);
  for (const name of ["v3", "v4"]) {
    const impl = impls[name];
    for (const p of plugins) {
      const r = await grade(build, P[p], impl);
      console.log("  " + name + " | " + p.padEnd(22) + " | paper: " + (r.paper.length ? "INVALID (" + r.paper.join("; ") + ")" : "valid").padEnd(24)
        + " | canonical(A)==canonical(B): " + r.cross + " | " + r.verdict + (r.pr.length ? " (" + r.pr.join("; ") + ")" : ""));
    }
  }
}

// ---------- the same list, grouped by verdict (for the record) ----------
console.log("=== GROUPS ===");
{
  const groups = {};
  for (const [id, title, cls, fa, fb] of LIST) {
    const A = fa(), B = fb();
    const same3 = eqAll(A.map((m) => S3(m)), B.map((m) => S3(m)));
    const same4 = eqAll(A.map((m) => S4(m)), B.map((m) => S4(m)));
    const pr = [...problems4(A), ...problems4(B)];
    let verdict;
    if (cls === "EQ") verdict = same4 ? "acceptable equivalence (listed in J.5)" : "!! listed as equivalent, but v4 tells them apart";
    else if (!same3) verdict = "distinguished since v3";
    else if (!same4) verdict = "distinguished by v4";
    else if (pr.length) verdict = "unsupported under v4";
    else verdict = "UNRESOLVED";
    (groups[verdict] = groups[verdict] || []).push(id + " " + title);
  }
  for (const [k, ids] of Object.entries(groups)) console.log(k + " (" + ids.length + "):\n  " + ids.join("\n  "));
}

// ---------- J.1: the two counterexamples of round 5 and the regressions of F17, under the list of J.5 ----------
console.log("=== J.1: papers that hold a symbol (the two counterexamples, two more) — INVALID by the list of J.5 ===");
const PAPERS = [
  ["Kimi's counterexample: kept part x: Symbol(\"before\")", () => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", x: Symbol("before") }] }]],
  ["DeepSeek's counterexample: the message's tag: Symbol(\"x\")", () => [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x" }], tag: Symbol("x") }]],
  ["a kept part with the symbol key Symbol(\"k\")", () => { const part = { id: "p", type: "custom" }; part[Symbol("k")] = 1; return [{ info: info(), parts: [part] }]; }],
  ["a kept part with x: Symbol.for(\"x\") (registered in the global registry)", () => [{ info: info(), parts: [{ id: "p", type: "custom", x: Symbol.for("x") }] }]],
];
for (const [title, build] of PAPERS) { const p = problems4(build()); console.log(title.padEnd(74) + " -> " + (p.length ? "INVALID (" + p.join("; ") + ")" : "valid")); }
console.log("--- stand-ins on papers without a symbol: a result that holds a symbol FAILS ---");
const STANDINS = [
  ["x: \"before\" in a kept part; stand-in sets x = Symbol(\"after\")", () => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", x: "before" }] }], async (i, o) => { o.messages[0].parts[0].x = Symbol("after"); }],
  ["tag: \"x\" on the message; stand-in sets tag = Symbol(\"x\")", () => [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x" }], tag: "x" }], async (i, o) => { o.messages[0].tag = Symbol("x"); }],
  ["k: 1 on a kept part; stand-in replaces the key by Symbol(\"k\")", () => [{ info: info(), parts: [{ id: "p", type: "custom", k: 1 }] }], async (i, o) => { const part = o.messages[0].parts[0]; delete part.k; part[Symbol("k")] = 1; }],
];
for (const [title, build, plugin] of STANDINS) {
  const r = await grade(() => ({ messages: build(), sent: [null] }), plugin, impls.v4);
  console.log(title.padEnd(74) + " -> " + r.verdict + " (signature of the result equals the canonical: " + r.sigOk + "; the result " + (r.pr.length ? r.pr.join("; ") : "holds supported values only") + ")");
}

// ---------- J.4: why numbers are counted by scope — the same trim cases with ONE scope for the whole message ----------
// With one scope, the numbers of the objects inside a retained part depend on how many objects were signed before it, inside the
// parts that the trim removes; the canonical (recorded before the run) and the signature after a correct plugin then disagree.
function S4oneScope(root) {
  const reg = new Map(), violations = [];
  const src = S4.toString().replace("else if (boundary) {", "else if (boundary && false) {");
  const f = new Function("types", "errRecord", "isIndex", "return (" + src + ");")(types, errRecord, isIndex);
  return f(root, reg, "r", violations);
}
console.log("=== J.4: numbers counted in ONE scope for the whole message — does the signature after a correct plugin equal the canonical? ===");
{
  const implOne = Object.assign({}, impls.v4, { S: (m) => S4oneScope(m) });
  for (const i of [1, 8]) { // G2: one object held twice by a retained part that follows the removed parts; G9: one object held twice by the message outside parts
    const [title, build] = CASES[i];
    const byScope = await grade(build, P.splice3, impls.v4), oneScope = await grade(build, P.splice3, implOne);
    console.log(title + "\n  numbers by scope (J.4): result equals canonical -> " + byScope.sigOk + " (" + byScope.verdict + ")"
      + " | numbers in one scope: result equals canonical -> " + oneScope.sigOk + " (" + oneScope.verdict + ")");
  }
}
