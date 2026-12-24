// One-off probe — mechanical reproduction of the two objections of round 5 against spec v3 (section I.4).
//   Kimi     OBJECTION C7      (kimi.split-a.txt lines 11-15)
//   DeepSeek OBJECTION I.6.4   (deepseek.split-a.txt lines 13-17)
// S is written from the specification text only and borrows no repository code:
//   H.3 rules 1, 2, 3, 5, 7 as they stand; rules 4 and 6 as replaced by I.4 "Value signature (v3)".
// Run from the repository root:  node exam\facility\rounds\round5\repro-symbol.mjs
import { types } from "node:util";
"use strict";

// ---- value signature S, v3 --------------------------------------------------------------------------
function errRecord(e) {
  const name = e !== null && typeof e === "object" && typeof e.name === "string" ? e.name : typeof e;
  const message = e !== null && typeof e === "object" && typeof e.message === "string" ? e.message : "";
  return ["throws", name, message];
}
// an own key of an array is an index when it is a canonical numeric string from 0 to 2^32 - 2
const isIndex = (k) => typeof k === "string" && Number.isInteger(Number(k)) && Number(k) >= 0 && Number(k) <= 4294967294 && String(Number(k)) === k;
function S(root) {
  const seen = []; // rule 4 (v3): the objects on the path from the root to v, the root first at position 0
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function entry(o, key) {
    const keyName = typeof key === "symbol" ? String(key) : key; // rule 6: a symbol key is written as String(symbol)
    let d, read;
    try { d = Object.getOwnPropertyDescriptor(o, key); } catch (e) { return [keyName, null, "unknown", errRecord(e)]; } // rule 7
    const kind = "get" in d || "set" in d ? "accessor" : "data"; // rule 6 (v3)
    try { read = sign(o[key]); } catch (e) { read = errRecord(e); }
    return [keyName, d.enumerable, kind, read];
  }
  function entriesOf(o) {
    let keys;
    try { keys = Reflect.ownKeys(o); } catch (e) { return [["<ownKeys>", null, "unknown", errRecord(e)]]; } // rule 7
    const str = keys.filter((k) => typeof k === "string").sort(); // by code unit
    const sym = keys.filter((k) => typeof k === "symbol").sort((x, y) => { const a = String(x), b = String(y); return a < b ? -1 : a > b ? 1 : 0; });
    return [...str, ...sym].map((k) => entry(o, k));
  }
  function sign(v) {
    if (v === null) return ["null"]; // rule 1
    const t = typeof v;
    if (t === "string") return ["string", v];
    if (t === "boolean") return ["boolean", v];
    if (t === "undefined") return ["undefined"];
    if (t === "number") return ["number", Number.isNaN(v) ? "NaN" : Object.is(v, -0) ? "-0" : String(v)]; // rule 2
    if (t === "bigint") return ["bigint", String(v)];
    if (t === "function") return ["function"]; // rule 3
    if (t === "symbol") return ["symbol"]; // rule 3
    const at = seen.indexOf(v);
    if (at !== -1) return ["cycle", at]; // rule 4 (v3)
    seen.push(v);
    let out;
    try {
      if (Array.isArray(v)) { // rule 5
        const n = v.length, items = [];
        for (let i = 0; i < n; i++) items.push(own(v, i) ? sign(v[i]) : ["hole"]);
        const rest = entriesOf(v).filter((e) => !isIndex(e[0]) && e[0] !== "length");
        out = ["array", n, items, rest];
      } else out = ["object", entriesOf(v)]; // rule 6 (v3)
    } catch (e) { out = errRecord(e); } // rule 7
    seen.pop();
    return out;
  }
  return sign(root);
}
// two signatures are compared as data (never through text)
const eq = (a, b) => (Array.isArray(a) && Array.isArray(b)) ? a.length === b.length && a.every((x, i) => eq(x, b[i])) : a === b;

// ---- C7 (v3) supported values: the validator's check --------------------------------------------------
function unsupported(v, path = []) {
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
  else if (proto !== Object.prototype && proto !== null) bad = "object with another prototype";
  if (!bad) for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!("get" in d || "set" in d)) bad = unsupported(d.value, path); // each value held by a data property
    else if (d.get) { let val; try { val = d.get.call(v); } catch (e) { continue; } bad = unsupported(val, path); } // what an accessor returns
    if (bad) break;
  }
  path.pop();
  return bad;
}

// ---- grading one keep case as H.3 / I.4 prescribe -----------------------------------------------------
// recorded before the run: S of every message, each message its own root; canonical of keep = that signature
async function gradeKeep(build, plugin) {
  const messages = build();
  const before = messages.map((m) => S(m));
  const paperUnsupported = messages.map((m) => unsupported(m) || false);
  await plugin({}, { messages }); // the case's own objects, no copy (C2)
  const after = messages.map((m) => S(m));
  const sameSignature = after.length === before.length && after.every((s, i) => eq(s, before[i]));
  const resultUnsupported = messages.map((m) => unsupported(m) || false);
  return { before, after, sameSignature, paperUnsupported, resultUnsupported, verdict: sameSignature && !resultUnsupported.some(Boolean) ? "PASS" : "FAIL" };
}
const line = (x) => JSON.stringify(x);

