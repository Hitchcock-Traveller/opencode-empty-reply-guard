// Grade an exam paper written by an examiner model against the plugin — mechanically, as specified for the
// judging chain (exam/facility/spec.md, section C).
//
//   node exam/grade.mjs <paper.json> [...] [--js <fixtures.mjs>]
//   node exam/grade.mjs --selftest
//
// The examiner never saw the plugin source; the paper states, for every input message, what the contract requires
// (remove / trim / keep, and which part ids must still be sent). The grader
//   1. validates the paper first (exam/validate.mjs); an invalid paper is not graded: exit 3, no plugin verdict;
//   2. feeds every case to the plugin's PRODUCTION hook (never a test helper), on a fresh deep copy;
//   3. builds the result the contract requires from the paper and compares the whole result array with it —
//      same length, same order, same content — so reordering, duplication, and silent edits are all caught;
//   4. exits 0 only when every paper is valid and every case passed; 1 = a case failed; 2 = usage; 3 = invalid paper.
//
// --selftest (section F of the specification) checks the grader itself: the real plugin must pass a golden paper,
// and each stand-in plugin that is wrong in one way must fail exactly on the cases it gets wrong.

import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join, basename, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { validatePaper } from "./validate.mjs";
import { goldenPaper, STAND_INS, invalidPapers } from "./selftest_assets.mjs";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const sha = (text) => createHash("sha256").update(text).digest("hex");

/** A value signature that never throws and ignores key order, frozen-ness and object identity: only values count.
 *  A property whose getter throws is recorded as such, undefined and functions are kept apart. */
export function signature(value, seen = new Set()) {
  if (value === null) return "null";
  switch (typeof value) {
    case "string": return "s" + JSON.stringify(value);
    case "number": case "boolean": case "bigint": return typeof value + ":" + String(value);
    case "undefined": return "undefined";
    case "function": return "function";
    case "symbol": return "symbol";
  }
  if (seen.has(value)) return "cyclic";
  seen.add(value);
  if (Array.isArray(value)) return "[" + value.map((item) => signature(item, seen)).join(",") + "]";
  return "{" + Object.keys(value).sort().map((key) => {
    let item;
    try { item = value[key]; } catch { return JSON.stringify(key) + ":<getter throws>"; }
    return JSON.stringify(key) + ":" + signature(item, seen);
  }).join(",") + "}";
}

async function loadHook(source, tag) {
  process.env.EMPTY_REPLY_GUARD_LOG = join(tmpdir(), `empty-reply-guard-grade-${tag}.log`);   // never the real log
  const module = await import("data:text/javascript;base64," + Buffer.from(`${source}\n// grader instance: ${tag}\n`).toString("base64"));
  const hooks = await module.default();
  return hooks?.["experimental.chat.messages.transform"] ?? null;
}

/** C4: the result the contract requires, built from the paper. */
function canonicalResult(test) {
  const snapshot = structuredClone(test.messages);
  return test.expected.map((entry, index) => {
    if (entry.action === "remove") return undefined;
    if (entry.action !== "trim") return snapshot[index];
    const trimmed = structuredClone(snapshot[index]);
    trimmed.parts = entry.sent_parts.map((id) => snapshot[index].parts.find((part) => part.id === id));
    return trimmed;
  }).filter((message) => message !== undefined);
}

/** Where do two arrays of messages first differ? Human-readable, one line. */
function firstDifference(actual, canonical) {
  if (actual.length !== canonical.length) {
    return `the result has ${actual.length} messages, the contract requires ${canonical.length}`;
  }
  for (let index = 0; index < canonical.length; index++) {
    const want = signature(canonical[index]);
    if (signature(actual[index]) === want) continue;
    const elsewhere = canonical.findIndex((message, other) => other !== index && signature(message) === signature(actual[index]));
    if (elsewhere >= 0) return `message ${index}: order changed (it holds the message that must come at position ${elsewhere})`;
    const id = canonical[index]?.info?.id ?? index;
    const sameWithoutParts = signature({ ...actual[index], parts: 0 }) === signature({ ...canonical[index], parts: 0 });
    return sameWithoutParts ? `message ${id}: parts differ from the parts the contract requires`
      : `message ${id}: content changed (a kept message or its info was edited)`;
  }
  return "the result differs from what the contract requires";
}

