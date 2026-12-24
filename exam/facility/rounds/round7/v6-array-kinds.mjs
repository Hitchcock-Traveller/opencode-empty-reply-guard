// v6-array-kinds.mjs — probe for L.2, L.3 and L.4 of spec v6 (secretariat, round 7). Not part of the facility.
// Run from the repository root:  node exam\facility\rounds\round7\v6-array-kinds.mjs
// For every kind of array and every in-place mutation, in strict code and in sloppy code: does it throw,
// and is the array changed when it has thrown or returned?
import { types } from "node:util";
import { makeRealm, evaluatePaper } from "./v6-realm-init.mjs";

const realm = makeRealm();
const api = evaluatePaper(realm, `
const msg = (id) => ({ info: { id, role: "assistant" }, parts: [] });
const make = (kind) => {
  const a = [msg("p"), msg("q"), msg("r")];
  if (kind === "frozen") return Object.freeze(a);
  if (kind === "F13: index 2 not writable, not configurable") { Object.defineProperty(a, 2, { writable: false, configurable: false }); return a; }
  if (kind === "I.6.2: index 1 not writable, configurable") { Object.defineProperty(a, 1, { writable: false }); return a; }
  if (kind === "sealed") return Object.seal(a);
  if (kind === "not extensible") return Object.preventExtensions(a);
  if (kind === "index 0 held by a getter") { Object.defineProperty(a, 0, { get: () => msg("p"), enumerable: true, configurable: true }); return a; }
  if (kind === "frozen, index 0 held by a getter") { Object.defineProperty(a, 0, { get: () => msg("p"), enumerable: true, configurable: true }); return Object.freeze(a); }
  return a;
};
paper = { make, msg };`);
const snapshot = (a) => a.length + ":" + Array.from({ length: a.length }, (_, i) => ((i in a) ? (a[i] && a[i].info ? a[i].info.id : String(a[i])) : "<hole>")).join(",");
const bodies = {
  "splice(0, 1)": "a.splice(0, 1);",
  "splice(1, 1)": "a.splice(1, 1);",
  "shift()": "a.shift();",
  "pop()": "a.pop();",
  "push(x)": "a.push(x);",
  "unshift(x)": "a.unshift(x);",
  "reverse()": "a.reverse();",
  "overwrite and shorten (remove the first)": "for (let i = 0; i < a.length - 1; i++) a[i] = a[i + 1]; a.length -= 1;",
  "a.length = a.length - 1": "a.length = a.length - 1;",
  "a[0] = x": "a[0] = x;",
};
const kinds = ["ordinary", "frozen", "F13: index 2 not writable, not configurable", "I.6.2: index 1 not writable, configurable", "sealed", "not extensible", "index 0 held by a getter", "frozen, index 0 held by a getter"];
console.log("node " + process.version);
console.log("## A1 for each kind of array [p, q, r] and each mutation: strict code -> outcome, changed? | sloppy code -> outcome, changed?");
console.log("   (a fresh array of the kind for every cell; `changed` compares length, holes and the ids of the elements before and after)");
const summary = {};
for (const kind of kinds) {
  console.log("  [" + kind + "]");
  summary[kind] = { cells: 0, returnedChanged: 0, threwUnchanged: 0, threwChanged: 0, returnedUnchanged: 0 };
  for (const [name, body] of Object.entries(bodies)) {
    const cell = (strict) => {
      const a = api.make(kind), before = snapshot(a);
      let outcome;
      try { (strict ? new Function("a", "x", '"use strict";' + body) : new Function("a", "x", body))(a, api.msg("x")); outcome = "returns"; }
      catch (e) { outcome = "throws " + e.name; }
      const changed = snapshot(a) !== before;
      const s = summary[kind]; s.cells++;
      if (outcome === "returns") { if (changed) s.returnedChanged++; else s.returnedUnchanged++; } else if (changed) s.threwChanged++; else s.threwUnchanged++;
      return outcome + ", " + (changed ? "CHANGED to " + snapshot(a) : "unchanged");
    };
    console.log("    " + name.padEnd(42) + " strict: " + cell(true).padEnd(52) + " | sloppy: " + cell(false));
  }
}
console.log("## A2 the same, counted: cells | returned and changed | threw and unchanged | threw and CHANGED (a failure that is not atomic) | returned and unchanged");
for (const kind of kinds) { const s = summary[kind]; console.log("  " + kind.padEnd(42) + " " + [s.cells, s.returnedChanged, s.threwUnchanged, s.threwChanged, s.returnedUnchanged].join(" | ")); }

console.log("## A3 an array iterator, when the three aliases are left in place: is it named by a predicate of node:util types?");
const free = makeRealm({ noIteratorAliases: false });
const iterator = evaluatePaper(free, "const it = [1, 2].values(); Object.setPrototypeOf(it, Object.prototype); paper = { it };").it;
const predicates = Object.keys(types).filter((k) => k.startsWith("is") && typeof types[k] === "function");
const named = predicates.filter((p) => { try { return types[p](iterator) === true; } catch (e) { return false; } });
const hostNext = Object.getPrototypeOf([][Symbol.iterator]());
console.log("  made: " + (iterator && typeof iterator) + "; prototype is the realm's Object.prototype: " + (Object.getPrototypeOf(iterator) === free.kept.objectPrototype)
  + "; own keys " + JSON.stringify(Reflect.ownKeys(iterator)) + "; named by: " + (named.length ? named.join(", ") : "NONE"));
let advanced = "not tried";
try { hostNext.next.call(iterator); advanced = "advanced by the host's Array Iterator next: " + JSON.stringify(hostNext.next.call(iterator)); } catch (e) { advanced = "the host's next throws " + e.name; }
console.log("  hidden state of the iterator: " + advanced);

console.log("## A4 an accessor property with neither a getter nor a setter (L.4)");
const none = evaluatePaper(realm, "const o = { a: 1 }; Object.defineProperty(o, \"x\", { get: undefined, set: undefined, enumerable: true, configurable: true }); paper = { o };").o;
const d = Object.getOwnPropertyDescriptor(none, "x");
console.log("  descriptor: " + JSON.stringify({ enumerable: d.enumerable, configurable: d.configurable, hasGet: typeof d.get, hasSet: typeof d.set }) + "; reading o.x gives " + none.x
  + " (typeof " + typeof none.x + "); \"x\" in o = " + ("x" in none) + "; Object.keys(o) = " + JSON.stringify(Object.keys(none)));
console.log("  assigning o.x = 1 in strict code: " + (() => { try { new Function("o", '"use strict";o.x = 1;')(none); return "returns"; } catch (e) { return "throws " + e.name; } })()
  + "; in sloppy code: " + (() => { try { new Function("o", "o.x = 1;")(none); return "returns"; } catch (e) { return "throws " + e.name; } })() + "; o.x reads " + none.x + " afterwards");
