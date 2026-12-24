// Random JSON differential tester: feeds identical seeded random message arrays to the plugin's production hook
// and to each reference implementation (sanitize(messages)), each on its own fresh deep copy, and compares the
// resulting arrays by JSON value (key order ignored). Lists divergences; exit 1 when any divergence is found,
// exit 0 when none is found, exit 2 on usage error.
//
//   node exam/diff.mjs [--count 2000] [--seed 20261224] [--oracle <index.mjs>]... [--plugin <plugin.js>] [--out <report.json>] [--max-report 10]
//   node exam/diff.mjs --selftest
//
// --selftest uses stand-in fake plugins from selftest_assets.mjs as the plugin under test: the diff tool MUST report
// divergences for them; --selftest exits 0 when it does (and 1 if it fails to catch a broken stand-in).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { STAND_INS } from "./selftest_assets.mjs";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_ORACLES = [join(repo, "exam", "oracles", "kimi", "index.mjs"), join(repo, "exam", "oracles", "deepseek", "index.mjs")];

/** Deterministic PRNG (mulberry32) so a seed always regenerates the exact same message arrays. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** JSON-value canonical string: sorted object keys, undefined marked so it cannot collide with strings. */
export function jsonCanon(value, seen = new Set()) {
  if (value === undefined) return "\\u0000undefined";
  if (value === null || typeof value !== "object") {
    try { return JSON.stringify(value); } catch { return String(value); }
  }
  if (seen.has(value)) return "\\u0000cycle";
  seen.add(value);
  if (Array.isArray(value)) return "[" + value.map((item) => jsonCanon(item, seen)).join(",") + "]";
  return "{" + Object.keys(value).sort().map((key) => {
    let item;
    try { item = value[key]; } catch { return JSON.stringify(key) + ":\\u0000throws"; }
    return JSON.stringify(key) + ":" + jsonCanon(item, seen);
  }).join(",") + "}";
}

export function generateMessageArrays(count, seed = 20261224) {
  const rand = mulberry32(typeof seed === "number" ? seed : Number(seed) >>> 0);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const chance = (p) => rand() < p;
  const ROLES = ["assistant", "user", "system", "tool", "Assistant", undefined];
  const TYPES = ["text", "reasoning", "step-reasoning", "reasoning-custom", "reasoning_", "reasoning-x",
    "step-start", "step-finish", "tool", "file", "snapshot", "patch", "future-widget", "", "TEXT", undefined, 42];
  const BLANKS = ["", " ", "   ", "\t\n", " ", "　", "ok text", "  keep me  ", undefined, 7];

  function makePart(i) {
    if (chance(0.04)) return pick([null, 42, "str-part"]);                 // non-object part
    const type = pick(TYPES);
    const p = { id: `p${i}` };
    if (type !== undefined) p.type = type;
    if (["text", "reasoning", "step-reasoning", "reasoning-custom", "reasoning_", "reasoning-x", "TEXT"].includes(type) || chance(0.3)) {
      const text = pick(BLANKS);
      if (text !== undefined) p.text = text;
    }
    if (type === "reasoning" || type === "step-reasoning") {
      if (chance(0.25)) p.signature = pick(["sig-1", "", null]);
      if (chance(0.25)) p.metadata = chance(0.7) ? { anthropic: { signature: pick(["anth-sig", ""]) } } : {};
    }
    if (type === "step-finish") p.reason = pick(["stop", "end_turn", "tool-calls"]);
    if (type === "tool") p.state = { status: "completed", input: {}, output: "ok", title: "t" };
    if (chance(0.03)) delete p.id;
    return p;
  }

  function makePartList(i) {
    const n = Math.floor(rand() * 8);
    const parts = [];
    for (let k = 0; k < n; k++) parts.push(makePart(i * 100 + k));
    if (chance(0.12)) parts.push({ id: `st${i}`, type: "step-start" }, { id: `ss2${i}`, type: "step-start" }); // consecutive starts
    return parts;
  }

  function makeMessage(i) {
    if (chance(0.03)) return pick([null, 17, "msg"]);                      // malformed element
    const info = { id: `m${i}`, role: pick(ROLES) };
    if (info.role === undefined) delete info.role;
    if (chance(0.06)) delete info.id;                                      // missing string id
    if (chance(0.08)) info.summary = true;
    if (chance(0.05)) info.mode = "compaction";
    const m = { info };
    if (chance(0.9)) m.parts = makePartList(i);                            // else missing parts
    else m.parts = pick([null, "not-array", { length: 0 }, 5]);
    return m;
  }

  const arrays = [];
  for (let i = 0; i < count; i++) {
    if (i % 200 === 0) { arrays.push([]); continue; }                      // guarantee zero-message cases regularly
    const n = Math.floor(rand() * 6);                                      // 0..5 messages, empty array included
    const messages = [];
    for (let k = 0; k < n; k++) messages.push(makeMessage(i * 10 + k));
    arrays.push(messages);
  }
  return arrays;
}

