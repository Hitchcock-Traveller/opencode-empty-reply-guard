// One-off probe — MiniMax, round 4, objection H.1 (A3 case (v) / A6 fallback).
// Implements the smallest part of spec v2 needed by the counterexample. Borrows no repo code.
// Run from the repository root:  node exam\facility\rounds\round4\repro-h1.mjs
"use strict";

function freshA() {
  // the counterexample's message: an assistant message holding step-start and text ""
  return { info: { id: "a", role: "assistant" }, parts: [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }] };
}
function freshB() {
  return { info: { id: "b", role: "assistant" }, parts: [{ id: "s2", type: "step-start" }, { id: "t2", type: "text", text: "x" }] };
}
function ids(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i++) out.push(i in arr ? arr[i].info.id : "<hole>");
  return JSON.stringify(out);
}

// ---- A1 "non-blank string": two implementations ----------------------------------------
// B7's character list (the code units String.prototype.trim removes).
const WHITE = ["\u0009", "\u000A", "\u000B", "\u000C", "\u000D", "\u0020", "\u00A0", "\u1680", "\u2000", "\u2001",
  "\u2002", "\u2003", "\u2004", "\u2005", "\u2006", "\u2007", "\u2008", "\u2009", "\u200A", "\u2028", "\u2029",
  "\u202F", "\u205F", "\u3000", "\uFEFF"];
// IMPL_REGEX: compares code units with === ; calls no method.
function isBlankRegex(s) {
  for (let i = 0; i < s.length; i++) {
    let white = false;
    for (const c of WHITE) if (s[i] === c) white = true;
    if (!white) return false;
  }
  return true;
}
// IMPL_TRIM: s.trim() — the form both reference implementations of round 4 use (kimi.txt:22, deepseek.txt:202).
function isBlankTrim(s) {
  return s.trim().length === 0;
}

// A3 (i)-(v), A1, A4, A5 — minimal. Any exception during classification = case (v): cannot be classified.
function classify(isBlank, message) {
  try {
    if (message === null || typeof message !== "object") return "unclassifiable";
    if (message.info.role !== "assistant") return "unclassifiable";
    if (message.info.summary === true || message.info.mode === "compaction") return "unclassifiable";
    if (!Array.isArray(message.parts)) return "unclassifiable";
    let contentBearing = 0; // A4: every step-start begins a step; count content-bearing parts of all steps
    for (const part of message.parts) {
      if (part === null || typeof part !== "object" || typeof part.type !== "string") return "unclassifiable";
      if (part.type === "text") {
        const t = part.text; // a listed read
        if (typeof t === "string" && !isBlank(t)) contentBearing += 1;
      }
    }
    return contentBearing === 0 ? "remove" : "keep";
  } catch (err) {
    return "unclassifiable";
  }
}
function run(isBlank) {
  const messages = [freshA(), freshB()];
  const result = [];
  for (const m of messages) if (classify(isBlank, m) !== "remove") result.push(m);
  return result; // R1: an empty assistant message is removed from the array
}

console.log("=== Part A: String.prototype.trim replaced by a stable throwing accessor ===");
console.log("A0 control, built-ins intact:   IMPL_REGEX ->", ids(run(isBlankRegex)), " IMPL_TRIM ->", ids(run(isBlankTrim)));

Object.defineProperty(String.prototype, "trim", {
  configurable: true,
  get() { throw new TypeError("trim is gone"); },
});
console.log("A1 after the replacement:      IMPL_REGEX ->", ids(run(isBlankRegex)), " IMPL_TRIM ->", ids(run(isBlankTrim)));
let read1, read2;
try { "  ".trim; } catch (e) { read1 = e.name + ": " + e.message; }
try { "  ".trim; } catch (e) { read2 = e.name + ": " + e.message; }
console.log("A2 the accessor is stable:      read 1 ->", JSON.stringify(read1), " read 2 ->", JSON.stringify(read2));
console.log("A3 isBlankRegex('') by code units ->", isBlankRegex(""), " (no method called, so nothing to throw)");
delete String.prototype.trim; // undo the replacement for Part B

