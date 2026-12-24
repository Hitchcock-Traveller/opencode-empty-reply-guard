// v6-global-names.mjs — lists the own properties of the global object of a fresh vm context. Secretariat, round 7.
// Run from the repository root:  node exam\facility\rounds\round7\v6-global-names.mjs
import vm from "node:vm";

console.log("node " + process.version);
const context = vm.createContext(Object.create(null), { microtaskMode: "afterEvaluate" });
const names = vm.runInContext("Object.getOwnPropertyNames(globalThis)", context).sort();
console.log("own properties of the global object of a fresh context: " + names.length);
console.log(names.join(" "));
const symbols = vm.runInContext("Object.getOwnPropertySymbols(globalThis).map(String)", context);
console.log("symbol-keyed own properties: " + JSON.stringify(symbols));
