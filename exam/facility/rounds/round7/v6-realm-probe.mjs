// v6-realm-probe.mjs — the probe of L.1 (spec v6), secretariat, round 7. Not part of the facility.
// Run from the repository root:  node exam\facility\rounds\round7\v6-realm-probe.mjs
// Answers, on Node v24.18.0, the questions L.1 has to answer before it is written.
import vm from "node:vm";
import util, { types } from "node:util";
import { makeRealm, evaluatePaper } from "./v6-realm-init.mjs";

const out = (s) => console.log(s);
const show = (v) => {
  const t = typeof v;
  if (t === "string") return "string " + JSON.stringify(v.length > 90 ? v.slice(0, 90) + "..." : v);
  if (t === "function") return "function";
  if (v === null) return "null";
  if (t === "object") return Array.isArray(v) ? "array(" + v.length + ")" : "object";
  return t + " " + String(v);
};
// One strict expression of the paper's own code: inside the function the facility evaluates the paper in.
const attempt = (realm, src, sloppy = false) => {
  try {
    const v = sloppy ? vm.runInContext(src, realm.context, { filename: "probe-sloppy.js" })
                     : vm.runInContext(`(function () {\n"use strict";\nreturn (${src});\n})()`, realm.context, { filename: "probe.js" });
    return "ok: " + show(v);
  } catch (e) { return "throws " + (e && e.name) + ": " + (e && e.message); }
};

out("node " + process.version);
const realm = makeRealm();

