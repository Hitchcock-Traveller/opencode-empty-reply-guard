// v6-realm-hang.mjs — probe of a limit of L.1 (spec v6), secretariat, round 7. Not part of the facility.
// Run from the repository root:  node exam\facility\rounds\round7\v6-realm-hang.mjs
// Question: a paper whose microtasks never end — does the evaluation return? Does the `timeout` option reach it?
// The paper is run in a child process, which this script kills after 3000 ms when it has not returned.
import { spawn } from "node:child_process";

const paper = `(function () {\n"use strict";\n(async () => { while (true) { await 0; } })(); paper = { cases: [] };\n})()`;
const control = `(function () {\n"use strict";\n(async () => { for (let i = 0; i < 5; i++) { await 0; } })(); paper = { cases: [] };\n})()`;

const childSource = (code, timeout) => `(async () => {
  const vm = await import("node:vm");
  const { makeRealm } = await import("./exam/facility/rounds/round7/v6-realm-init.mjs");
  const realm = makeRealm();
  const t0 = Date.now();
  try {
    vm.runInContext(${JSON.stringify(code)}, realm.context, ${timeout === null ? "{}" : `{ timeout: ${timeout} }`});
    console.log("returned after " + (Date.now() - t0) + " ms; paper = " + JSON.stringify(vm.runInContext("paper", realm.context)));
  } catch (e) { console.log("threw after " + (Date.now() - t0) + " ms: " + e.name + ": " + e.message); }
  process.exit(0);
})()`;

const run = (label, code, timeout) => new Promise((resolve) => {
  const child = spawn(process.execPath, ["-e", childSource(code, timeout)], { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  child.stdout.on("data", (d) => { text += d; });
  child.stderr.on("data", (d) => { text += d; });
  const timer = setTimeout(() => {
    child.kill();
    console.log("  " + label + " => NOT RETURNED within 3000 ms; the child was killed (the evaluation call was still running)");
    resolve();
  }, 3000);
  child.on("exit", (status, signal) => {
    clearTimeout(timer);
    if (signal) return;
    console.log("  " + label + " => child exited with code " + status + "; it printed: " + text.trim().split("\n").join(" | "));
    resolve();
  });
});

console.log("node " + process.version);
console.log("## H1 a paper whose microtask chain ends (five rounds)");
await run("control, no timeout option", control, null);
console.log("## H2 a paper whose microtask chain never ends: (async () => { while (true) { await 0; } })()");
await run("no timeout option", paper, null);
await run("with { timeout: 500 }", paper, 500);
