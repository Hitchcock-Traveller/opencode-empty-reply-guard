// v6-realm-papers.mjs — papers under L.1 of spec v6 (secretariat, round 7). Not part of the facility.
// Run from the repository root:  node exam\facility\rounds\round7\v6-realm-papers.mjs
// For each paper: the verdict of the source scanner, then what happens when it is evaluated in the
// restricted realm, then (when it is evaluated) a reading of its values against the prototypes the
// facility kept and the predicates of node:util types. The reading of the values here is written for
// this probe; it is not the validator.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { types } from "node:util";
import { makeRealm, evaluatePaper } from "./v6-realm-init.mjs";
import { scanPaperSource } from "./v6-source-scanner-probe.mjs";

const predicates = Object.keys(types).filter((k) => k.startsWith("is") && typeof types[k] === "function");
const readValues = (realm, paper) => {
  const OP = realm.kept.objectPrototype, AP = realm.kept.arrayPrototype;
  const bad = [], seen = new Set();
  const visit = (v, path) => {
    const t = typeof v;
    if (v === null || t === "undefined" || t === "string" || t === "number" || t === "boolean" || t === "bigint") return;
    if (t === "function" || t === "symbol") { bad.push(path + ": a " + t); return; }
    if (seen.has(v)) return;
    seen.add(v);
    const proto = Object.getPrototypeOf(v), isArray = Array.isArray(v);
    if (isArray ? proto !== AP : !(proto === OP || proto === null)) bad.push(path + ": the prototype is neither the realm's " + (isArray ? "Array.prototype" : "Object.prototype") + " nor null");
    const named = predicates.filter((p) => { try { return types[p](v) === true; } catch (e) { return false; } });
    if (named.length) bad.push(path + ": named by " + named.join(", "));
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== "string") { bad.push(path + ": a symbol key"); continue; }
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (d && "value" in d) visit(d.value, path + "[" + JSON.stringify(k) + "]");
    }
  };
  if (!paper || typeof paper !== "object") return ["paper: not an object (" + String(paper) + ")"];
  if (!Array.isArray(paper.cases)) return ["paper.cases: not an array"];
  paper.cases.forEach((c, i) => { if (c && Array.isArray(c.messages)) visit(c.messages, "cases[" + i + "].messages"); else bad.push("cases[" + i + "].messages: not an array"); });
  return bad;
};
const verdict = (source) => {
  const scan = scanPaperSource(source);
  if (!scan.ok) return "INVALID by the source scanner (" + scan.reason + ", line " + scan.line + ", column " + scan.column + ")";
  const realm = makeRealm();
  let paper;
  try { paper = evaluatePaper(realm, source, { timeout: 5000 }); }
  catch (e) { return "INVALID: the evaluation threw " + (e && e.name) + ": " + (e && e.message); }
  if (paper === undefined || paper === null) return "INVALID: paper is not readable (" + String(paper) + ")";
  const bad = readValues(realm, paper);
  return bad.length ? "INVALID: a value is not supported -> " + bad.join("; ") : "valid (" + paper.cases.length + " case" + (paper.cases.length === 1 ? "" : "s") + ")";
};
const oneCase = (state) => `const state = ${state};\n`
  + `const messages = [{ info: { id: "a", role: "assistant" }, parts: [{ id: "p", type: "custom", state }] }];\n`
  + `const expected = [{ id: "a", action: "keep", sent_parts: ["p"] }];\n`
  + `paper = { cases: [{ messages, expected }] };`;

console.log("node " + process.version);
console.log("## P1 the three papers of MiniMax's K.6 item 5 probe (rounds/round7/minimax-probe-k6-5-paper-*.mjs), as papers of C7 (v6)");
console.log("   (their export declarations are replaced by plain declarations and the assignment of paper is appended)");
for (const name of ["eval", "function", "import"]) {
  const file = "minimax-probe-k6-5-paper-" + name + ".mjs";
  const module = readFileSync(new URL(file, import.meta.url), "utf8");
  const source = module.replace(/^export const /gm, "const ") + "\npaper = { cases: [{ messages, expected }] };\n";
  console.log("  [" + name + " path] " + file + "\n      " + verdict(source));
}