// ---------------------------------------------------------------- Q1 what can be deleted
out("\n## Q1 own properties of the realm's global object: kept, deleted, made undefined, stuck");
const L = realm.initLog;
out("kept (" + L.kept.length + "): " + L.kept.join(" "));
out("deleted (" + L.deleted.length + ")");
out("madeUndefined (" + L.madeUndefined.length + "): " + L.madeUndefined.join(" "));
out("stuck (" + L.stuck.length + "): " + L.stuck.join(" "));
out("deleted, in groups:");
const groups = {
  "the list of L.1 names Map Set WeakMap WeakSet Proxy Reflect Symbol Date RegExp Promise": ["Map", "Set", "WeakMap", "WeakSet", "Proxy", "Reflect", "Symbol", "Date", "RegExp", "Promise"],
  "error types": ["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "EvalError", "URIError", "AggregateError", "SuppressedError"],
  "typed arrays": ["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float16Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array"],
  "buffers and views": ["ArrayBuffer", "SharedArrayBuffer", "DataView", "Atomics"],
  "WebAssembly": ["WebAssembly"],
  "Intl": ["Intl"],
  "eval Function GeneratorFunction AsyncFunction": ["eval", "Function", "GeneratorFunction", "AsyncFunction", "AsyncGeneratorFunction"],
  "others": ["globalThis", "BigInt", "queueMicrotask", "structuredClone", "setTimeout", "console", "global", "process", "require", "module", "exports", "Buffer", "URL", "TextEncoder", "WeakRef", "FinalizationRegistry", "Iterator", "DisposableStack", "AsyncDisposableStack", "escape", "unescape", "encodeURIComponent", "decodeURIComponent", "encodeURI", "decodeURI", "parseInt", "parseFloat", "isFinite", "isNaN"],
  "kept on purpose": ["Object", "Array", "JSON", "Number", "String", "Boolean", "Math", "undefined", "NaN", "Infinity"],
};
for (const [name, keys] of Object.entries(groups)) {
  const uniq = [...new Set(keys)];
  out("  " + name + ":");
  for (const k of uniq) out("    " + k.padEnd(22) + (L.deleted.includes(k) ? "deleted" : L.kept.includes(k) ? "KEPT" : L.stuck.includes(k) ? "STUCK (not deletable)" : L.madeUndefined.includes(k) ? "made undefined" : "not an own name of the global"));
}
out("left on the global after the initialisation (" + L.left.length + "): " + L.left.join(" "));
out("constructor properties silenced: " + L.silenced + "; failed: " + L.silenceFailed.length);
out("objects frozen: " + L.frozen + " of " + L.reachable + " reached");
out("Object.isFrozen(Object.prototype) = " + vm.runInContext("Object.isFrozen(Object.prototype)", realm.context)
  + "; Object.isFrozen(Array.prototype) = " + vm.runInContext("Object.isFrozen(Array.prototype)", realm.context)
  + "; Object.isFrozen(Object) = " + vm.runInContext("Object.isFrozen(Object)", realm.context));

// ---------------------------------------------------------------- Q2 paths after the initialisation
out("\n## Q2 after the initialisation: what the realm still reaches (strict expressions)");
const paths = [
  ["typeof eval", "typeof eval"],
  ["typeof Function", "typeof Function"],
  ["typeof process", "typeof process"],
  ["typeof require", "typeof require"],
  ["typeof module", "typeof module"],
  ["typeof WebAssembly", "typeof WebAssembly"],
  ["typeof Symbol", "typeof Symbol"],
  ["typeof Reflect", "typeof Reflect"],
  ["typeof Proxy", "typeof Proxy"],
  ["typeof Map", "typeof Map"],
  ["typeof Promise", "typeof Promise"],
  ["typeof globalThis", "typeof globalThis"],
  ["typeof setTimeout", "typeof setTimeout"],
  ["typeof Buffer", "typeof Buffer"],
  ["typeof global", "typeof global"],
  ["(function () {}).constructor", "(function () {}).constructor"],
  ["Object.getPrototypeOf(function () {}).constructor   [Function.prototype.constructor]", "Object.getPrototypeOf(function () {}).constructor"],
  ["({}).constructor", "({}).constructor"],
  ["Object.prototype.constructor", "Object.prototype.constructor"],
  ["Array.prototype.constructor", "Array.prototype.constructor"],
  ["Object.constructor", "Object.constructor"],
  ["Array.constructor", "Array.constructor"],
  ["JSON.constructor", "JSON.constructor"],
  ["Math.constructor", "Math.constructor"],
  ["Number.constructor", "Number.constructor"],
  ["(function* () {}).constructor", "(function* () {}).constructor"],
  ["(async function () {}).constructor", "(async function () {}).constructor"],
  ["(async function* () {}).constructor", "(async function* () {}).constructor"],
  ["Object.getOwnPropertySymbols", "Object.getOwnPropertySymbols"],
  ["typeof [].values", "typeof [].values"],
  ["typeof [].keys", "typeof [].keys"],
  ["typeof [].entries", "typeof [].entries"],
  ["typeof Object.getOwnPropertyNames", "typeof Object.getOwnPropertyNames"],
  ["typeof Object.defineProperty", "typeof Object.defineProperty"],
  ["typeof Object.freeze", "typeof Object.freeze"],
  ["typeof Object.setPrototypeOf", "typeof Object.setPrototypeOf"],
  ["typeof Object.create", "typeof Object.create"],
  ["typeof JSON.stringify", "typeof JSON.stringify"],
  ["typeof [].map", "typeof [].map"],
  ["typeof [].push", "typeof [].push"],
  ["[...[1, 2]] (the iterator of the array still works)", "[...[1, 2]]"],
  ["Object.isFrozen((function* () {}))", "Object.isFrozen(function* () {})"],
];
for (const [label, src] of paths) out("  " + label.padEnd(72) + " => " + attempt(realm, src));

out("\n## Q2b the same, through a sloppy function (the paper is evaluated strict; this is the worst case)");
const sloppyPaths = [
  ["(function () { return this; })()  is the global proxy", "(function () { return this; })()"],
  ["(function () { return this; })().constructor", "(function () { return this; })().constructor"],
  ["(function () { return this; })().constructor.constructor(\"return typeof process\")()", "(function () { return this; })().constructor.constructor(\"return typeof process\")()"],
  ["Object.getPrototypeOf((function () { return this; })()).constructor", "Object.getPrototypeOf((function () { return this; })()).constructor"],
  ["Object.getPrototypeOf(Object.getPrototypeOf((function () { return this; })()))", "Object.getPrototypeOf(Object.getPrototypeOf((function () { return this; })()))"],
  ["(function () { return this; })().__proto__", "(function () { return this; })().__proto__"],
  ["Object.getOwnPropertyNames((function () { return this; })())", "Object.getOwnPropertyNames((function () { return this; })())"],
  ["(function () { return this; })().eval", "(function () { return this; })().eval"],
  ["(function () { 'use strict'; return this; })()", "(function () { 'use strict'; return this; })()"],
];
for (const [label, src] of sloppyPaths) out("  " + label.padEnd(96) + " => " + attempt(realm, src, true));

out("\n## Q2c the host side of the context object: what the host sees on the sandbox");
out("  null-prototype sandbox: own names = " + JSON.stringify(Object.getOwnPropertyNames(realm.sandbox))
  + "; prototype = " + (Object.getPrototypeOf(realm.sandbox) === null ? "null" : "not null"));

out("\n## Q2d for comparison: a context made on a plain { } object, and the initialisation run as above");
const plain = makeRealm({ nullProtoSandbox: false });
for (const [label, src] of sloppyPaths.slice(0, 8)) out("  " + label.padEnd(96) + " => " + attempt(plain, src, true));
out("  plain sandbox: own names on the host side = " + JSON.stringify(Object.getOwnPropertyNames(plain.sandbox)));

out("\n## Q2e dynamic import() from inside the realm");
for (const [name, r] of [["afterEvaluate", realm], ["plain", plain]]) {
  vm.runInContext(`"use strict";\nvar __importResult = "not settled";\n(async () => {\n  try { const m = await import("data:text/javascript,export default 1"); __importResult = "imported: default is " + typeof m.default; }\n  catch (e) { __importResult = "rejected: " + (e && e.name) + ": " + (e && e.message); }\n})();`, r.context, { filename: "probe-import.js" });
  out("  [" + name + "] " + vm.runInContext("__importResult", r.context));
}

out("\n## Q2f the chain above the realm's global object, from a sloppy function (the host says which functions these are)");
const chainSrc = `(() => {
  const levels = [];
  let o = (function () { return this; })();
  for (let i = 0; i < 6 && o !== null; i++) {
    let names = []; try { names = Object.getOwnPropertyNames(o); } catch (e) { names = ["throws " + e.name]; }
    let c, cc; try { c = o.constructor; } catch (e) { c = "throws " + e.name; }
    try { cc = o.constructor && o.constructor.constructor; } catch (e) { cc = "throws " + e.name; }
    let about = null;
    if (typeof c === "function") {
      let source = ""; try { source = String(c); } catch (e) { source = "throws " + e.name; }
      about = { length: c.length, ownNames: Object.getOwnPropertyNames(c), prototypeIsRealmObjectPrototype: c.prototype === Object.prototype, prototypeIsRealmArrayPrototype: c.prototype === Array.prototype, source: source.length > 120 ? source.slice(0, 120) + "..." : source };
    }
    levels.push({ level: i, ownNames: names.length > 12 ? names.length + " names" : names, isArray: Array.isArray(o), isFrozen: Object.isFrozen(o), constructor: c, constructorOfConstructor: cc, about });
    o = Object.getPrototypeOf(o);
  }
  levels.push({ level: "above the last", ownNames: o === null ? "null" : "not null" });
  return levels;
})()`;
const which = (v) => {
  if (typeof v === "string" && v.startsWith("throws")) return v;
  if (typeof v !== "function") return typeof v;
  if (v === Object) return "a FUNCTION: the host's Object";
  if (v === realm.kept.object) return "the realm's Object";
  if (v === Array) return "a FUNCTION: the host's Array";
  if (v === realm.kept.array) return "the realm's Array";
  return "a FUNCTION: " + (v.name || "(anonymous)") + " of neither realm's Object nor Array";
};
for (const [name, r] of [["null-prototype sandbox", realm], ["plain { } sandbox", plain]]) {
  const levels = vm.runInContext(chainSrc, r.context, { filename: "probe-chain.js" });
  out("  [" + name + "]");
  for (const l of levels) {
    const plainFields = l.constructor === undefined ? JSON.stringify(l).replace(/[{}"]/g, "") : "level " + l.level + " | own names " + JSON.stringify(l.ownNames) + " | isArray " + l.isArray + " | isFrozen " + l.isFrozen
      + " | constructor = " + which(l.constructor) + " | constructor.constructor = " + which(l.constructorOfConstructor) + (l.about ? " | the constructor function: " + JSON.stringify(l.about) : "");
    out("    " + plainFields);
  }
}

out("\n## Q2g names that are not own properties of the global object: can the realm still resolve them?");
out("  " + ["Temporal", "ShadowRealm", "performance", "fetch", "crypto", "setImmediate", "setInterval", "URLSearchParams", "TextDecoder", "AbortController", "Event", "DOMException", "Response", "navigator", "atob", "reportError", "Iterator", "DisposableStack", "console"]
  .map((n) => n + ":" + vm.runInContext(`"use strict";\ntypeof ${n}`, realm.context)).join("  "));

out("\n## Q2h the paper's own code (strict, inside the function the facility evaluates it in): can it obtain the global object?");
out("  top-level this                      => " + attempt(realm, "this"));
out("  typeof this                         => " + attempt(realm, "typeof this"));
out("  (function () { return this; })()   => " + attempt(realm, "(function () { return this; })()"));
out("  (() => this)()                     => " + attempt(realm, "(() => this)()"));
out("  typeof globalThis                   => " + attempt(realm, "typeof globalThis"));
out("  this.constructor                    => " + attempt(realm, "this && this.constructor"));
out("  global object's own constructor, from outside the paper (sloppy run): " + attempt(realm, "Object.getOwnPropertyDescriptor(Object.getPrototypeOf((function () { return this; })()), \"constructor\").value", true)
  + " | init log: globalConstructorSilenced = " + realm.initLog.globalConstructorSilenced);

out("\n## Q2i what the function wrapper is worth: the paper written as a strict Script WITHOUT it, top-level this being the global object");
for (const [name, r] of [["null-prototype sandbox", realm], ["plain { } sandbox", plain]]) {
  out("  [" + name + "] this.constructor.constructor(\"return typeof process\")()  => " + (() => {
    try { return "ok: " + show(vm.runInContext(`"use strict";\nthis.constructor.constructor("return typeof process")()`, r.context, { filename: "probe-unwrapped.js" })); }
    catch (e) { return "throws " + (e && e.name) + ": " + (e && e.message); }
  })());
}

// ---------------------------------------------------------------- Q3 eval after deletion
out("\n## Q3 after globalThis.eval is deleted, a direct call of eval");
out("  strict: eval(\"1 + 1\")            => " + attempt(realm, "eval(\"1 + 1\")"));
out("  sloppy: eval(\"1 + 1\")            => " + attempt(realm, "eval(\"1 + 1\")", true));
out("  strict: var f = eval              => " + attempt(realm, "(() => { const f = eval; return typeof f; })()"));
out("  strict: Function(\"return 1\")()   => " + attempt(realm, "Function(\"return 1\")()"));

// ---------------------------------------------------------------- Q4 frozen prototypes
out("\n## Q4 after the freeze, a write to Object.prototype");
out("  strict: Object.prototype.x = 1                         => " + attempt(realm, "(() => { Object.prototype.x = 1; return \"assigned\"; })()"));
out("  strict: Object.defineProperty(Object.prototype, \"y\", { value: 1 }) => " + attempt(realm, "(() => { Object.defineProperty(Object.prototype, \"y\", { value: 1 }); return \"defined\"; })()"));
out("  strict: (\"x\" in {})                                    => " + attempt(realm, "(\"x\" in {})"));
out("  sloppy: Object.prototype.x = 1; (\"x\" in {})            => " + attempt(realm, "(() => { Object.prototype.x = 1; return (\"x\" in {}); })()", true));
out("  sloppy: Array.prototype.push = 1; typeof [].push         => " + attempt(realm, "(() => { Array.prototype.push = 1; return typeof [].push; })()", true));
out("  strict: delete Object.prototype.hasOwnProperty          => " + attempt(realm, "(() => { delete Object.prototype.hasOwnProperty; return \"deleted\"; })()"));

// ---------------------------------------------------------------- Q5 cross-realm values in the host
out("\n## Q5 an array and an object made in the realm, read by the host");
const paper = evaluatePaper(realm, "paper = { array: [1, \"a\", null, { b: 2 }, [3]], object: { a: 1, get g() { return 7; } }, frozen: Object.freeze([1, 2]) };");
const arr = paper.array;
out("  host Array.isArray(array)                       = " + Array.isArray(arr));
out("  host Object.getPrototypeOf(array) === the realm's Array.prototype kept at initialisation = " + (Object.getPrototypeOf(arr) === realm.kept.arrayPrototype));
out("  host Object.getPrototypeOf(array) === host Array.prototype                        = " + (Object.getPrototypeOf(arr) === Array.prototype));
out("  array instanceof Array (host)                                                 = " + (arr instanceof Array));
out("  host JSON.stringify(array)                                                    = " + JSON.stringify(arr));
out("  host JSON.stringify(object)                                                   = " + JSON.stringify(paper.object));
out("  host JSON.stringify({ array, object: paper.object })                          = " + JSON.stringify({ array: arr, object: paper.object }));
out("  host JSON.parse(JSON.stringify(array)) deep-equals                             = " + (JSON.stringify(JSON.parse(JSON.stringify(arr))) === JSON.stringify([1, "a", null, { b: 2 }, [3]])));
out("  host Array.prototype.slice.call(array)                                        = " + JSON.stringify(Array.prototype.slice.call(arr)) + " (prototype of the slice is host Array.prototype: " + (Object.getPrototypeOf(Array.prototype.slice.call(arr)) === Array.prototype) + ")");
out("  host structuredClone(array)                                                   = " + JSON.stringify(structuredClone(arr)));
out("  host [...array]                                                               = " + JSON.stringify([...arr]));
out("  host array.map(x => x)                                                        = " + JSON.stringify(arr.map((x) => x)));
out("  host Object.getPrototypeOf(object) === the realm's Object.prototype kept      = " + (Object.getPrototypeOf(paper.object) === realm.kept.objectPrototype));
out("  host Reflect.ownKeys(object)                                                  = " + JSON.stringify(Reflect.ownKeys(paper.object)));
out("  host types.isProxy(array), isProxy(object)                                    = " + types.isProxy(arr) + ", " + types.isProxy(paper.object));
out("  host Object.isFrozen(frozen)                                                  = " + Object.isFrozen(paper.frozen));
out("  host Object.prototype.toString.call(object)                                   = " + Object.prototype.toString.call(paper.object));
out("  paper itself: prototype is the realm's Object.prototype                       = " + (Object.getPrototypeOf(paper) === realm.kept.objectPrototype));

// ---------------------------------------------------------------- Q6 what can still be built in the realm
out("\n## Q6 values that can still be made inside the realm, their prototype set to the realm's Object.prototype");
out("   columns: made? | passes the prototype rule | own keys | predicates of node:util types that return true");
const candidates = `(() => {
  const op = Object.prototype;
  const out = [];
  const add = (label, make) => {
    let v, err = null, perr = null;
    try { v = make(); } catch (e) { err = e.name + ": " + e.message; }
    if (!err) { try { Object.setPrototypeOf(v, op); } catch (e) { perr = e.name + ": " + e.message; } }
    out.push({ label, err, perr, value: err ? null : v });
  };
  add("boxed Number: Object(1)", () => Object(1));
  add("boxed String: Object(\\"a\\")", () => Object("a"));
  add("boxed Boolean: Object(true)", () => Object(true));
  add("new Number(1)", () => new Number(1));
  add("array iterator: [1].values()", () => [1].values());
  add("array iterator: [1].keys()", () => [1].keys());
  add("array iterator: [1].entries()", () => [1].entries());
  add("generator object", () => (function* () { yield 1; })());
  add("async generator object", () => (async function* () { yield 1; })());
  add("promise: (async function () {})()", () => (async function () {})());
  add("arguments object (strict function)", () => (function () { return arguments; })(1));
  add("Error instance (a caught TypeError)", () => { try { null.x; } catch (e) { return e; } });
  add("function object", () => function f() {});
  add("Object.create(null)", () => Object.create(null));
  add("ordinary object", () => ({ a: 1 }));
  add("ordinary array", () => [1]);
  add("Object.prototype itself", () => Object.prototype);
  add("Array.prototype itself", () => Array.prototype);
  add("Math", () => Math);
  add("bigint 1n", () => 1n);
  add("class instance with a private field (class syntax; the source scanner is not applied here)", () => {
    const C = class { #x = 0; constructor() { Object.defineProperty(this, "x", { get: () => { this.#x++; return 1; }, enumerable: true, configurable: true }); } };
    return new C();
  });
  add("class instance without fields (class syntax; the source scanner is not applied here)", () => new (class C { constructor() { this.a = 1; } })());
  add("new Map([[\\\"x\\\", 1]])", () => new Map([["x", 1]]));
  add("new WeakMap()", () => new WeakMap());
  add("new Proxy({}, {})", () => new Proxy({}, {}));
  add("Symbol(\\\"s\\\")", () => Symbol("s"));
  add("new WebAssembly.Global({ value: \\\"i32\\\", mutable: true }, 1)", () => new WebAssembly.Global({ value: "i32", mutable: true }, 1));
  add("Promise.resolve(1)", () => Promise.resolve(1));
  add("new Date()", () => new Date());
  add("new Uint8Array(1)", () => new Uint8Array(1));
  add("Object.getOwnPropertySymbols(Object.prototype)", () => Object.getOwnPropertySymbols(Object.prototype));
  add("eval(\\\"({})\\\")", () => eval("({})"));
  add("Function(\\\"return {}\\\")()", () => Function("return {}")());
  return out;
})()`;
const list = vm.runInContext(`"use strict";\n${candidates}`, realm.context, { filename: "probe-candidates.js" });
const predicates = Object.keys(types).filter((k) => k.startsWith("is") && typeof types[k] === "function");
out("   predicates tried (" + predicates.length + "): " + predicates.join(" "));
for (const c of list) {
  if (c.err) { out("  " + c.label + "\n      NOT MADE: " + c.err); continue; }
  const v = c.value;
  const proto = (() => { try { return Object.getPrototypeOf(v) === realm.kept.objectPrototype; } catch (e) { return "throws " + e.name; } })();
  let keys; try { keys = JSON.stringify(Reflect.ownKeys(v)); } catch (e) { keys = "throws " + e.name; }
  const named = predicates.filter((p) => { try { return types[p](v) === true; } catch (e) { return false; } });
  let extra = [];
  try { WeakRef.prototype.deref.call(v); extra.push("WeakRef.prototype.deref does not throw"); } catch (e) {}
  out("  " + c.label + "\n      typeof " + typeof v + " | prototype rule " + proto + (c.perr ? " (Object.setPrototypeOf to the realm's Object.prototype throws: " + c.perr + ")" : "") + " | own keys " + keys + " | named by: " + (named.length ? named.join(", ") : "NONE") + (extra.length ? " | " + extra.join("; ") : ""));
}

// ---------------------------------------------------------------- Q7 microtasks
out("\n## Q7 microtasks the paper starts: when do they run");
const source = `paper = { later: 0 };\n(async () => { await 0; paper.later += 1; })();`;
for (const [name, opts] of [["microtaskMode afterEvaluate", {}], ["default microtask mode", { microtaskMode: "none" }]]) {
  const r = makeRealm(opts);
  const first = evaluatePaper(r, source);
  const immediately = first.later;
  await new Promise((resolve) => setImmediate(resolve));
  const afterHostTick = vm.runInContext("paper", r.context).later;
  out("  [" + name + "] paper.later read at once after the evaluation = " + immediately + "; read after the host yielded once = " + afterHostTick);
}

// ---------------------------------------------------------------- Q8 limits of the evaluation call
out("\n## Q8 what bounds the evaluation");
try { vm.runInContext('"use strict";\nwhile (true) {}', realm.context, { timeout: 200 }); out("  an endless loop: returned"); }
catch (e) { out("  an endless loop with { timeout: 200 }: " + e.name + ": " + e.message); }
try { evaluatePaper(realm, "notDeclared = 1; paper = {};"); out("  strict: an assignment to an undeclared name: returned"); }
catch (e) { out("  strict: an assignment to an undeclared name: " + e.name + ": " + e.message); }
try { evaluatePaper(realm, "#!/usr/bin/env node\npaper = {};"); out("  a leading hashbang line: returned"); }
catch (e) { out("  a leading hashbang line inside the strict function: " + e.name + ": " + e.message); }
try { evaluatePaper(realm, "const d = new Map(); paper = {};"); out("  a paper that uses Map: returned"); }
catch (e) { out("  a paper that uses Map: " + e.name + ": " + e.message); }
try { evaluatePaper(realm, "paper = undefined;"); const p = vm.runInContext("paper", realm.context); out("  a paper that leaves paper undefined: reading it gives " + show(p) + " (no exception, so the facility must test for it)"); }
catch (e) { out("  a paper that leaves paper undefined: " + e.name + ": " + e.message); }