async function loadPluginHook(pluginPathOrSource, tag) {
  process.env.EMPTY_REPLY_GUARD_LOG = join(tmpdir(), `empty-reply-guard-diff-${tag}.log`);
  const url = String(pluginPathOrSource).startsWith("data:")
    ? String(pluginPathOrSource)
    : "data:text/javascript;base64," + Buffer.from(`${readFileSync(pluginPathOrSource, "utf8")}\n// diff instance: ${tag}\n`).toString("base64");
  const mod = await import(url);
  const hooks = await mod.default();
  return hooks?.["experimental.chat.messages.transform"] ?? null;
}

async function loadOracle(oraclePath) {
  const href = String(oraclePath).startsWith("file:") ? String(oraclePath) : pathToFileURL(resolve(String(oraclePath))).href;
  const mod = await import(href);
  if (typeof mod.default !== "function") throw new Error(`oracle ${oraclePath} has no default sanitize function`);
  return { label: String(oraclePath), sanitize: mod.default };
}

async function runUnderHook(messages, hook) {
  const copy = structuredClone(messages);
  if (!hook) return { noHook: true };
  try {
    const output = { messages: copy };
    const supplied = output.messages;
    await hook({}, output);
    return supplied;
  } catch (error) {
    return { __threw: String(error?.message ?? error) };
  }
}

async function runUnderOracle(messages, sanitize) {
  const copy = structuredClone(messages);
  try {
    const returned = await sanitize(copy);
    return Array.isArray(returned) ? returned : copy;
  } catch (error) {
    return { __threw: String(error?.message ?? error) };
  }
}

/** Run differential testing of (pluginLabel, hook) against oracles on pre-generated message arrays. */
export async function diffMessages(sets, hook, oracles, pluginLabel = "plugin") {
  const divergences = [];
  const perOracle = oracles.map((oracle) => ({ oracle: oracle.label, divergentGroups: 0 }));
  for (let index = 0; index < sets.length; index++) {
    const input = sets[index];
    const actual = await runUnderHook(input, hook);
    const oracleResults = [];
    for (const oracle of oracles) {
      const expected = await runUnderOracle(input, oracle.sanitize);
      oracleResults.push({ label: oracle.label, result: expected });
    }
    const disagreeing = [];
    oracleResults.forEach((entry, oi) => {
      if (jsonCanon(actual) !== jsonCanon(entry.result)) { disagreeing.push(entry.label); perOracle[oi].divergentGroups += 1; }
    });
    if (disagreeing.length) {
      divergences.push({ index, input, pluginResult: actual, oracleResults: oracleResults.filter((e) => disagreeing.includes(e.label)), disagreeingOracles: disagreeing });
    }
  }
  return { plugin: pluginLabel, total: sets.length, divergentGroups: divergences.length, perOracle, divergences };
}