console.log("## P2 the counterexamples of rounds 6 and 7 and the fixture kinds of F16, each as a one-case paper");
const fixtures = [
  ["DeepSeek K.6.5: an instance of a class with a private field, written in the paper", oneCase("new (class { #x = 0; constructor() { Object.defineProperty(this, \"x\", { get: () => { this.#x++; return 1; }, enumerable: true, configurable: true }); } })()")],
  ["Kimi K.1: a WebAssembly.Global", oneCase("new WebAssembly.Global({ value: \"i32\", mutable: true }, 1)")],
  ["Kimi round 6 (K.1 example 1): a Map", oneCase("new Map([[\"x\", 1]])")],
  ["a Proxy", oneCase("new Proxy({}, {})")],
  ["a function", oneCase("function f() {}")],
  ["a Date", oneCase("new Date()")],
  ["a Uint8Array", oneCase("new Uint8Array(1)")],
  ["a WeakRef", oneCase("new WeakRef({})")],
  ["a symbol", oneCase("Symbol(\"s\")")],
  ["a boxed Number: Object(1)", oneCase("Object(1)")],
  ["an arguments object", oneCase("(function () { return arguments; })(1)")],
  ["a generator object", oneCase("(function* () { yield 1; })()")],
  ["an async generator object", oneCase("(async function* () { yield 1; })()")],
  ["a promise", oneCase("(async function () {})()")],
  ["an Error instance that a getter of the paper caught", oneCase("(function () { try { null.x; } catch (e) { return e; } })()")],
  ["F9: a frozen array (valid)", oneCase("Object.freeze([1, 2])")],
  ["an object whose prototype is null (valid)", oneCase("Object.create(null)")],
  ["an ordinary object (valid)", oneCase("{ x: 1 }")],
  ["a getter that returns a number (valid)", oneCase("{ get x() { return 1; } }")],
  ["F7: a getter that throws an object with a name and a message (valid)", oneCase("{ get x() { throw { name: \"TypeError\", message: \"boom\" }; } }")],
  ["a getter that throws with the TypeError constructor of the realm", oneCase("{ get x() { throw new TypeError(\"boom\"); } }")],
  ["a paper that assigns nothing to paper", "const a = 1;"],
  ["a paper that is not strict-safe: an assignment to an undeclared name", "notDeclared = 1;\npaper = { cases: [] };"],
];
for (const [label, source] of fixtures) console.log("  " + label + "\n      " + verdict(source));

console.log("## P3 a paper with the cases of F7, F9 and F19, evaluated and read; then a plugin of the host at work on it");
const realm = makeRealm();
const paper = evaluatePaper(realm, `const frozen = Object.freeze([1, 2]);
const throwing = { get x() { throw { name: "TypeError", message: "boom" }; } };
const cycle = { id: "c" }; cycle.up = cycle;
const empty = { info: { id: "a", role: "assistant" }, parts: [] };
const messages = [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "custom", state: frozen }, { id: "q", type: "custom", state: throwing }, { id: "c", type: "custom", state: cycle }, { id: "n", type: "custom", state: Object.create(null) }] }];
const expected = [{ id: "m", action: "keep", sent_parts: ["p", "q", "c", "n"] }];
paper = { cases: [{ messages, expected }, { messages: [empty], expected: [{ id: "a", action: "remove" }] }] };`);
console.log("  reading of the values: " + (readValues(realm, paper).join("; ") || "nothing unsupported"));
console.log("  the prototypes are the ones kept at the initialisation: message " + (Object.getPrototypeOf(paper.cases[0].messages[0]) === realm.kept.objectPrototype)
  + ", parts " + (Object.getPrototypeOf(paper.cases[0].messages[0].parts) === realm.kept.arrayPrototype)
  + ", and not the host's: " + (Object.getPrototypeOf(paper.cases[0].messages[0]) !== Object.prototype));
