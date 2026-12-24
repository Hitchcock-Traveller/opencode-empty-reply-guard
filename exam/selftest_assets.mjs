// Assets for the grader's selftest (specification of the judging chain, section F): a golden paper whose answers
// follow straight from the contract, stand-in plugins that are each wrong in one specific way and must be caught,
// and papers that are invalid and must be rejected. Everything is exercised through the production hook.

let counter = 0;
const next = () => `c${++counter}`;
const user = (text) => ({ info: { id: next(), role: "user" }, parts: text === null ? [] : [{ id: next(), type: "text", text }] });
const assistant = (parts, extra = {}) => ({ info: { id: next(), role: "assistant", ...extra }, parts });
const part = (type, fields = {}) => ({ id: next(), type, ...fields });
const S = () => part("step-start");
const F = () => part("step-finish", { reason: "stop" });
const T = (text) => part("text", { text });
const R = (text, extra = {}) => part("reasoning", { text, ...extra });
const ids = (message) => message.parts.filter((p) => p && typeof p.id === "string").map((p) => p.id);
const keep = (message) => ({ id: message.info.id, action: "keep", sent_parts: ids(message) });
const clean = () => assistant([S(), R("why"), T("fine"), F()], { time: { created: 1 } });

/** 7 poison shapes × 3 clean prefixes = 21 generated cases. drop = the positions of the parts of the empty step(s). */
const POISON = {
  "leading-reasoning": { parts: () => [S(), R(""), S(), R("why"), T("x"), F()], drop: [0, 1] },
  "leading-text": { parts: () => [S(), T(""), S(), T("x"), F()], drop: [0, 1] },
  "middle": { parts: () => [S(), T("a"), F(), S(), T(" "), F(), S(), T("b"), F()], drop: [3, 4, 5] },
  "trailing": { parts: () => [S(), T("a"), F(), S(), R(""), F()], drop: [3, 4, 5] },
  "trailing-unclosed": { parts: () => [S(), T("a"), F(), S(), R("")], drop: [3, 4] },
  "whole-empty-steps": { parts: () => [S(), R(""), F(), S(), T(""), F()], drop: "all" },
  "double-empty": { parts: () => [S(), R(""), S(), T("x"), F(), S(), R(""), F()], drop: [0, 1, 5, 6, 7] },
};

