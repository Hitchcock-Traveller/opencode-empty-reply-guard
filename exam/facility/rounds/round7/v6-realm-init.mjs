// v6-realm-init.mjs — helper for the v6 probes of round 7 (secretariat). Not part of the facility.
// Builds a restricted realm for ONE JavaScript paper, as L.1 of spec v6 describes it, and returns
// what the facility keeps for later use. Written to be read next to v6-realm-probe.mjs.
import vm from "node:vm";

export const KEPT = ["Object", "Array", "JSON", "Number", "String", "Boolean", "Math", "undefined", "NaN", "Infinity"];

// The source of the initialisation script. It runs inside the realm before the paper and uses
// only what it binds in its first lines. `__KEEP__` is replaced by makeRealm.
export const INIT_SOURCE = String.raw`
(function () {
  var g = globalThis;
  var defineProperty = Object.defineProperty, getOwnNames = Object.getOwnPropertyNames,
      getOwnDescriptor = Object.getOwnPropertyDescriptor, freeze = Object.freeze,
      getPrototypeOf = Object.getPrototypeOf, ownKeys = Reflect.ownKeys, deleteProperty = Reflect.deleteProperty;
  var KEEP = __KEEP__;
  var hasOwn = function (o, k) { return ownKeys(o).indexOf(k) !== -1; };
  var log = { kept: [], deleted: [], madeUndefined: [], stuck: [], silenced: 0, silenceFailed: [], frozen: 0 };
  var names = getOwnNames(g);
  for (var i = 0; i < names.length; i++) {
    var k = names[i];
    if (KEEP.indexOf(k) !== -1) { log.kept.push(k); continue; }
    deleteProperty(g, k);
    if (!hasOwn(g, k)) { log.deleted.push(k); continue; }
    try {
      defineProperty(g, k, { value: undefined, writable: false, enumerable: false, configurable: false });
    } catch (e) {}
    if (hasOwn(g, k) && typeof g[k] === "undefined") log.madeUndefined.push(k); else log.stuck.push(k);
  }

  // The global object itself has an own constructor: an internal function. It is made unusable as well.
  var globalObject = getPrototypeOf(g);
  log.globalConstructorSilenced = "no global object";
  if (globalObject && hasOwn(globalObject, "constructor")) {
    try { defineProperty(globalObject, "constructor", { value: undefined, writable: false, enumerable: false, configurable: false }); log.globalConstructorSilenced = "silenced"; }
    catch (e) { log.globalConstructorSilenced = "NOT silenced: " + String(e); }
  }

  // Everything reachable from the kept built-ins, plus the prototypes that only an instance reaches.
  var seen = [];
  var visit = function (v) {
    if (v === null || (typeof v !== "object" && typeof v !== "function")) return;
    if (seen.indexOf(v) !== -1) return;
    seen.push(v);
    var p = null; try { p = getPrototypeOf(v); } catch (e) {}
    if (p) visit(p);
    var keys = []; try { keys = ownKeys(v); } catch (e) {}
    for (var j = 0; j < keys.length; j++) {
      var d = null; try { d = getOwnDescriptor(v, keys[j]); } catch (e) {}
      if (d && "value" in d) visit(d.value);          // accessors are not read
    }
  };
  for (var n = 0; n < KEEP.length; n++) {
    var b = g[KEEP[n]];
    if (b !== null && (typeof b === "object" || typeof b === "function")) visit(b);
  }
  var extra = {};
  try { extra.generatorFunction = getPrototypeOf(function* () {}); } catch (e) {}        // %GeneratorFunction.prototype%
  try { extra.asyncFunction = getPrototypeOf(async function () {}); } catch (e) {}       // %AsyncFunction.prototype%
  try { extra.asyncGeneratorFunction = getPrototypeOf(async function* () {}); } catch (e) {} // %AsyncGeneratorFunction.prototype%
  var it = null; try { it = [1].values(); } catch (e) {}
  if (it) { visit(getPrototypeOf(it)); visit(getPrototypeOf(getPrototypeOf(it))); }
  for (var key in extra) if (extra[key]) visit(extra[key]);

  // No path to a constructor that takes source text.
  for (var s = 0; s < seen.length; s++) {
    var o = seen[s];
    if (!hasOwn(o, "constructor")) continue;
    try {
      defineProperty(o, "constructor", { value: undefined, writable: false, enumerable: false, configurable: false });
      log.silenced++;
    } catch (e) { log.silenceFailed.push(String(e)); }
  }
  // No symbol can be obtained: the one method of the kept built-ins that lists them is made unusable.
  try { defineProperty(Object, "getOwnPropertySymbols", { value: undefined, writable: false, enumerable: false, configurable: false }); }
  catch (e) { log.silenceFailed.push("getOwnPropertySymbols: " + String(e)); }
  // The three names by which an array iterator can be made (option of the caller).
  if (__NO_ITERATOR_ALIASES__) {
    var aliases = ["values", "keys", "entries"];
    for (var a = 0; a < aliases.length; a++) {
      try { defineProperty(Array.prototype, aliases[a], { value: undefined, writable: false, enumerable: false, configurable: false }); }
      catch (e) { log.silenceFailed.push(aliases[a] + ": " + String(e)); }
    }
  }
  for (var f = 0; f < seen.length; f++) { try { freeze(seen[f]); log.frozen++; } catch (e) {} }

  // paper: a declared, non-configurable global of the realm, writable, until the paper assigns it.
  defineProperty(g, "paper", { value: undefined, writable: true, enumerable: true, configurable: false });
  log.left = getOwnNames(g).concat(ownKeys(g).filter(function (x) { return typeof x !== "string"; }).map(String));
  log.reachable = seen.length;
  return log;
})();
`;

// options: { nullProtoSandbox (default true), microtaskMode ("afterEvaluate" | "afterEvaluate" off), noIteratorAliases (default true) }
export function makeRealm(options = {}) {
  const nullProto = options.nullProtoSandbox !== false;
  const noAliases = options.noIteratorAliases !== false;
  const sandbox = nullProto ? Object.create(null) : {};
  const microtaskMode = options.microtaskMode === "none" ? undefined : "afterEvaluate";
  const context = microtaskMode
    ? vm.createContext(sandbox, { microtaskMode })
    : vm.createContext(sandbox);
  const source = INIT_SOURCE
    .replace("__KEEP__", JSON.stringify(KEPT))
    .replace("__NO_ITERATOR_ALIASES__", String(noAliases));
  const initLog = vm.runInContext(source, context, { filename: "v6-init.js" });
  // What the facility keeps: taken out of the realm, never from the host environment.
  const kept = vm.runInContext("({ objectPrototype: Object.prototype, arrayPrototype: Array.prototype, object: Object, array: Array })", context, { filename: "v6-keep.js" });
  return { context, sandbox, initLog, kept, nullProto, noAliases, microtaskMode: microtaskMode ?? "default" };
}

// The paper is evaluated inside one strict function: nothing of the realm's global object is the paper's `this`.
export function evaluatePaper(realm, paperSource, runOptions = {}) {
  vm.runInContext(`(function () {\n"use strict";\n${paperSource}\n})()`, realm.context, { filename: "paper.js", ...runOptions });
  return vm.runInContext("paper", realm.context, { filename: "v6-read-paper.js" });
}
