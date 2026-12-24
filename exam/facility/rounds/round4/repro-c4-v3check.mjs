// One-off probe — check that the amendment text written for objection C4 (spec v3, section I.3) separates the four cases.
// Not a reproduction of v2: it encodes the amended rules only, so that the normative text is known to be implementable.
// Run from the repository root:  node exam\facility\rounds\round4\repro-c4-v3check.mjs
import { types } from "node:util";
"use strict";

// ---- amended S (I.3): entry = [key, enumerable, kind, read]; a cycle = ["cycle", position of the target on the path]
function errRecord(e) {
  const name = e !== null && typeof e === "object" && typeof e.name === "string" ? e.name : typeof e;
  const message = e !== null && typeof e === "object" && typeof e.message === "string" ? e.message : "";
  return ["throws", name, message];
}
function S3(root) {
  const seen = [];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function entry(o, key, keyName) {
    let d, read;
    try { d = Object.getOwnPropertyDescriptor(o, key); } catch (e) { return [keyName, null, "unknown", errRecord(e)]; }
    const kind = "get" in d || "set" in d ? "accessor" : "data";
    try { read = sign(o[key]); } catch (e) { read = errRecord(e); }
    return [keyName, d.enumerable, kind, read];
  }
  function entriesOf(o) {
    let keys;
    try { keys = Reflect.ownKeys(o); } catch (e) { return [["<ownKeys>", null, "unknown", errRecord(e)]]; }
    const str = keys.filter((k) => typeof k === "string").sort();
    const sym = keys.filter((k) => typeof k === "symbol").sort((x, y) => { const a = String(x), b = String(y); return a < b ? -1 : a > b ? 1 : 0; });
    return [...str, ...sym].map((k) => entry(o, k, typeof k === "symbol" ? String(k) : k));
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
    if (seen.includes(v)) return ["cycle", seen.indexOf(v)]; // amended rule 4
    seen.push(v);
    let out;
    try {
      if (Array.isArray(v)) {
        const n = v.length, items = [];
        for (let i = 0; i < n; i++) items.push(own(v, i) ? sign(v[i]) : ["hole"]);
        const rest = entriesOf(v).filter((e) => e[0] !== "length" && !/^(0|[1-9][0-9]*)$/.test(e[0]));
        out = ["array", n, items, rest];
      } else out = ["object", entriesOf(v)];
    } catch (e) { out = errRecord(e); }
    seen.pop();
    return out;
  }
  return sign(root);
}
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

// ---- amended paper-scope rule (I.3): is a value unsupported? ----------------------------------
function unsupportedReason(v, path = []) {
  if (v === null) return false;
  const t = typeof v;
  if (t !== "object" && t !== "function") return false; // undefined, string, number, bigint, boolean, symbol
  if (t === "function") return "function";
  if (types.isProxy(v)) return "Proxy";
  if (path.includes(v)) return false;
  path.push(v);
  let bad = false;
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v)) { if (proto !== Array.prototype) bad = "array with another prototype"; }
  else if (proto !== Object.prototype && proto !== null) bad = "object with another prototype (" + (proto && proto.constructor && proto.constructor.name) + ")";
  if (!bad) for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!("get" in d || "set" in d)) { bad = unsupportedReason(d.value, path); } // a data property's value
    else if (d.get) { let val; try { val = d.get.call(v); } catch (e) { continue; } bad = unsupportedReason(val, path); } // what an accessor returns
    if (bad) break;
  }
  path.pop();
  return bad;
}

console.log("=== 1. a retained Map entry is changed ===");
const p1 = { id: "p", type: "custom", state: new Map([["x", 1]]) };
const a1 = S3(p1); p1.state.set("x", 2);
console.log("S3 the same before and after? ->", same(a1, S3(p1)), "| unsupported by the paper-scope rule? ->", unsupportedReason(p1));