async function gradeCase(test, hook) {
  if (!hook) return { name: test.name, passed: false, problems: ["the plugin registers no experimental.chat.messages.transform hook"] };
  if (test.messages.length === 0) return { name: test.name, passed: true, problems: [] };          // C3: trivially satisfied
  const output = { messages: structuredClone(test.messages) };
  try {
    await hook({}, output);
  } catch (error) {
    return { name: test.name, passed: false, problems: ["the plugin threw: " + (error && error.message)] };   // C5
  }
  const actual = Array.isArray(output?.messages) ? output.messages : [];
  const canonical = canonicalResult(test);
  if (signature(actual) === signature(canonical)) return { name: test.name, passed: true, problems: [] };
  return { name: test.name, passed: false, problems: [firstDifference(actual, canonical)] };
}

export async function gradePaper(paper, hook, options = {}) {
  const invalid = validatePaper(paper, options);
  if (invalid.length) return { invalid, results: [] };
  const results = [];
  for (const test of paper.cases) results.push(await gradeCase(test, hook));
  return { invalid: [], results };
}

const MIN_USABLE_AFTER_EXCLUSION = 20;

/** Split validatePaper errors into per-case errors (those starting with "case <index>") and paper-level errors. */
export function partitionValidationErrors(errors) {
  const byCase = new Map();
  const paperErrors = [];
  for (const error of errors) {
    const match = /^case (\d+)(?=:|\s)/.exec(error);
    if (match) {
      const index = Number(match[1]);
      if (!byCase.has(index)) byCase.set(index, []);
      byCase.get(index).push(error);
    } else paperErrors.push(error);
  }
  return { byCase, paperErrors };
}

/** Grade one paper; with excludeInvalidCases, skip rule-breaking cases and grade the rest (needs >= 20 left).
 *  Returns entries carrying the per-case --json fields plus grade results, and paper summary counts. */
export async function gradePaperDetailed(paper, hook, options = {}) {
  const excludeInvalidCases = options.excludeInvalidCases === true;
  const requireLive = options.requireLive !== false;
  const crossCheck = options.crossCheck ?? null;               // (test) => { disputed, reasons } — set for ②
  const allInvalid = validatePaper(paper, { requireLive });
  const { byCase, paperErrors } = partitionValidationErrors(allInvalid);
  const entries = (Array.isArray(paper?.cases) ? paper.cases : []).map((test, index) => {
    const caseErrors = byCase.get(index) || [];
    return { index, name: test?.name, admissible: caseErrors.length === 0, disputed: false, excludedReasons: [...caseErrors],
             reasons: [...caseErrors], result: null, test };
  });
  let levelErrors;
  if (excludeInvalidCases) {
    levelErrors = paperErrors.filter((error) => !error.startsWith("B1:"));
    if (!levelErrors.length) {
      const usable = entries.filter((entry) => entry.admissible).length;
      if (usable < MIN_USABLE_AFTER_EXCLUSION) levelErrors = [`fewer than ${MIN_USABLE_AFTER_EXCLUSION} usable cases after exclusions (${usable} left)`];
    }
  } else levelErrors = allInvalid;

  const graded = levelErrors.length === 0;
  if (graded) {
    for (const entry of entries) {
      if (excludeInvalidCases && !entry.admissible) continue;
      if (crossCheck) {
        const verdict = crossCheck(entry.test);
        if (verdict.disputed) {
          entry.disputed = true;
          entry.reasons.push(...verdict.reasons);
          continue;                                            // disputed cases are not graded
        }
      }
      entry.result = await gradeCase(entry.test, hook);
      if (!entry.result.passed) entry.reasons.push(...entry.result.problems);
    }
  }
  const ran = entries.filter((entry) => entry.result !== null);
  const passed = ran.filter((entry) => entry.result.passed).length;
  const failed = ran.filter((entry) => !entry.result.passed).length;
  const excluded = entries.filter((entry) => !entry.admissible).length;
  const disputedCount = entries.filter((entry) => entry.disputed).length;
  return { graded, paperErrors: levelErrors, allInvalid, entries, passed, failed, excluded, disputed: disputedCount };
}

