// Unit tests for empty-reply-guard (opencode plugin): ../../empty-reply-guard.js
//
//   node --test test/unit/test_empty_reply_guard.mjs
//
// What is tested: each piece of the plugin on its own —
//   - what counts as content (text / tool / reasoning / signed / unknown part types)
//   - removing whole-empty assistant messages, trimming aborted steps, never touching live steps
//   - real incident shapes: 8 "aborted step + retry" messages, 1 whole-empty message, 9 errored empty messages
//   - ~800 real normal messages that must come out byte-identical
//   - malformed input (fail open), the hook called the way opencode calls it, the export contract
//
// Fixtures: ./fixtures/real.json — STRUCTURE-ONLY copies (content replaced by placeholders) of the 9 sessions
// killed by "the message at position N with role 'assistant' must not be empty" between 2026-11-26 and 2026-12-22.
// The plugin's own log is redirected to a temp file so test runs never touch the real log.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const logDir = mkdtempSync(join(tmpdir(), "empty-reply-guard-test-"));
process.env.EMPTY_REPLY_GUARD_LOG = join(logDir, "guard.log");

// Plugin under test: EMPTY_REPLY_GUARD_PLUGIN, else the copy in this repo, else the installed one.
const repoPlugin = fileURLToPath(new URL("../../empty-reply-guard.js", import.meta.url));
const installedPlugin = fileURLToPath(new URL("../../../../../.config/opencode/plugins/empty-reply-guard.js", import.meta.url));
const pluginPath = process.env.EMPTY_REPLY_GUARD_PLUGIN || (existsSync(repoPlugin) ? repoPlugin : installedPlugin);