/** A golden paper: every answer follows from the contract without interpretation. 36 cases, all hand-checked. */
export function goldenPaper() {
  counter = 0;
  const cases = [];
  for (const [shape, { parts, drop }] of Object.entries(POISON)) {
    for (const prefix of [1, 2, 3]) {
      const messages = [];
      for (let index = 0; index < prefix; index++) messages.push(user(`question ${index}`), clean());
      const poisoned = assistant(parts());
      messages.push(poisoned, user("continue"));
      const expected = messages.map((message) => keep(message));
      expected[messages.indexOf(poisoned)] = drop === "all" ? { id: poisoned.info.id, action: "remove" }
        : { id: poisoned.info.id, action: "trim", sent_parts: ids(poisoned).filter((_id, index) => !drop.includes(index)) };
      cases.push({ name: `${shape}-p${prefix}`, messages, expected });
    }
  }
  const add = (name, build) => { const made = build(); cases.push({ name, messages: made[0], expected: made[1] }); };

  add("summary-empty-is-kept", () => { const q = user("q"), a = assistant([], { summary: true }), r = user("r");
    return [[q, a, r], [keep(q), { id: a.info.id, action: "keep", sent_parts: [] }, keep(r)]]; });
  add("compaction-mode-kept", () => { const q = user("q"), a = assistant([], { mode: "compaction" });
    return [[q, a], [keep(q), { id: a.info.id, action: "keep", sent_parts: [] }]]; });
  add("user-empty-parts-kept", () => { const a = user(null), b = user(" ");
    return [[a, b], [{ id: a.info.id, action: "keep", sent_parts: [] }, keep(b)]]; });
  add("signed-empty-reasoning-is-content", () => { const q = user("q"), a = assistant([S(), R("", { metadata: { anthropic: { signature: "sig" } } }), F()]);
    return [[q, a], [keep(q), keep(a)]]; });
  add("unknown-type-is-content", () => { const q = user("q"), a = assistant([S(), part("some-future-part"), F()]);
    return [[q, a], [keep(q), keep(a)]]; });
  add("empty-string-type-is-content", () => { const q = user("q"), a = assistant([S(), part("", { text: "" }), F()]);
    return [[q, a], [keep(q), keep(a)]]; });
  add("file-part-is-content", () => { const q = user("q"), a = assistant([S(), part("file", { mime: "text/plain", url: "data:,x" }), F()]);
    return [[q, a], [keep(q), keep(a)]]; });
  add("tool-any-state-is-content", () => { const q = user("q"), a = assistant([S(), part("tool", { tool: "bash", state: { status: "error" } }), F()]);
    return [[q, a], [keep(q), keep(a)]]; });
  add("id-less-empty-assistant-is-removed", () => { const a = { info: { role: "assistant" }, parts: [] }, r = user("r");
    return [[a, r], [{ id: null, action: "remove" }, keep(r)]]; });
  add("null-and-missing-info-kept", () => { const q = user("q"), orphan = { parts: [T("orphan")] }, a = assistant([]), r = user("r");
    return [[q, null, orphan, a, r], [keep(q), { id: null, action: "keep" }, { id: null, action: "keep", sent_parts: ids(orphan) }, { id: a.info.id, action: "remove" }, keep(r)]]; });
  add("implicit-first-step-empty-prefix-trimmed", () => { const a = assistant([T(""), S(), T("x"), F()]);
    return [[a], [{ id: a.info.id, action: "trim", sent_parts: ids(a).slice(1) }]]; });
  add("non-object-part-left-whole", () => { const a = assistant([S(), 42, F(), S(), R(""), S(), T("x"), F()]);
    return [[a], [{ id: a.info.id, action: "keep", sent_parts: ids(a) }]]; });
  add("typeless-object-part-left-whole", () => { const a = assistant([S(), { id: next(), foo: 1 }, F()]);
    return [[a], [{ id: a.info.id, action: "keep", sent_parts: ids(a) }]]; });
  add("non-array-parts-kept", () => { const a = assistant(null), r = user("r");
    return [[a, r], [{ id: a.info.id, action: "keep" }, keep(r)]]; });
  add("zero-messages", () => [[], []]);
  return { examiner_note: "golden paper (grader selftest)", cases, live_sessions: [] };
}

const hook = (body) => `export default async function P() { return { "experimental.chat.messages.transform": (input, output) => { ${body} } }; }`;
const HELPERS = `
const a = (m) => m && m.info && m.info.role === "assistant";
const content = (p) => { if (!p || typeof p !== "object") return false; const t = typeof p.type === "string" ? p.type : "";
  if (t === "text" || t === "reasoning") return typeof p.text === "string" && p.text.trim().length > 0;
  if (t === "tool") return true; return t !== "" && !["step-start", "step-finish", "snapshot", "patch"].includes(t); };
const steps = (m) => { const all = []; let cur = null; for (const p of m.parts) { if (p && p.type === "step-start") { if (cur) all.push(cur); cur = []; } else { if (!cur) cur = []; cur.push(p); } } if (cur) all.push(cur); return all; };`;