const part = paper.cases[0].messages[0].parts;
console.log("  the getter that throws, read from the host: " + (() => { try { part[1].state.x; return "returned"; } catch (e) { return e.name + ": " + e.message; } })());
console.log("  the cycle: parts[2].state.up === parts[2].state = " + (part[2].state.up === part[2].state));
console.log("  Object.isFrozen(parts[0].state) = " + Object.isFrozen(part[0].state) + "; Object.getPrototypeOf(parts[3].state) = " + Object.getPrototypeOf(part[3].state));
const hook = async (_input, output) => {                      // a plugin of the host: it reads with the host's built-ins
  const kept = output.messages.filter((m) => !(m.info.role === "assistant" && Array.isArray(m.parts) && m.parts.length === 0));
  output.messages.length = 0;
  for (const m of kept) output.messages.push(m);
  return output;
};
const output = { messages: paper.cases[1].messages };
(async () => {
  await hook({}, output);
  console.log("  after a plugin of the host ran on the second case: output.messages.length = " + output.messages.length + "; Array.isArray(output.messages) = " + Array.isArray(output.messages));

  console.log("## P4 inherited state, both directions (the self-check of L.3)");
  const message = paper.cases[0].messages[0];
  console.log("  before: message.inherited = " + message.inherited);
  Object.prototype.inherited = 2;                               // direction 2: the plugin writes the prototype of the host
  console.log("  the plugin sets Object.prototype.inherited = 2 in the host; the host sees ({}).inherited = " + ({}).inherited + "; the paper's message.inherited = " + message.inherited);
  let written;
  try { Object.getPrototypeOf(message).inherited = 3; written = "assigned"; } catch (e) { written = "throws " + e.name + ": " + e.message; }
  console.log("  the plugin assigns to the prototype the message inherits from: " + written + "; message.inherited = " + message.inherited);
  try { Object.defineProperty(Object.getPrototypeOf(message), "inherited", { value: 4 }); written = "defined"; } catch (e) { written = "throws " + e.name + ": " + e.message; }
  console.log("  the plugin defines a property on that prototype: " + written + "; message.inherited = " + message.inherited);
  delete Object.prototype.inherited;
  console.log("  direction 1, the paper: " + verdict('Object.prototype.inherited = 1;\n' + oneCase("{ x: 1 }")).replace(/^INVALID/, "the paper is INVALID") + " (strict code, the realm's prototype is frozen)");
  console.log("  direction 1, a paper that goes through this to reach the realm's global object: " + verdict("const p = this;\npaper = { cases: [] };") + " (this is undefined inside the function the paper is evaluated in)");

  console.log("## P5 an accessor that throws with a constructor the realm does not have: what the two reads of K.2 would record");
  for (const [label, state] of [["throw { name: \"TypeError\", message: \"boom\" }", "{ get x() { throw { name: \"TypeError\", message: \"boom\" }; } }"], ["throw new TypeError(\"boom\")", "{ get x() { throw new TypeError(\"boom\"); } }"], ["throw new Error(\"boom\")", "{ get x() { throw new Error(\"boom\"); } }"]]) {
    const r = makeRealm();
    let text;
    try {
      const p = evaluatePaper(r, oneCase(state));
      const read = () => { try { p.cases[0].messages[0].parts[0].state.x; return "returned"; } catch (e) { return e.name + ": " + e.message; } };
      text = "read 1: " + read() + "; read 2: " + read();
    } catch (e) { text = "the evaluation threw " + e.name + ": " + e.message; }
    console.log("  a getter with `" + label + "` => " + text);
  }
  console.log("## P6 a plugin that builds a result object in the host: what it inherits");
  const hostMessage = { info: { id: "m", role: "assistant" }, parts: [] };
  const realmMessage = paper.cases[0].messages[0];
  Object.prototype.inherited = 2;
  console.log("  with Object.prototype.inherited = 2 in the host: a message made by the plugin (host realm) reads .inherited = " + hostMessage.inherited
    + "; a message of the paper (the realm of the paper) reads .inherited = " + realmMessage.inherited);
  console.log("  own keys of the host's Object.prototype with and without the property: " + JSON.stringify(Reflect.ownKeys(Object.prototype)) + " ("
    + Reflect.ownKeys(Object.prototype).length + ") vs " + (Reflect.ownKeys(Object.prototype).length - 1) + " before the plugin wrote it");
  delete Object.prototype.inherited;
  const sloppyPlugin = new Function("m", "Object.getPrototypeOf(m).inherited = 3; return m.inherited;");
  console.log("  a plugin written as sloppy code assigns to the prototype a paper's message inherits from: returns " + sloppyPlugin(paper.cases[0].messages[0]) + " (the write is ignored, nothing is thrown)");

  console.log("## P7 a JSON paper parsed by the JSON.parse of the realm (the text is embedded in the script; nothing of the host is passed in)");
  const jsonRealm = makeRealm();
  const text = JSON.stringify({ cases: [{ messages: [{ info: { id: "a", role: "assistant" }, parts: [] }], expected: [{ id: "a", action: "remove" }] }] });
  const parsed = vm.runInContext(`(function () {\n"use strict";\nreturn JSON.parse(${JSON.stringify(text)});\n})()`, jsonRealm.context, { filename: "json-paper.js" });
  console.log("  the object's prototype is the realm's Object.prototype: " + (Object.getPrototypeOf(parsed) === jsonRealm.kept.objectPrototype)
    + "; cases is an array whose prototype is the realm's Array.prototype: " + (Object.getPrototypeOf(parsed.cases) === jsonRealm.kept.arrayPrototype)
    + "; host Array.isArray(parsed.cases): " + Array.isArray(parsed.cases)
    + "; host JSON.stringify(parsed) equals the text: " + (JSON.stringify(parsed) === text)
    + "; the own names of the context object on the host side: " + JSON.stringify(Object.getOwnPropertyNames(jsonRealm.sandbox)));

  console.log("## P8 the paper printed in L.1, The format of a JavaScript paper, as it stands there");
  const formatRealm = makeRealm();
  const formatPaper = evaluatePaper(formatRealm, `const frozen = Object.freeze([1, 2]);
const throwing = { get x() { throw { name: "TypeError", message: "boom" }; } };
const messages = [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "custom", state: frozen }, { id: "q", type: "custom", state: throwing }] }];
const expected = [{ id: "m", action: "keep", sent_parts: ["p", "q"] }];
paper = { cases: [{ messages, expected }] };`);
  const parts = formatPaper.cases[0].messages[0].parts;
  console.log("  " + verdict(`const frozen = Object.freeze([1, 2]);
const throwing = { get x() { throw { name: "TypeError", message: "boom" }; } };
const messages = [{ info: { id: "m", role: "assistant" }, parts: [{ id: "p", type: "custom", state: frozen }, { id: "q", type: "custom", state: throwing }] }];
const expected = [{ id: "m", action: "keep", sent_parts: ["p", "q"] }];
paper = { cases: [{ messages, expected }] };`)
    + "; Object.isFrozen(parts[0].state) = " + Object.isFrozen(parts[0].state) + "; reading state.x of the second part: " + (() => { try { parts[1].state.x; return "returned"; } catch (e) { return "throws " + e.name + ": " + e.message; } })()
    + "; JSON.stringify(messages) from the host: " + (() => { try { return JSON.stringify(formatPaper.cases[0].messages); } catch (e) { return "throws " + e.name + ": " + e.message + " (the getter is read by the serialisation)"; } })());
})();
