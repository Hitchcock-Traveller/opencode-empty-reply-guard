// One-off probe — MiniMax, round 4, objection H.3 (C2 result definition versus the frozen-array fallback of A6 / F9).
// Implements the smallest part of spec v2 needed by the counterexample. Borrows no repo code.
// Run from the repository root:  node exam\facility\rounds\round4\repro-h3.mjs
"use strict";

// ---- H.3, value signature S(v) — rules 1-7 as written ----------------------------------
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

// ---- the cases -----------------------------------------------------------------------
function freshA() {
  return { info: { id: "a", role: "assistant" }, parts: [] }; // an empty assistant message
}
function freshB() {
  return { info: { id: "b", role: "assistant" }, parts: [{ id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }] };
}
function isEmptyAssistant(m) {
  return m !== null && typeof m === "object" && m.info.role === "assistant" && Array.isArray(m.parts) && m.parts.length === 0;
}
function ids(arr) {
  if (!Array.isArray(arr)) return "not an array";
  const out = [];
  for (let i = 0; i < arr.length; i++) out.push(i in arr ? arr[i].info.id : "<hole>");
  return JSON.stringify(out);
}

// hooks: (input, output); C2 calls  await hook({}, { messages })
async function pluginUntouched(input, output) { /* leaves everything as it is */ }
async function pluginInPlace(input, output) { // removes the message from the array it was handed
  const drop = [];
  output.messages.forEach((m, i) => { if (isEmptyAssistant(m)) drop.push(i); });
  for (let k = drop.length - 1; k >= 0; k--) output.messages.splice(drop[k], 1);
}
async function pluginReassign(input, output) { output.messages = []; } // MiniMax's counterexample
async function pluginF9(input, output) { // the stand-in of F9: copies into a writable array, removes, hands the copy back
  output.messages = output.messages.slice().filter((m) => !isEmptyAssistant(m));
}
async function pluginReplaceStyle(input, output) { // never touches the array it was handed; assigns a new one
  output.messages = output.messages.filter((m) => !isEmptyAssistant(m));
}

// v2 grades the value signatures of the result against the canonical list
async function grade(plugin, reading, build, canonical) {
  const messages = build();
  const output = { messages };
  await plugin({}, output);
  const result = reading === "output.messages" ? output.messages : messages; // reading R versus reading S
  const actual = Array.isArray(result) ? result.map((m) => S(m)) : ["not an array"];
  return {
    verdict: same(actual, canonical) ? "PASS" : "FAIL",
    supplied: ids(messages),
    handed: ids(output.messages),
  };
}
const readings = ["output.messages", "the supplied array"];
async function scenario(title, build, canonical, plugins) {
  console.log(title);
  for (const [name, plugin] of plugins) {
    for (const reading of readings) {
      const g = await grade(plugin, reading, build, canonical);
      console.log(name.padEnd(18), "| reading:", reading.padEnd(19), "| verdict:", g.verdict,
        "| supplied array after:", g.supplied.padEnd(10), "| output.messages after:", g.handed);
    }
  }
}

await scenario("=== Scenario 1: messages = Object.freeze([a]), a an empty assistant message; expected = keep (A6, R4) ===",
  () => Object.freeze([freshA()]), [S(freshA())],
  [["pluginUntouched", pluginUntouched], ["pluginReassign", pluginReassign], ["pluginF9", pluginF9]]);

await scenario("=== Scenario 2: messages = [a, b], a writable array; the contract removes a (R1) ===",
  () => [freshA(), freshB()], [S(freshB())],
  [["pluginInPlace", pluginInPlace], ["pluginReplaceStyle", pluginReplaceStyle]]);

console.log("");
console.log("S(a) =", JSON.stringify(S(freshA())));