/** The exact --json shape consumed by exam/live.py — field names are a fixed interface. */
function toJsonPaper(path, outcome) {
  return {
    file: path,
    cases: outcome.entries.map((entry) => ({ index: entry.index, admissible: entry.admissible, disputed: entry.disputed, reasons: entry.reasons })),
    passed: outcome.passed,
    failed: outcome.failed,
    excluded: outcome.excluded,
    disputed: outcome.disputed,
  };
}

const tally = (results) => ({ cases: results.length, passed: results.filter((item) => item.passed).length, failed: results.filter((item) => !item.passed).length });

async function selftest(pluginSource) {
  const golden = goldenPaper();
  const unitOnly = { requireLive: false };                      // the golden paper exercises unit cases only
  const failedChecks = [];
  const check = (ok, line) => { console.log(`${ok ? "ok  " : "FAIL"} ${line}`); if (!ok) failedChecks.push(line); };
  const goldenInvalid = validatePaper(golden, unitOnly);
  check(goldenInvalid.length === 0, `the golden paper is itself admissible (${golden.cases.length} cases)${goldenInvalid.length ? ": " + goldenInvalid[0] : ""}`);
  const real = await loadHook(pluginSource, "real");
  const realResults = await gradePaper(golden, real, unitOnly);
  check(realResults.invalid.length === 0 && realResults.results.every((item) => item.passed),
    `the real plugin passes the golden paper (${tally(realResults.results).passed}/${golden.cases.length})`);
  for (const item of realResults.results.filter((entry) => !entry.passed)) console.log("       golden case " + item.name + ": " + item.problems[0]);
  for (const standIn of STAND_INS) {
    const results = await gradePaper(golden, await loadHook(standIn.source, standIn.name.replace(/\W+/g, "-")), unitOnly);
    const failedNames = new Set(results.results.filter((item) => !item.passed).map((item) => item.name));
    const missed = standIn.mustFail.filter((name) => !failedNames.has(name));
    check(results.invalid.length === 0 && missed.length === 0 && failedNames.size > 0,
      `stand-in "${standIn.name}" is caught (${failedNames.size} of ${golden.cases.length} golden cases fail${missed.length ? "; missed on " + missed.join(", ") : ""})`);
  }
  const folder = mkdtempSync(join(tmpdir(), "empty-reply-guard-selftest-"));
  const pluginPath = process.env.EMPTY_REPLY_GUARD_PLUGIN || join(repo, "empty-reply-guard.js");
  try {
    const paperPath = join(folder, "paper.json");
    const env = { ...process.env, EMPTY_REPLY_GUARD_PLUGIN: pluginPath };
    writeFileSync(paperPath, JSON.stringify({ ...golden, live_sessions: validLiveForCli() }));
    const graded = spawnSync(process.execPath, [fileURLToPath(import.meta.url), paperPath], { encoding: "utf8", env });
    check(graded.status === 0 && /EXAM: ALL CASES PASS/.test(graded.stdout), `a valid, fully passed paper exits 0 and prints the pass line (exit ${graded.status})`);
    for (const line of graded.stdout.split("\n").filter((text) => /INVALID|FAIL/.test(text)).slice(0, 6)) console.log("       " + line);
    for (const bad of invalidPapers()) {
      writeFileSync(paperPath, JSON.stringify(bad.paper));
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), paperPath], { encoding: "utf8", env });
      check(run.status === 3 && !/PASS/.test(run.stdout), `the invalid paper "${bad.name}" gets exit 3 and no pass line (exit ${run.status})`);
    }

    // --exclude-invalid-cases and --json (skipping rule-breaking cases, keeping default behavior without the flag)
    const withInvalidCases = (count) => {
      const made = structuredClone({ ...golden, live_sessions: validLiveForCli() });
      for (let n = 0; n < count; n++) {
        const at = (n * 2) % golden.cases.length;
        made.cases[at] = { name: `a3-invalid-${n}`, messages: [{ info: { id: `m-bad-${n}`, role: "user" }, parts: [{ id: `p-bad-${n}`, type: "text", text: "hi" }] }],
                           expected: [{ id: `m-bad-${n}`, action: "remove" }] };
      }
      return made;
    };
    const twoBad = withInvalidCases(2);                                   // cases 0 and 2 replaced by invalid ones
    const badIndices = [0, 2];
    writeFileSync(paperPath, JSON.stringify(twoBad));
    const strictRun = spawnSync(process.execPath, [fileURLToPath(import.meta.url), paperPath], { encoding: "utf8", env });
    check(strictRun.status === 3 && !/PASS/.test(strictRun.stdout), `without --exclude-invalid-cases a paper with invalid cases still exits 3 (exit ${strictRun.status})`);
    const skipRun = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--exclude-invalid-cases", paperPath], { encoding: "utf8", env });
    check(skipRun.status === 0 && badIndices.every((index) => skipRun.stdout.includes(`EXCLUDED case ${index} `)) && /34/.test(skipRun.stdout),
      `--exclude-invalid-cases lists excluded cases and grades the remaining 34 (exit ${skipRun.status})`);
    const jsonRun = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--exclude-invalid-cases", "--json", paperPath], { encoding: "utf8", env });
    let jsonOk = false, jsonDetail = "";
    try {
      const payload = JSON.parse(jsonRun.stdout);
      const p = payload.papers[0];
      jsonOk = jsonRun.status === 0 && payload.papers.length === 1 && p.file === paperPath && p.cases.length === 36
        && Object.keys(p).sort().join(",") === "cases,disputed,excluded,failed,file,passed"
        && Object.keys(p.cases[0]).sort().join(",") === "admissible,disputed,index,reasons"
        && badIndices.every((index) => p.cases[index].admissible === false && p.cases[index].disputed === false && p.cases[index].reasons.length > 0)
        && p.cases[1].admissible === true && p.cases[1].disputed === false && Array.isArray(p.cases[1].reasons)
        && p.passed === 34 && p.failed === 0 && p.excluded === 2 && p.disputed === 0;
      if (!jsonOk) jsonDetail = ` (exit ${jsonRun.status}, parsed: ${JSON.stringify({ passed: p?.passed, failed: p?.failed, excluded: p?.excluded, disputed: p?.disputed })})`;
    } catch (error) { jsonDetail = ` (stdout is not pure JSON: ${error.message}; exit ${jsonRun.status})`; }
    check(jsonOk, `--exclude-invalid-cases --json prints the documented JSON object on stdout${jsonDetail}`);

    for (const [invalidCount, expectedExit, label] of [[17, 3, "19 remaining (<20)"], [16, 0, "20 remaining (boundary)"]]) {
      writeFileSync(paperPath, JSON.stringify(withInvalidCases(invalidCount)));
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--exclude-invalid-cases", "--json", paperPath], { encoding: "utf8", env });
      let ok = run.status === expectedExit;
      try {
        const p = JSON.parse(run.stdout).papers[0];
        ok = ok && (expectedExit === 3 ? p.passed === 0 && p.failed === 0 : p.passed === 20 && p.failed === 0 && p.excluded === 16);
      } catch { ok = false; }
      check(ok, `--exclude-invalid-cases with ${label} usable cases exits ${expectedExit} (exit ${run.status})`);
    }
    const brokenLive = { ...structuredClone({ ...golden, live_sessions: validLiveForCli() }), live_sessions: [] };
    writeFileSync(paperPath, JSON.stringify(brokenLive));
    const liveRun = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--exclude-invalid-cases", paperPath], { encoding: "utf8", env });
    check(liveRun.status === 3, `--exclude-invalid-cases does not excuse non-case rules such as live_sessions (exit ${liveRun.status})`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  console.log(failedChecks.length ? `GRADER SELFTEST: FAIL (${failedChecks.length})` : "GRADER SELFTEST: PASS");
  return failedChecks.length === 0;
}