// The plugin is an ESM ".js" without a "type": "module" package.json next to it (opencode/Bun loads that fine).
// Node would treat such a file as CommonJS, so the test imports the file's exact bytes via a data URL.
const pluginSource = readFileSync(pluginPath, "utf8");
assert.match(pluginSource, /export default async function EmptyReplyGuard\(\)/, "must default-export the plugin factory");
assert.doesNotMatch(pluginSource, /^export (const|let|function|class) /m, "no named exports: opencode 1.19.5 calls every exported function as a plugin entry");
assert.doesNotMatch(pluginSource, /module\.exports|require\(/, "CommonJS is what made the v1 draft unloadable");
const mod = await import("data:text/javascript;base64," + Buffer.from(pluginSource).toString("base64"));
const EmptyReplyGuard = mod.default;
const { hasEffectiveContent, sanitizeAssistantMessage, sanitizeMessages, splitSteps, filterEmptyAssistantMessages } = EmptyReplyGuard.__test;

const fixtures = JSON.parse(readFileSync(new URL("./fixtures/real.json", import.meta.url), "utf8"));
const { positives, negatives } = fixtures;

const message = (id, role, parts, extra = {}) => ({ info: { id, role, ...extra }, parts });
const ids = (messages) => messages.map((item) => item.info.id);
const clone = (value) => structuredClone(value);

/** Structural signature: S step-start, F step-finish, T/r non-empty text/reasoning, 0 empty text or reasoning, t tool, ? other. */
function seq(parts) {
  return parts
    .map((part) => {
      const type = part.type;
      if (type === "step-start") return "S";
      if (type === "step-finish") return "F";
      if (type === "tool") return "t";
      if (type === "text" || type === "reasoning" || type === "step-reasoning") return (part.text ?? "").trim() ? (type === "text" ? "T" : "r") : "0";
      return "?";
    })
    .join("");
}

test.after(() => {
  rmSync(logDir, { recursive: true, force: true });
});

// ---------- whole-empty messages ----------

test("1: assistant with empty parts is removed", () => {
  const input = [message("u1", "user", [{ type: "text", text: "hello" }]), message("a1", "assistant", [])];
  assert.deepEqual(ids(filterEmptyAssistantMessages(input)), ["u1"]);
});

test("2: assistant with only whitespace text is removed", () => {
  const input = [message("a1", "assistant", [{ type: "text", text: "  \n\t  " }, { type: "text", text: "" }])];
  assert.deepEqual(filterEmptyAssistantMessages(input), []);
});

test("3: assistant with normal text is kept", () => {
  const input = [message("a1", "assistant", [{ type: "text", text: "answer" }])];
  assert.deepEqual(ids(filterEmptyAssistantMessages(input)), ["a1"]);
});

test("4: assistant with a tool part is kept, whitespace text inside the same step stays", () => {
  const input = [message("a1", "assistant", [{ type: "text", text: " " }, { type: "tool", tool: "read", state: { status: "completed" } }])];
  const out = filterEmptyAssistantMessages(input);
  assert.deepEqual(ids(out), ["a1"]);
  assert.equal(seq(out[0].parts), "0t");
});

test("5: every user message is kept, including empty user messages", () => {
  const input = [message("u1", "user", []), message("u2", "user", [{ type: "text", text: " \n " }]), message("u3", "user", [{ type: "text", text: "hello" }])];
  assert.deepEqual(ids(filterEmptyAssistantMessages(input)), ["u1", "u2", "u3"]);
});

test("6: mixed messages retain their relative order after removals; the pure wrapper never mutates its input", () => {
  const input = [
    message("u1", "user", [{ type: "text", text: "first" }]),
    message("a1", "assistant", []),
    message("a2", "assistant", [{ type: "text", text: "kept" }]),
    message("u2", "user", [{ type: "text", text: "second" }]),
    message("a3", "assistant", [{ type: "reasoning", text: "" }]),
    message("a4", "assistant", [{ type: "text", text: "\t" }]),
    message("u3", "user", []),
  ];
  const before = clone(input);
  assert.deepEqual(ids(filterEmptyAssistantMessages(input)), ["u1", "a2", "u2", "u3"]);
  assert.deepEqual(input, before);
});

test("7: step-start plus unsigned empty reasoning is removed", () => {
  const input = [message("a1", "assistant", [{ type: "step-start" }, { type: "reasoning", text: "" }])];
  assert.deepEqual(filterEmptyAssistantMessages(input), []);
});

test("8: signed empty reasoning is kept alongside empty text", () => {
  const input = [
    message("a1", "assistant", [
      { type: "step-start" },
      { type: "reasoning", text: "", metadata: { anthropic: { signature: "constructed-signature" } } },
      { type: "text", text: "" },
    ]),
  ];
  assert.deepEqual(ids(filterEmptyAssistantMessages(input)), ["a1"]);
});

// ---------- the real incident shapes ----------

test("real incidents: 8 aborted-step messages are trimmed to their live steps, parts array identity preserved", () => {
  assert.equal(positives.double_step.length, 8);
  for (const original of positives.double_step) {
    const m = clone(original);
    const before = seq(m.parts);
    const sameArray = m.parts;
    const result = sanitizeAssistantMessage(m);
    assert.equal(result?.action, "trim", before);
    assert.ok(result.removedSteps >= 1, before);
    assert.equal(m.parts, sameArray, "must mutate the same array object");
    const after = seq(m.parts);
    assert.ok(after.length > 0 && after[0] === "S" && after[1] !== "0", `${before} -> ${after}`);
    assert.equal(after.includes("0S"), false, `${before} -> ${after}: no empty step may remain`);
    assert.ok(before.endsWith(after), `${before} -> ${after}`); // live steps are exactly the tail of the original
    for (const step of splitSteps(m.parts)) assert.equal(step.effective, true, `${before} -> ${after}`);
  }
});

test("real incidents: the whole-empty incident message and all 9 errored empty messages are removed", () => {
  assert.equal(positives.whole_empty.length, 1);
  for (const original of positives.whole_empty) {
    assert.equal(sanitizeAssistantMessage(clone(original))?.action, "remove", seq(original.parts));
  }
  assert.equal(positives.errored_empty.length, 9);
  for (const original of positives.errored_empty) {
    assert.equal(sanitizeAssistantMessage(clone(original))?.action, "remove");
  }
});

test("real incidents: a stuck session's tail (poison, empty error, new user message) becomes sendable", () => {
  const u = (id) => message(id, "user", [{ type: "text", text: "hi" }]);
  const messages = [u("u0"), clone(positives.double_step[0]), u("u1"), clone(positives.errored_empty[0]), u("u2")];
  const report = sanitizeMessages(messages);
  assert.deepEqual(report.removed.map((item) => item.index), [3]);
  assert.deepEqual(report.trimmed.map((item) => item.index), [1]);
  assert.deepEqual(ids(messages), ["u0", positives.double_step[0].info.id, "u1", "u2"]);
});

// ---------- negatives: nothing normal may change ----------

test("real negatives: no normal assistant or user message is removed or altered", () => {
  let checked = 0;
  for (const name of ["assistant", "user", "assistant_healthy", "user_healthy"]) {
    assert.ok(negatives[name].length > 0, name);
    for (const original of negatives[name]) {
      const m = clone(original);
      const before = clone(m.parts);
      assert.equal(sanitizeAssistantMessage(m), null, `${name} ${original.info.id} ${seq(before)}`);
      assert.deepEqual(m.parts, before);
      checked += 1;
    }
  }
  assert.ok(checked > 700, `checked ${checked}`);
});

test("real negatives: whole conversation slices pass through byte-identical, same element references", () => {
  for (const name of ["assistant", "assistant_healthy"]) {
    const slice = clone(negatives[name].slice(0, 400));
    const refs = slice.slice();
    const report = sanitizeMessages(slice);
    assert.equal(report.scanned, refs.length);
    assert.equal(report.removed.length, 0, name);
    assert.equal(report.trimmed.length, 0, name);
    assert.equal(slice.length, refs.length);
    for (let i = 0; i < slice.length; i++) assert.equal(slice[i], refs[i]);
  }
});

// ---------- synthetic edges ----------

test("aborted step in the middle and at the end are removed; live steps keep their order", () => {
  const S = { type: "step-start" };
  const r = (text) => ({ type: "reasoning", text });
  const T = (text) => ({ type: "text", text });
  const t = { type: "tool", tool: "read", state: { status: "completed" } };
  const mid = message("a", "assistant", [S, r("think"), T("a"), S, r(""), S, r("more"), t]);
  assert.equal(sanitizeAssistantMessage(mid)?.action, "trim");
  assert.equal(seq(mid.parts), "SrTSrt");
  const end = message("b", "assistant", [S, r("think"), t, S, r(""), { type: "step-finish", reason: "unknown" }]);
  assert.equal(sanitizeAssistantMessage(end)?.action, "trim");
  assert.equal(seq(end.parts), "Srt");
});

test("parts before the first step-start form an implicit step", () => {
  const S0 = () => ({ type: "step-start" });
  assert.equal(sanitizeAssistantMessage(message("a", "assistant", [{ type: "text", text: "x" }])) ?? null, null);
  assert.equal(sanitizeAssistantMessage(message("b", "assistant", [{ type: "text", text: "" }, { type: "reasoning", text: "" }]))?.action, "remove");
  const mixed = message("c", "assistant", [{ type: "text", text: " " }, S0(), { type: "text", text: "ok" }]);
  assert.equal(sanitizeAssistantMessage(mixed)?.action, "trim");
  assert.equal(seq(mixed.parts), "ST");
});

test("non-empty reasoning alone, signed empty reasoning and unknown part types all count as content", () => {
  assert.equal(hasEffectiveContent({ type: "reasoning", text: "why" }), true);
  assert.equal(hasEffectiveContent({ type: "reasoning", text: "" }), false);
  assert.equal(hasEffectiveContent({ type: "reasoning", text: "", metadata: { anthropic: { signature: "s" } } }), true);
  assert.equal(hasEffectiveContent({ type: "some-future-part" }), true);
  assert.equal(hasEffectiveContent({ type: "snapshot", id: "s" }), false);
  assert.equal(hasEffectiveContent({ type: "tool", tool: "bash" }), true);
  const reasoningOnly = message("a", "assistant", [{ type: "step-start" }, { type: "reasoning", text: "why" }]);
  assert.equal(sanitizeAssistantMessage(reasoningOnly), null);
  const twoSteps = message("b", "assistant", [{ type: "step-start" }, { type: "reasoning", text: "" }, { type: "step-start" }, { type: "reasoning", text: "why" }]);
  assert.equal(sanitizeAssistantMessage(twoSteps)?.action, "trim");
  assert.equal(seq(twoSteps.parts), "Sr");
});

test("contract: a part whose type is the empty string is an unknown type, hence content (found by a blind examiner)", () => {
  // The contract lists as never content-bearing only parts with a MISSING or NON-STRING type; '' is a string,
  // so it falls under 'unknown types are assumed to be content'.
  assert.equal(hasEffectiveContent({ type: "" }), true);
  assert.equal(hasEffectiveContent({ type: "" , text: "" }), true);
  const onlyEmptyType = message("a27", "assistant", [{ type: "step-start" }, { type: "", text: "" }, { type: "step-finish" }]);
  assert.equal(sanitizeAssistantMessage(onlyEmptyType), null);
});

test("contract A1: part types are case-sensitive — \"TEXT\" is an unknown type, hence content (MiniMax paper Q15)", () => {
  // The contract table lists lowercase `text` only; a part of type "TEXT" is not in the table, so it is content.
  assert.equal(hasEffectiveContent({ id: "p", type: "TEXT", text: "" }), true);
  const kept = [message("a", "assistant", [{ id: "p", type: "TEXT", text: "" }])];
  assert.deepEqual(ids(filterEmptyAssistantMessages(kept)), ["a"]);
  // Control: lowercase "text" with empty text still has no content and the message is removed.
  const removed = [message("b", "assistant", [{ id: "p", type: "text", text: "" }])];
  assert.deepEqual(filterEmptyAssistantMessages(removed), []);
});

test("compaction summary messages are never touched", () => {
  const emptySummary = message("a", "assistant", [], { summary: true, mode: "compaction" });
  assert.equal(sanitizeAssistantMessage(emptySummary), null);
  const compaction = message("b", "assistant", [{ type: "step-start" }, { type: "reasoning", text: "" }], { mode: "compaction" });
  assert.equal(sanitizeAssistantMessage(compaction), null);
  assert.equal(seq(compaction.parts), "S0");
});

test("malformed input never throws and is left alone (fail open)", () => {
  const throwing = { info: { id: "boom", role: "assistant" }, get parts() { throw new Error("boom"); } };
  // a step that would have to be trimmed, but the parts array is frozen: the write fails, the message stays as is
  const frozenParts = Object.freeze([{ type: "step-start" }, { type: "reasoning", text: "" }, { type: "step-start" }, { type: "text", text: "ok" }]);
  const input = [null, 42, throwing, { info: null }, message("p", "assistant", "not-an-array"), message("f", "assistant", frozenParts)];
  const report = sanitizeMessages(input);
  assert.equal(input.length, 6);
  assert.equal(report.scanned, 6);
  assert.equal(report.removed.length + report.trimmed.length, 0);
  assert.equal(input[5].parts, frozenParts);
});

test("contract A3: a message with an element that is not an object with a string type is left as a whole", () => {
  // Decided unanimously by the review board (exam/facility/spec.md): such a message cannot be classified.
  const S = { type: "step-start" };
  const nonObject = message("a", "assistant", [S, 42, { type: "step-finish" }, S, { type: "reasoning", text: "" }, S, { type: "text", text: "x" }]);
  assert.equal(sanitizeAssistantMessage(nonObject), null);
  assert.equal(nonObject.parts.length, 7, "not even its empty step is touched");
  assert.equal(sanitizeAssistantMessage(message("b", "assistant", [S, { id: "p", foo: 1 }, { type: "step-finish" }])), null);
  assert.equal(sanitizeAssistantMessage(message("c", "assistant", [{ type: 7 }]), ) ?? null, null);
  assert.equal(sanitizeAssistantMessage(message("d", "assistant", null)) ?? null, null);
  const messages = [message("u", "user", [{ type: "text", text: "q" }]), nonObject, message("e", "assistant", [])];
  const report = sanitizeMessages(messages);
  assert.deepEqual(report.removed.map((item) => item.id), ["e"], "the other messages are still processed");
  assert.equal(messages[1], nonObject);
});

test("contract A6: a message whose inspection throws is left unchanged while the others are processed", () => {
  const bomb = { info: { id: "boom", role: "assistant" }, get parts() { throw new Error("boom"); } };
  const messages = [bomb, message("e", "assistant", [])];
  const report = sanitizeMessages(messages);
  assert.deepEqual(report.removed.map((item) => item.id), ["e"]);
  assert.deepEqual(messages, [bomb]);
});

test("contract A1 (v3): an empty assistant message is removed while String.prototype.trim throws on every read", () => {
  // R4-M-H.1 (exam/facility/spec.md, I.1): a module may replace String.prototype.trim by an accessor that throws
  // TypeError on every read. Blankness is defined by the code units alone, so the message is removed all the same.
  // trim is restored before anything is asserted: a failing assertion formats its message, and that may call trim.
  const trimDescriptor = Object.getOwnPropertyDescriptor(String.prototype, "trim");
  const input = [message("a", "assistant", [{ id: "s1", type: "step-start" }, { id: "t1", type: "text", text: "" }])];
  let report = null;
  let escaped = null;
  try {
    Object.defineProperty(String.prototype, "trim", {
      configurable: true,
      get() {
        throw new TypeError("String.prototype.trim was read");
      },
    });
    try {
      report = sanitizeMessages(input);
    } catch (error) {
      escaped = error;
    }
  } finally {
    Object.defineProperty(String.prototype, "trim", trimDescriptor);
  }
  assert.equal("  x  ".trim(), "x", "String.prototype.trim is restored");
  assert.equal(escaped, null, "nothing escapes sanitizeMessages");
  assert.deepEqual(input, [], "the empty assistant message is removed although trim throws");
  assert.deepEqual(report.removed.map((item) => item.id), ["a"]);
});

// ---------- the hook, called exactly the way opencode calls it ----------

test("hook: in-place sanitizing, returns the same output object, sparse and complete logging", async () => {
  const hooks = await EmptyReplyGuard();
  const hook = hooks["experimental.chat.messages.transform"];
  assert.equal(typeof hook, "function");
  const output = { messages: [message("u0", "user", [{ type: "text", text: "hi" }]), clone(positives.double_step[2]), clone(positives.errored_empty[1]), message("u1", "user", [{ type: "text", text: "go" }])] };
  assert.equal(hook({}, output), output);
  assert.deepEqual(ids(output.messages), ["u0", positives.double_step[2].info.id, "u1"]);
  assert.equal(seq(output.messages[1].parts).includes("0"), false);
  const empty = { messages: [] };
  assert.equal(hook({}, empty), empty);
  assert.equal(hook({}, null), null);
  assert.equal(hook({}, { messages: "nope" }).messages, "nope");
  assert.equal(hook({}, undefined), undefined);
  const log = readFileSync(process.env.EMPTY_REPLY_GUARD_LOG, "utf8");
  assert.match(log, / LOADED /);
  assert.match(log, / CALL /);
  assert.match(log, / TRIM /);
  assert.match(log, / REMOVE /);
  assert.doesNotMatch(log, /\bundefined\b/, "log lines must be complete (reason was missing from TRIM lines once)");
  assert.match(log, / TRIM session=\S+ message=\S+ aborted_steps steps=\d+ parts=\d+/);
  assert.ok(log.split("\n").filter(Boolean).length <= 6, "sparse logging");
});

// ---------- robustness (things an exam paper cannot express) ----------

/** A synthetic conversation; every `every`-th assistant message carries an aborted leading step. */
function syntheticSession(count, every) {
  const messages = [];
  for (let i = 0; i < count; i++) {
    if (i % 2 === 0) messages.push(message("u" + i, "user", [{ id: "p", type: "text", text: "q" }]));
    else if (i % every === 1) messages.push(message("a" + i, "assistant", [{ id: "s0", type: "step-start" }, { id: "r0", type: "reasoning", text: "" }, { id: "s1", type: "step-start" }, { id: "t", type: "text", text: "answer" }]));
    else messages.push(message("a" + i, "assistant", [{ id: "s", type: "step-start" }, { id: "t", type: "text", text: "answer" }, { id: "f", type: "step-finish", reason: "stop" }]));
  }
  return messages;
}

/** A second instance of the plugin with its own log file (the log path is read when the module is imported). */
async function freshInstance(tag, logFile) {
  process.env.EMPTY_REPLY_GUARD_LOG = logFile;
  return (await import("data:text/javascript;base64," + Buffer.from(pluginSource + `\n// instance: ${tag}\n`).toString("base64"))).default;
}

test("contract A1: reasoning-prefixed unknown types remain content through the production hook", async (t) => {
  // Test 7 above is the control: exact "reasoning" with empty unsigned text is still removed.
  const previousLog = process.env.EMPTY_REPLY_GUARD_LOG;
  try {
    const Plugin = await freshInstance("reasoning-near-neighbors", join(logDir, "reasoning-near-neighbors.log"));
    const hook = (await Plugin())["experimental.chat.messages.transform"];
    for (const type of ["reasoning-custom", "reasoning_", "reasoning-x"]) {
      await t.test(type, async () => {
        const messages = [message("a", "assistant", [{ id: "s", type: "step-start" }, { id: "r", type, text: "" }])];
        const before = clone(messages);
        const output = { messages };
        await hook({}, output);
        assert.equal(output.messages.length, 1, "the unknown part type makes the assistant message content-bearing");
        assert.deepEqual(output.messages, before, "the whole message, including its empty text, stays unchanged");
      });
    }
  } finally {
    process.env.EMPTY_REPLY_GUARD_LOG = previousLog;
  }
});

test("robustness: 20,000 mixed messages are sanitized quickly and stay in order", () => {
  const messages = syntheticSession(20000, 7);
  const order = ids(messages);
  const started = process.hrtime.bigint();
  const report = sanitizeMessages(messages);
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(report.scanned, 20000);
  assert.equal(report.trimmed.length, 1429);
  assert.equal(report.removed.length, 0);
  assert.deepEqual(ids(messages), order);
  assert.deepEqual(messages[1].parts.map((part) => part.id), ["s1", "t"], "aborted leading step gone, live step intact");
  assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
});

test("robustness: a second pass over an already sanitized array changes nothing", () => {
  const messages = syntheticSession(200, 5);
  sanitizeMessages(messages);
  const snapshot = JSON.stringify(messages);
  const again = sanitizeMessages(messages);
  assert.equal(again.removed.length + again.trimmed.length, 0);
  assert.equal(JSON.stringify(messages), snapshot);
});

test("robustness: a message with 50,000 parts is trimmed without stack or argument-size problems", () => {
  const parts = [{ id: "s0", type: "step-start" }, { id: "r0", type: "reasoning", text: "" }, { id: "s1", type: "step-start" }];
  for (let i = 0; i < 50000; i++) parts.push({ id: "t" + i, type: "text", text: "x" });
  const big = message("big", "assistant", parts);
  const same = big.parts;
  assert.equal(sanitizeAssistantMessage(big)?.action, "trim");
  assert.equal(big.parts, same);
  assert.equal(big.parts.length, 50001);
  assert.equal(big.parts[0].id, "s1");
});

test("robustness: interleaved hook calls for two sessions in one process stay correct", async () => {
  const hook = (await (await freshInstance("interleaved", join(logDir, "interleaved.log")))())["experimental.chat.messages.transform"];
  const a = { messages: syntheticSession(20, 9) };
  const b = { messages: syntheticSession(30, 11) };
  hook({}, a);
  hook({}, b);
  hook({}, a);
  for (const trimmed of [a.messages[1], a.messages[19], b.messages[1], b.messages[23]]) {
    assert.deepEqual(trimmed.parts.map((part) => part.id), ["s1", "t"], "aborted leading step gone, live step intact");
  }
  assert.equal(a.messages[3].parts.length, 3, "a normal message keeps step-start, text and step-finish");
});

test("robustness: an unwritable log file never breaks the transform", async () => {
  const hook = (await (await freshInstance("unwritable-log", join(logDir, "no-such-directory", "guard.log")))())["experimental.chat.messages.transform"];
  const output = { messages: syntheticSession(6, 5) };
  assert.equal(hook({}, output), output);
  assert.deepEqual(output.messages[1].parts.map((part) => part.id), ["s1", "t"]);
});

test("robustness: the kill-switch file disables the plugin", async () => {
  const dir = mkdtempSync(join(tmpdir(), "empty-reply-guard-killswitch-"));
  try {
    writeFileSync(join(dir, "empty-reply-guard.mjs"), pluginSource);
    writeFileSync(join(dir, "empty-reply-guard.off"), "");
    const killLog = join(dir, "guard.log");
    process.env.EMPTY_REPLY_GUARD_LOG = killLog;   // read when the module is imported
    const disabled = (await import(pathToFileURL(join(dir, "empty-reply-guard.mjs")).href)).default;
    assert.deepEqual(Object.keys(await disabled()), []);
    assert.match(readFileSync(killLog, "utf8"), /LOADED .* disabled_by_kill_switch/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("export contract: the module exports exactly one function (default), helpers live on it as properties", () => {
  assert.deepEqual(Object.keys(mod), ["default"]);
  assert.equal(typeof mod.default, "function");
  assert.equal(mod.default, EmptyReplyGuard);
  for (const name of ["hasEffectiveContent", "splitSteps", "sanitizeAssistantMessage", "sanitizeMessages", "filterEmptyAssistantMessages"]) {
    assert.equal(typeof EmptyReplyGuard.__test[name], "function", name);
  }
  assert.equal(typeof EmptyReplyGuard.__test.version, "string");
});