console.log("=== A. Kimi C7 — a symbol VALUE in a retained part is replaced (Symbol(\"before\") -> Symbol(\"after\")) ===");
{
  const build = () => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", x: Symbol("before") }] }];
  const plugin = async (input, output) => { output.messages[0].parts[0].x = Symbol("after"); };
  const r = await gradeKeep(build, plugin);
  console.log("expected            -> [{\"id\":\"a\",\"action\":\"keep\",\"sent_parts\":[\"p\"]}]");
  console.log("paper valid by C7 (v3)? ->", r.paperUnsupported.every((x) => x === false) ? "yes (a symbol is a supported value)" : "no: " + line(r.paperUnsupported));
  console.log("S(message) before   = " + line(r.before[0]));
  console.log("S(message) after    = " + line(r.after[0]));
  console.log("S the same?         -> " + r.sameSignature);
  const probe = build(); const original = probe[0].parts[0].x; await plugin({}, { messages: probe });
  console.log("x before -> " + String(original) + " ; x after -> " + String(probe[0].parts[0].x) + " ; same symbol? -> " + (original === probe[0].parts[0].x));
  console.log("verdict             -> " + r.verdict + " (A7: the kept message must be unchanged)");
}

console.log("=== B. symbol KEYS on a retained part (Kimi: \"symbol-keyed own properties have the same defect\") ===");
{
  const k1 = Symbol("k");
  // B1 the value under the symbol key is changed
  let r = await gradeKeep(() => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", [k1]: 1 }] }],
    async (i, o) => { o.messages[0].parts[0][k1] = 2; });
  console.log("B1 value under the symbol key changed 1 -> 2 | S the same? -> " + r.sameSignature + " | verdict -> " + r.verdict);
  console.log("   entry before = " + line(r.before[0][1].find((e) => e[0] === "parts")[3][2][0][1].find((e) => e[0] !== "id" && e[0] !== "type")));
  console.log("   entry after  = " + line(r.after[0][1].find((e) => e[0] === "parts")[3][2][0][1].find((e) => e[0] !== "id" && e[0] !== "type")));
  // B2 the key symbol is replaced by another symbol with the same description
  r = await gradeKeep(() => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", [k1]: 1 }] }],
    async (i, o) => { const part = o.messages[0].parts[0]; delete part[k1]; part[Symbol("k")] = 1; });
  console.log("B2 key Symbol(\"k\") replaced by another Symbol(\"k\") | S the same? -> " + r.sameSignature + " | verdict -> " + r.verdict);
  console.log("   entry after  = " + line(r.after[0][1].find((e) => e[0] === "parts")[3][2][0][1].find((e) => e[0] !== "id" && e[0] !== "type")));
  // B3 the key symbol is replaced by the STRING \"Symbol(k)\"
  r = await gradeKeep(() => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", [k1]: 1 }] }],
    async (i, o) => { const part = o.messages[0].parts[0]; delete part[k1]; part["Symbol(k)"] = 1; });
  console.log("B3 key Symbol(\"k\") replaced by the string key \"Symbol(k)\" | S the same? -> " + r.sameSignature + " | verdict -> " + r.verdict
    + "   (the part's other keys are \"id\", \"type\": a symbol key is sorted after every string key, the string is not)");
  // B3b the same with a key set in which "Symbol(k)" sorts last either way (ID < "Symbol(k)" by code unit)
  r = await gradeKeep(() => [{ info: { id: "a", role: "assistant" }, parts: [{ ID: "p", [k1]: 1 }] }],
    async (i, o) => { const part = o.messages[0].parts[0]; delete part[k1]; part["Symbol(k)"] = 1; });
  console.log("B3b same on a part whose other key is \"ID\" | S the same? -> " + r.sameSignature + " | verdict -> " + r.verdict);
  console.log("   S(part) before = " + line(r.before[0][1].find((e) => e[0] === "parts")[3][2][0]) + " ; after = " + line(r.after[0][1].find((e) => e[0] === "parts")[3][2][0]));
  // B4 the key symbol is replaced by a symbol with ANOTHER description (control: this one is seen)
  r = await gradeKeep(() => [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", [k1]: 1 }] }],
    async (i, o) => { const part = o.messages[0].parts[0]; delete part[k1]; part[Symbol("other")] = 1; });
  console.log("B4 control: key replaced by Symbol(\"other\") | S the same? -> " + r.sameSignature + " | verdict -> " + r.verdict);
}

console.log("=== C. DeepSeek I.6.4 — the retained message's own property tag: Symbol(\"x\") is set to a new Symbol(\"x\") ===");
{
  const build = () => [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "text", text: "x" }], tag: Symbol("x") }];
  const plugin = async (input, output) => { output.messages[0].tag = Symbol("x"); };
  const r = await gradeKeep(build, plugin);
  console.log("expected            -> [{\"id\":\"m\",\"action\":\"keep\",\"sent_parts\":[\"p\"]}]");
  console.log("paper valid by C7 (v3)? -> " + (r.paperUnsupported.every((x) => x === false) ? "yes (a symbol is a supported value)" : "no: " + line(r.paperUnsupported)));
  console.log("S(message) before   = " + line(r.before[0]));
  console.log("S(message) after    = " + line(r.after[0]));
  const probe = build(); const original = probe[0].tag; await plugin({}, { messages: probe });
  console.log("S(tag) before = " + line(S(original)) + " ; S(tag) after = " + line(S(probe[0].tag)) + " ; same symbol? -> " + (original === probe[0].tag));
  console.log("verdict             -> " + r.verdict + " (A7: the kept message must be unchanged)");
}