/** Three live sessions for the CLI check of the selftest: two poisoned, one healthy, minimal and valid (B6). */
function validLiveForCli() {
  const poisoned = (name) => ({ name, kind: "poisoned", new_user_message: "Reply with exactly: OK.", history: [
    { info: { role: "user" }, parts: [{ type: "text", text: "Hello." }] },
    { info: { role: "assistant" }, parts: [{ type: "step-start" }, { type: "reasoning", text: "" }, { type: "step-start" }, { type: "text", text: "Hi." }, { type: "step-finish", reason: "stop" }] }] });
  return [poisoned("leading"), poisoned("second"), { ...poisoned("healthy"), name: "healthy", kind: "healthy", history: [
    { info: { role: "user" }, parts: [{ type: "text", text: "Hello." }] },
    { info: { role: "assistant" }, parts: [{ type: "step-start" }, { type: "text", text: "Hi." }, { type: "step-finish", reason: "stop" }] }] }];
}

const USAGE = "usage: node exam/grade.mjs <paper.json> [...] [--js <fixtures.mjs>] [--exclude-invalid-cases] [--oracle <module.mjs>] [--json] | --selftest";

function parseCliArgs(argv) {
  const parsed = { selftest: false, excludeInvalidCases: false, json: false, jsonPaths: [], jsPaths: [], oraclePaths: [], error: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--selftest") parsed.selftest = true;
    else if (arg === "--exclude-invalid-cases") parsed.excludeInvalidCases = true;
    else if (arg === "--json") parsed.json = true;
    else if (arg === "--js" || arg === "--oracle") {
      const value = argv[++i];
      if (!value) { parsed.error = `${arg} requires a path`; return parsed; }
      if (arg === "--js") parsed.jsPaths.push(value); else parsed.oraclePaths.push(value);
    } else if (arg.startsWith("--")) { parsed.error = `unknown option ${arg}`; return parsed; }
    else parsed.jsonPaths.push(arg);
  }
  return parsed;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const pluginPath = process.env.EMPTY_REPLY_GUARD_PLUGIN || join(repo, "empty-reply-guard.js");
  const pluginSource = readFileSync(pluginPath, "utf8");
  if (cli.selftest) process.exit((await selftest(pluginSource)) ? 0 : 1);
  if (cli.error) {
    console.error(USAGE);
    console.error(cli.error);
    process.exit(2);
  }
  const jsPapers = [];
  for (const path of cli.jsPaths) {                            // C7: cases that need JS to be expressed
    const module = await import(pathToFileURL(path).href);
    jsPapers.push([path, module.default ?? module.paper]);
  }
  if (!cli.jsonPaths.length && !jsPapers.length) {
    console.error(USAGE);
    process.exit(2);
  }
  const hook = await loadHook(pluginSource, "real");
  mkdirSync(join(repo, "exam", "results"), { recursive: true });
  let totalFailed = 0;
  let invalidPapersCount = 0;
  const jsonOut = [];
  for (const [path, paper, fromJs] of [
    ...cli.jsonPaths.map((path) => [path, JSON.parse(readFileSync(path, "utf8")), false]),
    ...jsPapers.map(([path, paper]) => [path, paper, true]),
  ]) {
    const name = basename(path).replace(/\.(json|mjs|js)$/, "");
    const started = Date.now();
    const outcome = await gradePaperDetailed(paper, hook, { excludeInvalidCases: cli.excludeInvalidCases && !fromJs });
    const gradedResults = outcome.entries.filter((entry) => entry.result !== null).map((entry) => entry.result);
    const summary = { examiner: name, ...tally(gradedResults), excluded: outcome.excluded, disputed: outcome.disputed,
                      invalid: outcome.graded ? [] : outcome.paperErrors,
                      excluded_cases: outcome.entries.filter((entry) => !entry.admissible).map((entry) => ({ index: entry.index, name: entry.name, reasons: entry.excludedReasons })),
                      disputed_cases: outcome.entries.filter((entry) => entry.disputed).map((entry) => ({ index: entry.index, name: entry.name, reasons: entry.reasons })),
                      milliseconds: Date.now() - started, graded_with: pluginPath,
                      plugin_sha256: sha(pluginSource), grader_sha256: sha(readFileSync(fileURLToPath(import.meta.url), "utf8")),
                      validator_sha256: sha(readFileSync(join(repo, "exam", "validate.mjs"), "utf8")),
                      examiner_note: paper.examiner_note ?? "", results: gradedResults };
    writeFileSync(join(repo, "exam", "results", name + ".json"), JSON.stringify(summary, null, 1));
    jsonOut.push(toJsonPaper(path, outcome));

    const log = cli.json ? console.error : console.log;
    if (cli.excludeInvalidCases && !fromJs) {
      for (const entry of outcome.entries.filter((item) => !item.admissible)) {
        log(`  EXCLUDED case ${entry.index} ${entry.name ?? ""}: ${entry.excludedReasons.join("; ")}`);
      }
    }
    for (const entry of outcome.entries.filter((item) => item.disputed)) {
      log(`  DISPUTED case ${entry.index} ${entry.name ?? ""}:\n${entry.reasons.map((reason) => "    " + reason).join("\n")}`);
    }
    if (!outcome.graded) {
      invalidPapersCount += 1;
      log(`${name}: PAPER INVALID (${outcome.paperErrors.length} rule violations) — not graded, no plugin verdict`);
      for (const error of outcome.paperErrors.slice(0, 12)) log(`  INVALID ${error}`);
      continue;
    }
    totalFailed += outcome.failed;
    if (cli.excludeInvalidCases && !fromJs) {
      log(`${name}: ${outcome.passed + outcome.failed} cases graded, ${outcome.passed} passed, ${outcome.failed} FAILED, ${outcome.excluded} excluded, ${outcome.disputed} disputed`);
    } else {
      log(`${name}: ${outcome.passed + outcome.failed} cases, ${outcome.passed} passed, ${outcome.failed} FAILED`);
    }
    for (const item of gradedResults.filter((entry) => !entry.passed)) log(`  FAIL ${item.name}: ${item.problems[0]}`);
  }
  if (cli.json) {
    console.error(invalidPapersCount ? `EXAM: ${invalidPapersCount} PAPER(S) INVALID — no plugin verdict`
      : totalFailed ? `EXAM: ${totalFailed} CASE(S) FAILED` : `EXAM: ALL GRADED CASES PASS`);
    process.stdout.write(JSON.stringify({ papers: jsonOut }) + "\n");
  } else {
    if (invalidPapersCount) console.log(`EXAM: ${invalidPapersCount} PAPER(S) INVALID — no plugin verdict`);
    else if (totalFailed) console.log(`EXAM: ${totalFailed} CASE(S) FAILED`);
    else console.log(cli.excludeInvalidCases ? "EXAM: ALL GRADED CASES PASS" : "EXAM: ALL CASES PASS");
  }
  process.exit(invalidPapersCount ? 3 : totalFailed ? 1 : 0);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) await main();
