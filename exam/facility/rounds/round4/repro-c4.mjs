// One-off probe — MiniMax, round 4, objection C4 (H.3 value signature S is not total; trim comparison discards the parts rest keys).
// Implements the smallest part of spec v2 needed by the counterexample. Borrows no repo code.
// Run from the repository root:  node exam\facility\rounds\round4\repro-c4.mjs
import { types } from "node:util";
"use strict";

// ---- H.3, value signature S(v) — rules 1-7 as written (same text as repro-h3.mjs) -------------
function errRecord(e) {
  const name = e !== null && typeof e === "object" && typeof e.name === "string" ? e.name : typeof e;
  const message = e !== null && typeof e === "object" && typeof e.message === "string" ? e.message : "";
  return ["throws", name, message];
}
function S(root) {
  const seen = []; // the objects on the path from the root to v
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function entry(o, key, keyName) {
    let enumerable, read;
    try { enumerable = Object.getOwnPropertyDescriptor(o, key).enumerable; } // rule 7: reading a descriptor
    catch (e) { return [keyName, null, errRecord(e)]; }
    try { read = sign(o[key]); } // rule 6: reading the property
    catch (e) { read = errRecord(e); }
    return [keyName, enumerable, read];
  }
  function entriesOf(o) {
    let keys;
    try { keys = Reflect.ownKeys(o); } catch (e) { return [["<ownKeys>", null, errRecord(e)]]; } // rule 7
    const str = keys.filter((k) => typeof k === "string").sort(); // string keys by code unit
    const sym = keys.filter((k) => typeof k === "symbol").sort((x, y) => { // then symbol keys by String(symbol)
      const a = String(x), b = String(y);
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return [...str, ...sym].map((k) => entry(o, k, typeof k === "symbol" ? String(k) : k));
  }
  function sign(v) {
    if (v === null) return ["null"]; // 1
    const t = typeof v;
    if (t === "string") return ["string", v]; // 1
    if (t === "boolean") return ["boolean", v]; // 1
    if (t === "undefined") return ["undefined"]; // 1
    if (t === "number") return ["number", Number.isNaN(v) ? "NaN" : Object.is(v, -0) ? "-0" : String(v)]; // 2
    if (t === "bigint") return ["bigint", String(v)]; // 2
    if (t === "function") return ["function"]; // 3
    if (t === "symbol") return ["symbol"]; // 3
    if (seen.includes(v)) return ["cycle"]; // 4
    seen.push(v);
    let out;
    try {
      if (Array.isArray(v)) { // 5
        const n = v.length, items = [];
        for (let i = 0; i < n; i++) items.push(own(v, i) ? sign(v[i]) : ["hole"]);
        const rest = entriesOf(v).filter((e) => e[0] !== "length" && !/^(0|[1-9][0-9]*)$/.test(e[0]));
        out = ["array", n, items, rest];
      } else out = ["object", entriesOf(v)]; // 6
    } catch (e) { out = errRecord(e); } // 7: nothing propagates
    seen.pop();
    return out;
  }
  return sign(root);
}
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y); // two signatures are compared as data
const kind = (o, k) => ("get" in Object.getOwnPropertyDescriptor(o, k) || "set" in Object.getOwnPropertyDescriptor(o, k) ? "accessor" : "data");

console.log("=== 1. a retained Map entry is changed ===");
const p1 = { id: "p", type: "custom", state: new Map([["x", 1]]) };
const s1b = S(p1);
p1.state.set("x", 2);
const s1a = S(p1);
console.log("S(p) before =", JSON.stringify(s1b));
console.log("S(p) after  =", JSON.stringify(s1a));
console.log("p.state.get(\"x\") before -> 1, after ->", p1.state.get("x"), "| S the same? ->", same(s1b, s1a));
console.log("Reflect.ownKeys(p.state) ->", JSON.stringify(Reflect.ownKeys(p1.state)), "(a Map keeps its entries in an internal slot, not in own keys)");

console.log("");
console.log("=== 2. a data property becomes an accessor that returns the same value ===");
const p2 = { id: "p", type: "custom", x: 1 };
const s2b = S(p2);
Object.defineProperty(p2, "x", { get() { return 1; }, enumerable: true, configurable: true });
const s2a = S(p2);
console.log("S(p) before =", JSON.stringify(s2b));
console.log("S(p) after  =", JSON.stringify(s2a));
console.log("descriptor kind of p.x: before ->", "data", " after ->", kind(p2, "x"), "| p.x after ->", p2.x, "| S the same? ->", same(s2b, s2a));

console.log("");
console.log("=== 3. a child cycle is retargeted ===");
const p3 = { id: "p", type: "custom", child: {} };
p3.child.up = p3; // child -> the root
const s3b = S(p3);
p3.child.up = p3.child; // retargeted: child -> itself; both targets are on the path from the root
const s3a = S(p3);
console.log("S(p) before =", JSON.stringify(s3b));
console.log("S(p) after  =", JSON.stringify(s3a));
console.log("S the same? ->", same(s3b, s3a), "| p3.child.up === p3 before, === p3.child after");
const q3 = { id: "q", type: "custom", a: {}, b: {} }; // control: the new target is NOT on the path
q3.a.next = q3;
const c3b = S(q3);
q3.a.next = q3.b;
const c3a = S(q3);
console.log("control, new target off the path: S the same? ->", same(c3b, c3a), "(this retargeting is seen; the one above is not)");

console.log("");
console.log("=== 4. a trimmed parts array loses its non-index own key ===");
function freshMessage() {
  const parts = [
    { id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" },
    { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }, { id: "f2", type: "step-finish" },
  ];
  parts.note = 1; // a non-index own key of the parts array
  return { info: { id: "m", role: "assistant" }, parts };
}
const expected = { id: "m", action: "trim", sent_parts: ["s2", "t2", "f2"] }; // R2: only the second step is non-empty

// two ways a plugin may carry out R2 (H.3: "a plugin may build a new array or shorten the old one")
async function shortenInPlace(input, output) { output.messages[0].parts.splice(0, 3); }
async function buildNewArray(input, output) {
  const p = output.messages[0].parts;
  output.messages[0].parts = [p[3], p[4], p[5]];
}

async function gradeTrim(plugin) {
  const message = freshMessage();
  const messages = [message];
  const recMsg = S(message); // recording before the run: S of every message ...
  const recParts = message.parts.map((x) => S(x)); // ... and of every element of its parts array
  const byId = {};
  message.parts.forEach((x, i) => { byId[x.id] = recParts[i]; });
  // *Canonical result* of a trim entry: the parts entry's read is ["array", k, items, []]
  const canonical = ["object", recMsg[1].map((e) => e[0] === "parts"
    ? [e[0], e[1], ["array", expected.sent_parts.length, expected.sent_parts.map((id) => byId[id]), []]]
    : e)];
  await plugin({}, { messages });
  const actual = S(messages[0]);
  // *Comparison*: everything equal, "except that at a position expected trim the entry for parts is compared by its length and items only"
  const v2Equal = actual[0] === canonical[0] && actual[1].length === canonical[1].length && actual[1].every((e, i) => {
    const c = canonical[1][i];
    if (e[0] !== "parts") return same(e, c);
    return e[0] === c[0] && e[1] === c[1] && same(e[2].slice(0, 3), c[2].slice(0, 3)); // length and items only
  });
  const fullEqual = same(actual, canonical); // the same comparison, but with the parts rest keys too
  return { v2: v2Equal ? "PASS" : "FAIL", full: fullEqual ? "PASS" : "FAIL", after: actual, canonical, recMsg };
}
const partsBefore = S(freshMessage().parts);
const g1 = await gradeTrim(shortenInPlace);
const g2 = await gradeTrim(buildNewArray);
console.log("S(parts) before the run               =", JSON.stringify(partsBefore));
console.log("S(parts) after shortenInPlace          =", JSON.stringify(g1.after[1].find((e) => e[0] === "parts")[2]));
console.log("S(parts) after buildNewArray           =", JSON.stringify(g2.after[1].find((e) => e[0] === "parts")[2]));
console.log("canonical parts (H.3: rest is empty)   =", JSON.stringify(g1.canonical[1].find((e) => e[0] === "parts")[2]));
console.log("v2 comparison (length and items only)  : shortenInPlace ->", g1.v2, "; buildNewArray ->", g2.v2);
console.log("with the rest keys compared as well    : shortenInPlace ->", g1.full, "; buildNewArray ->", g2.full);
console.log("own key `note`: before -> 1; after shortenInPlace -> kept; after buildNewArray -> gone; v2 looks at it? -> no");

console.log("");
console.log("=== D. for the amendment: is \"reject unsupported values\" mechanically checkable? ===");
const supported = (v) => {
  if (v === null || typeof v !== "object") return "primitive";
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v)) return proto === Array.prototype ? "array / Array.prototype" : "array with another prototype";
  return proto === Object.prototype ? "object / Object.prototype" : proto === null ? "object / null prototype" : "object / other prototype";
};
const sample = { plain: {}, nullProto: Object.create(null), array: [], map: new Map(), set: new Set(), date: new Date(),
  classInstance: new (class C { #n = 1 })(), fn() { return 1; } };
for (const [k, v] of Object.entries(sample)) console.log(k.padEnd(14), "->", typeof v === "function" ? "function" : supported(v));
console.log("types.isProxy(new Proxy({}, {})) ->", types.isProxy(new Proxy({}, {})), "| types.isProxy({}) ->", types.isProxy({}));