console.log("=== 2. a data property becomes an accessor that returns the same value ===");
const p2 = { id: "p", type: "custom", x: 1 };
const a2 = S3(p2);
Object.defineProperty(p2, "x", { get() { return 1; }, enumerable: true, configurable: true });
console.log("S3 the same before and after? ->", same(a2, S3(p2)), "| S3(p) after ->", JSON.stringify(S3(p2)));

console.log("=== 3. a child cycle is retargeted ===");
const p3 = { id: "p", type: "custom", child: {} };
p3.child.up = p3;
const a3 = S3(p3);
p3.child.up = p3.child;
console.log("S3 the same before and after? ->", same(a3, S3(p3)), "| S3(p) after ->", JSON.stringify(S3(p3)));

console.log("=== 4. trim: the canonical keeps the original rest keys and the comparison compares them ===");
function freshMessage() {
  const parts = [
    { id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }, { id: "f1", type: "step-finish" },
    { id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }, { id: "f2", type: "step-finish" },
  ];
  parts.note = 1;
  parts[4].self = parts[4]; // the kept text part refers to itself: a cycle whose position depends on the root
  return { info: { id: "m", role: "assistant" }, parts };
}
const sent = ["s2", "t2", "f2"];
async function shortenInPlace(input, output) { output.messages[0].parts.splice(0, 3); }
async function buildNewArray(input, output) { const p = output.messages[0].parts; output.messages[0].parts = [p[3], p[4], p[5]]; }
async function copyRestToo(input, output) { // builds a new array and carries the rest keys over
  const p = output.messages[0].parts; const fresh = [p[3], p[4], p[5]]; fresh.note = p.note; output.messages[0].parts = fresh;
}
async function gradeTrim(plugin) {
  const message = freshMessage();
  const messages = [message];
  const recMsg = S3(message); // recorded before the run, the message being the root
  const recPartsArray = S3(message.parts);
  const recParts = message.parts.map((x) => S3(x)); // each part as its own root — shown below, not used for the canonical
  const partsEntry = recMsg[1].find((e) => e[0] === "parts");
  const itemsInMessage = partsEntry[3][2]; // the parts as they stand inside the message's signature
  const byId = {}; message.parts.forEach((x, i) => { byId[x.id] = i; });
  const canonical = ["object", recMsg[1].map((e) => e[0] === "parts"
    ? [e[0], e[1], e[2], ["array", sent.length, sent.map((id) => itemsInMessage[byId[id]]), recPartsArray[3]]] // rest = the recorded rest of the original array
    : e)];
  await plugin({}, { messages });
  return same(S3(messages[0]), canonical) ? "PASS" : "FAIL"; // the parts entry is compared whole: length, items and rest
}
console.log("shortenInPlace ->", await gradeTrim(shortenInPlace), "; buildNewArray ->", await gradeTrim(buildNewArray),
  "; buildNewArray carrying the rest keys ->", await gradeTrim(copyRestToo));
{
  const message = freshMessage();
  const t2 = message.parts[4];
  console.log("the self-reference of the kept part t2, part as root ->", JSON.stringify(S3(t2)[1].find((e) => e[0] === "self")),
    "| inside the message's signature ->", JSON.stringify(S3(message)[1].find((e) => e[0] === "parts")[3][2][4][1].find((e) => e[0] === "self")));
}

console.log("=== paper-scope rule on sample values ===");
class C { #n = 1; }
const sample = { plain: {}, nullProto: Object.create(null), array: [], frozen: Object.freeze([{}]), map: new Map(), set: new Set(),
  classInstance: new C(), fn() { return 1; }, proxy: new Proxy({}, {}),
  throwingAccessor: Object.defineProperty({}, "type", { get() { throw new TypeError("boom"); }, enumerable: true }),
  accessorReturningMap: Object.defineProperty({}, "x", { get() { return new Map(); }, enumerable: true }) };
for (const [k, v] of Object.entries(sample)) console.log(k.padEnd(20), "->", unsupportedReason(v) || "supported");