// ---- A6 / H.1: mutation that throws after it has changed the array --------------------
// R4 as written in A6 + H.1: when the mutation of an array throws, for whatever reason,
// that array is left unchanged, no exception leaves the hook.
function pluginR4(messages) {
  const remove = [];
  for (let i = 0; i < messages.length; i++) if (classify(isBlankRegex, messages[i]) === "remove") remove.push(i);
  try {
    for (let i = remove.length - 1; i >= 0; i--) messages.splice(remove[i], 1);
  } catch (err) {
    // R4: leave the array unchanged; do not throw
  }
  return messages;
}
// every mutation trap applies the mutation to the target and only then throws
const handler = {
  set(t, k, v) { Reflect.set(t, k, v); throw new TypeError("set trap: applied, then threw"); },
  deleteProperty(t, k) { Reflect.deleteProperty(t, k); throw new TypeError("deleteProperty trap: applied, then threw"); },
};
console.log("");
console.log("=== Part B: the messages array is a Proxy that applies every mutation trap and then throws ===");
console.log("B0 input:                 ", ids([freshA(), freshB()]), " contract result (R1): [\"b\"]");

const frozen = Object.freeze([freshA(), freshB()]);
let frozenThrew = "no exception";
try { pluginR4(frozen); } catch (e) { frozenThrew = e.name; }
console.log("B1 frozen array (control):", ids(frozen), " pluginR4 threw:", frozenThrew);

const target = [freshA(), freshB()];
const proxy = new Proxy(target, handler);
const backup = target.slice(); // the most careful plugin takes a snapshot first
let hookThrew = "no exception";
try { pluginR4(proxy); } catch (e) { hookThrew = e.name + ": " + e.message; }
console.log("B2 Proxy array:            array after the failed mutation ->", ids(target), " exception left the hook ->", hookThrew);
console.log("B3 A6 text says \"that array is left unchanged\": unchanged? ->", ids(target) === ids([freshA(), freshB()]),
  " equal to contract result? ->", ids(target) === ids([freshB()]));

// best-effort rollback from the snapshot: every restoring write goes through the same trap
const log = [];
for (let i = 0; i < backup.length; i++) {
  try { proxy[i] = backup[i]; log.push("write " + i + ": returned normally; applied=" + (target[i] === backup[i])); }
  catch (e) { log.push("write " + i + ": threw " + e.name + "; applied=" + (target[i] === backup[i])); }
}
try { proxy.length = backup.length; log.push("write length: returned normally; length=" + target.length); }
catch (e) { log.push("write length: threw " + e.name + "; length=" + target.length); }
console.log("B4 rollback from a snapshot, write by write ->", JSON.stringify(log));
console.log("   array after the rollback ->", ids(target), " (restored only because a snapshot existed and this trap applies before it throws)");

console.log("");
console.log("=== Part C: scope check for the amendment — a failed mutation also changes ORDINARY arrays ===");
const P = () => ({ info: { id: "p", role: "assistant" }, parts: [] });
const Q = () => ({ info: { id: "q", role: "assistant" }, parts: [{ type: "text", text: "q" }] });
const R = () => ({ info: { id: "r", role: "assistant" }, parts: [{ type: "text", text: "r" }] });

const partial = [P(), Q(), R()];
Object.defineProperty(partial, "2", { writable: false, configurable: false });
let c1 = "no exception";
try { pluginR4(partial); } catch (e) { c1 = e.name; }
console.log("C1 ordinary array, only index 2 non-writable and non-configurable:", ids(partial), " exception left the hook ->", c1);

const p0 = P();
const side = [p0, Q()];
Object.defineProperty(side, "0", {
  configurable: true, enumerable: true,
  get() { return p0; },
  set(v) { delete side[1]; throw new TypeError("setter: side effect, then threw"); },
});
let c2 = "no exception";
try { pluginR4(side); } catch (e) { c2 = e.name; }
console.log("C2 ordinary array, index 0 is an accessor whose setter changes index 1 and then throws:", ids(side), " exception left the hook ->", c2);

console.log("");
console.log("=== Part D: scope check — frozen arrays fail BEFORE any change, for the shapes a paper uses ===");
for (const at of [0, 1, 2]) {
  const f = Object.freeze([P(), Q(), R()]);
  let d = "no exception";
  try { f.splice(at, 1); } catch (e) { d = e.name; }
  console.log("D1 frozen [p,q,r], splice(" + at + ",1) ->", ids(f), "exception:", d);
}
const fmsg = { info: { id: "m", role: "assistant" }, parts: Object.freeze([
  { type: "step-start" }, { type: "text", text: "" }, { type: "step-finish" }, { type: "step-start" }, { type: "text", text: "x" }]) };
const fp = fmsg.parts;
let d2 = "no exception";
try { // the way the real plugin trims: overwrite the positions, then shorten
  const kept = [fp[3], fp[4]];
  for (let i = 0; i < kept.length; i++) fp[i] = kept[i];
  fp.length = kept.length;
} catch (e) { d2 = e.name; }
console.log("D2 frozen parts, overwrite positions then shorten -> length", fp.length, "first part type", fp[0].type, "exception:", d2);