/** Each stand-in is wrong in ONE way; the grader must fail it on every case named in mustFail. */
export const STAND_INS = [
  { name: "changes nothing", mustFail: ["leading-reasoning-p1", "whole-empty-steps-p1", "id-less-empty-assistant-is-removed"], source: hook(`return output;`) },
  { name: "has no hook at all", mustFail: ["leading-reasoning-p1"], source: `export default async function P() { return {}; }` },
  { name: "removes every assistant message", mustFail: ["leading-reasoning-p1", "summary-empty-is-kept"], source: hook(`
    const drop = []; output.messages.forEach((m, i) => { if (a(m)) drop.push(i); }); for (let k = drop.length - 1; k >= 0; k--) output.messages.splice(drop[k], 1); return output;`) },
  { name: "removes empty messages but never trims empty steps", mustFail: ["leading-reasoning-p1", "middle-p2"], source: hook(`
    const drop = []; output.messages.forEach((m, i) => { if (a(m) && Array.isArray(m.parts)) { const s = steps(m); if (m.parts.length === 0 || (s.length && s.every((x) => !x.some(content)))) drop.push(i); } });
    for (let k = drop.length - 1; k >= 0; k--) output.messages.splice(drop[k], 1); return output;`) },
  { name: "trims correctly but rewrites a retained part", mustFail: ["leading-reasoning-p1"], source: hook(`
    for (const m of output.messages) { if (!a(m) || !Array.isArray(m.parts)) continue; const dead = new Set(steps(m).filter((s) => !s.some(content)).flat());
      m.parts = m.parts.filter((p) => !dead.has(p)); for (const p of m.parts) if (p.type === "text") p.text = p.text.toUpperCase(); } return output;`) },
  { name: "swaps the first two messages", mustFail: ["leading-text-p3", "summary-empty-is-kept"], source: hook(`
    if (output.messages.length > 1) { const [x, y] = output.messages; output.messages[0] = y; output.messages[1] = x; } return output;`) },
  { name: "appends a copy of an assistant message", mustFail: ["leading-reasoning-p1"], source: hook(`
    const first = output.messages.find((m) => a(m) && m.parts.length); if (first) output.messages.push(structuredClone(first)); return output;`) },
  { name: "throws on malformed input", mustFail: ["null-and-missing-info-kept"], source: hook(`
    for (const m of output.messages) { if (!m || !m.info) throw new Error("malformed"); } return output;`) },
  { name: "removes empty summary messages", mustFail: ["summary-empty-is-kept", "compaction-mode-kept"], source: hook(`
    const drop = []; output.messages.forEach((m, i) => { if (m && m.info && (m.info.summary === true || m.info.mode === "compaction") && m.parts.length === 0) drop.push(i); });
    for (let k = drop.length - 1; k >= 0; k--) output.messages.splice(drop[k], 1); return output;`) },
  { name: "treats whitespace-only text as content", mustFail: ["leading-text-p1", "middle-p2"], source: hook(`
    const blank = (p) => content(p) || (p && typeof p === "object" && p.type === "text" && typeof p.text === "string" && p.text.length > 0);
    for (const m of output.messages) { if (!a(m) || !Array.isArray(m.parts)) continue; const dead = new Set(steps(m).filter((s) => !s.some(blank)).flat());
      if (dead.size) m.parts = m.parts.filter((p) => !dead.has(p)); } return output;`) },
  { name: "correct actions but deletes a field of every message", mustFail: ["leading-reasoning-p2", "leading-text-p3"], source: hook(`
    for (const m of output.messages) { if (m && m.info) delete m.info.time; } return output;`) },
  { name: "reassigns output.messages only", mustFail: ["leading-reasoning-p1"], source: hook(`output.messages = [];`) },
];

/** Papers that must be rejected before any grading (exit code 3). Each starts from one valid case. */
export function invalidPapers() {
  counter = 0;
  const valid = () => { const q = user("q"), a = clean(), r = user("r"); return { name: "only", messages: [q, a, r], expected: [keep(q), keep(a), keep(r)] }; };
  const alter = (change) => { const base = valid(); change(base); return { cases: [base], live_sessions: [] }; };
  return [
    { name: "no cases at all", paper: { cases: [], live_sessions: [] } },
    { name: "fewer than 30 cases", paper: { cases: [valid()], live_sessions: [] } },
    { name: "expected does not line up with the messages", paper: alter((c) => { c.expected = c.expected.slice(0, 1); }) },
    { name: "an unclassifiable message expected remove", paper: alter((c) => { c.messages = [assistant(null)]; c.expected = [{ id: c.messages[0].info.id, action: "remove" }]; }) },
    { name: "keep without sent_parts on a message with a parts array", paper: alter((c) => { c.messages = [clean()]; c.expected = [{ id: c.messages[0].info.id, action: "keep" }]; }) },
    { name: "trim on a message with a part that has no id", paper: alter((c) => { c.messages = [assistant([S(), { type: "text", text: "" }, S(), { type: "text", text: "x" }, F()])]; c.expected = [{ id: c.messages[0].info.id, action: "trim", sent_parts: [] }]; }) },
    { name: "a null live session instead of crashing the validator", paper: alter((c) => { c.live_sessions = [null, null, null]; }) },
  ];
}