function parseArgs(argv) {
  const opt = { count: 2000, seed: 20261224, oraclePaths: [], pluginPath: process.env.EMPTY_REPLY_GUARD_PLUGIN || join(repo, "empty-reply-guard.js"), selftest: false, out: null, maxReport: 10, error: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} requires a value`); return v; };
    try {
      if (a === "--selftest") opt.selftest = true;
      else if (a === "--count") opt.count = Number(next());
      else if (a === "--seed") opt.seed = Number(next());
      else if (a === "--oracle") opt.oraclePaths.push(next());
      else if (a === "--plugin") opt.pluginPath = next();
      else if (a === "--out") opt.out = next();
      else if (a === "--max-report") opt.maxReport = Number(next());
      else throw new Error(`unknown option ${a}`);
    } catch (error) { opt.error = error.message; return opt; }
  }
  if (!Number.isInteger(opt.count) || opt.count < 1) opt.error = "--count must be a positive integer";
  if (!Number.isInteger(opt.seed)) opt.error = "--seed must be an integer";
  return opt;
}

async function selftest() {
  const oracles = [];
  for (const p of DEFAULT_ORACLES) oracles.push(await loadOracle(p));
  const sets = generateMessageArrays(300, 20261224);
  let ok = true;
  for (const name of ["changes nothing", "removes empty messages but never trims empty steps", "reassigns output.messages only"]) {
    const standIn = STAND_INS.find((item) => item.name === name);
    const hook = await loadPluginHook("data:text/javascript;base64," + Buffer.from(standIn.source).toString("base64"), "selftest-" + name.length);
    const selectedSets = name === "reassigns output.messages only"
      ? [[{ info: { id: "empty", role: "assistant" }, parts: [] }]]
      : sets;
    const report = await diffMessages(selectedSets, hook, oracles, `stand-in: ${name}`);
    const pass = report.divergentGroups > 0;
    ok = ok && pass;
    console.log(`${pass ? "ok  " : "FAIL"} diff --selftest reports divergences for stand-in "${name}" (${report.divergentGroups}/${report.total} groups diverged)`);
  }
  // deterministic generator check
  const same = jsonCanon(generateMessageArrays(50, 7)) === jsonCanon(generateMessageArrays(50, 7));
  ok = ok && same;
  console.log(`${same ? "ok  " : "FAIL"} seeded generator is deterministic for a fixed seed`);
  console.log(ok ? "DIFF SELFTEST: PASS" : "DIFF SELFTEST: FAIL");
  return ok;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.selftest) process.exit((await selftest()) ? 0 : 1);
  if (opt.error) { console.error("usage: node exam/diff.mjs [--count N] [--seed S] [--oracle <mjs>]... [--plugin <js>] [--out <json>] [--max-report K] | --selftest"); console.error(opt.error); process.exit(2); }
  const oraclePaths = opt.oraclePaths.length ? opt.oraclePaths : DEFAULT_ORACLES;
  const oracles = [];
  for (const p of oraclePaths) oracles.push(await loadOracle(p));
  const hook = await loadPluginHook(opt.pluginPath, "cli");
  const sets = generateMessageArrays(opt.count, opt.seed);
  const report = await diffMessages(sets, hook, oracles, opt.pluginPath);
  const outPath = opt.out || join(repo, "exam", "results", `diff-${opt.seed}-${opt.count}.json`);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1));
  console.log(`seed=${opt.seed} count=${report.total} plugin=${opt.pluginPath}`);
  for (const row of report.perOracle) console.log(`  vs ${row.oracle}: ${row.divergentGroups} divergent groups`);
  console.log(`divergent groups total: ${report.divergentGroups} of ${report.total}; full report written to ${outPath}`);
  for (const item of report.divergences.slice(0, opt.maxReport)) {
    console.log(`  DIFF group #${item.index} (oracles: ${item.disagreeingOracles.join(", ")}) input=${JSON.stringify(item.input).slice(0, 240)}`);
  }
  process.exit(report.divergentGroups ? 1 : 0);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) await main();
