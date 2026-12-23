// The one admissibility check for exam papers (specification of the judging chain, section B).
// Used by everything that touches a paper: collection (ask_examiners.py), grading (grade.mjs) and the live exam
// (live.py). A paper that breaks any rule is INVALID: it is not graded and gives no plugin verdict.
//
//   import { validatePaper, validateLive } from "./validate.mjs"
//   node exam/validate.mjs <paper.json>          prints the errors; exit 0 = valid, 1 = invalid
//   node exam/validate.mjs --live <paper.json>   checks only the live sessions
//
import { readFileSync } from "node:fs";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const MIN_CASES = 30;
const LIVE_TOOLS = new Set(["bash", "read"]);
const NEVER_CONTENT = new Set(["step-start", "step-finish", "snapshot", "patch"]);

/** A1. Whether a part carries model-visible content. */
export function isContent(part) {
  if (!isObject(part)) return false;                                       // only reachable outside live sessions
  const type = part.type;
  if (typeof type !== "string") return false;
  if (type === "text") return typeof part.text === "string" && part.text.trim().length > 0;   // B7: JavaScript's own trim
  if (type === "tool" || type === "file") return true;
  if (type === "reasoning" || type === "step-reasoning") {
    const nested = isObject(part.metadata) && isObject(part.metadata.anthropic) ? part.metadata.anthropic.signature : undefined;
    return (typeof part.text === "string" && part.text.trim().length > 0) || nested !== undefined && nested !== null
      || part.signature !== undefined && part.signature !== null;
  }
  return !NEVER_CONTENT.has(type);                                          // unknown types are content, '' included
}

/** A4. Splits assistant parts into steps; parts before the first step-start form an implicit first step. */
export function splitSteps(parts) {
  const steps = [];
  let current = null;
  let seenStart = false;
  for (const part of parts) {
    if (isObject(part) && part.type === "step-start") {
      if (seenStart || current !== null) steps.push(current ?? []);     // closes the previous step, even a zero-part one
      current = [];
      seenStart = true;
    } else {
      if (current === null) current = [];                               // parts before the first step-start: an implicit step
      current.push(part);
    }
  }
  steps.push(current ?? []);
  return steps;
}

/** A4. Whether an assistant message that can be classified is empty or contains an empty step. */
export function emptyAssistantStep(parts) {
  if (!Array.isArray(parts) || parts.length === 0) return true;
  const steps = splitSteps(parts);
  return steps.length === 0 || steps.some((step) => !step.some(isContent));
}

/** True when the message object itself can be inspected (B3: it has a string info.id). */
export const inspectable = (message) => isObject(message) && isObject(message.info) && typeof message.info.id === "string";

/** A3. An assistant message the plugin may classify and therefore change. */
export function isClassifiableAssistant(message) {
  return isObject(message) && isObject(message.info) && message.info.role === "assistant"
    && message.info.summary !== true && message.info.mode !== "compaction"
    && Array.isArray(message.parts) && message.parts.every((part) => isObject(part) && typeof part.type === "string");
}
const reportableIds = (parts) => (Array.isArray(parts) ? parts.filter((part) => isObject(part) && typeof part.id === "string").map((part) => part.id) : null);

export function validatePaper(paper, { requireLive = true } = {}) {
  const errors = [];
  if (!isObject(paper)) return ["the paper is not a JSON object"];
  const cases = paper.cases;
  if (!Array.isArray(cases) || cases.length === 0) return ["cases missing or empty"];
  if (cases.length < MIN_CASES) errors.push(`B1: at least ${MIN_CASES} cases required, found ${cases.length}`);
  cases.forEach((test, index) => {
    const tag = `case ${index}${isObject(test) && typeof test.name === "string" ? ` (${test.name})` : ""}`;
    if (!isObject(test) || !Array.isArray(test.messages) || !Array.isArray(test.expected)) {
      errors.push(`${tag}: messages and expected must both be arrays`);
      return;
    }
    if (test.expected.length !== test.messages.length) {
      errors.push(`${tag}: expected must have one entry per message (${test.messages.length} messages, ${test.expected.length} entries)`);
      return;
    }
    const messageIds = new Set();
    const partIds = new Set();
    test.messages.forEach((message, position) => {
      const entry = test.expected[position];
      const label = `${tag} message ${position}`;
      if (!isObject(entry)) {
        errors.push(`${label}: expected entry is not an object`);
        return;
      }
      const classifiable = isClassifiableAssistant(message);
      const named = inspectable(message);
      if (named ? entry.id !== message.info.id : entry.id !== null) {                    // naming only (B3)
        errors.push(`${label}: expected id must ${named ? "equal the message's info.id" : "be null when the message has no string info.id"}`);
      }
      if (named) {
        if (messageIds.has(message.info.id)) errors.push(`${label}: duplicate message id ${message.info.id}`);
        messageIds.add(message.info.id);
      }
      if (Array.isArray(message?.parts)) {
        message.parts.forEach((part, at) => {
          if (isObject(part) && typeof part.id === "string") {
            if (partIds.has(part.id)) errors.push(`${label}: duplicate part id ${part.id}`);
            partIds.add(part.id);
          }
        });
      }
      if (!["keep", "trim", "remove"].includes(entry.action)) {                            // B4
        errors.push(`${label}: action must be keep, trim or remove`);
        return;
      }
      if (!classifiable) {                                                                 // A3: left unchanged as a whole
        if (entry.action !== "keep") errors.push(`${label}: a message that cannot be classified must be expected keep`);
        const listed = reportableIds(message && message.parts);
        const allowed = entry.sent_parts === undefined || entry.sent_parts === null
          || (Array.isArray(entry.sent_parts) && (entry.sent_parts.length === 0 || JSON.stringify(entry.sent_parts) === JSON.stringify(listed)));
        if (!allowed) errors.push(`${label}: sent_parts of an unclassifiable message may only be omitted, null, [] or its own part ids`);   // never compared (B4)
        return;
      }
      if (entry.action === "remove") {
        if (entry.sent_parts !== undefined) errors.push(`${label}: remove must not carry sent_parts`);
        return;
      }
      const ids = reportableIds(message.parts);
      const sent = entry.sent_parts;
      if (entry.action === "trim" && ids.length !== message.parts.length) {
        errors.push(`${label}: trim is not possible when a part has no string id, because the paper could not name it (round 3, Kimi)`);
        return;
      }
      if (!Array.isArray(sent)) {
        errors.push(`${label}: ${entry.action} requires sent_parts`);
        return;
      }
      let cursor = -1;
      for (const id of sent) {
        const found = ids.indexOf(id, cursor + 1);
        if (found < 0) {
          errors.push(`${label}: sent_parts must list the message's part ids in their original order`);
          return;
        }
        cursor = found;
      }
      if (entry.action === "keep" && sent.length !== ids.length) errors.push(`${label}: keep must list every part id`);
      if (entry.action === "trim" && (sent.length === 0 || sent.length >= ids.length)) errors.push(`${label}: trim must keep fewer parts than before, at least one`);
    });
  });
  if (requireLive) errors.push(...validateLive(paper.live_sessions));
  return errors;
}

export function validateLive(sessions) {
  if (!Array.isArray(sessions) || sessions.length !== 3) return ["live_sessions must contain exactly three sessions"];
  const errors = [];
  const kinds = sessions.map((session) => (isObject(session) ? session.kind : undefined));
  if (kinds.filter((kind) => kind === "poisoned").length !== 2 || kinds.filter((kind) => kind === "healthy").length !== 1) {
    errors.push(`live_sessions must be two poisoned and one healthy, got ${JSON.stringify(kinds)}`);
  }
  sessions.forEach((session, number) => {
    if (!isObject(session)) {
      errors.push(`live session ${number} is not an object`);
      return;
    }
    const name = `live ${typeof session.name === "string" ? session.name : number}`;
    const history = session.history;
    if (!Array.isArray(history) || history.length < 2 || history.length > 8 || history.length % 2 !== 0) {
      errors.push(`${name}: history must have 2, 4, 6 or 8 messages`);
      return;
    }
    let poisoned = false;
    history.forEach((message, index) => {
      const want = index % 2 === 0 ? "user" : "assistant";
      const label = `${name} message ${index}`;
      if (!isObject(message) || !isObject(message.info) || Object.keys(message.info).length !== 1 || message.info.role !== want) {
        errors.push(`${label}: info must be exactly { "role": "${want}" }`);
        return;
      }
      if (!Array.isArray(message.parts) || message.parts.length === 0) {
        errors.push(`${label}: parts must be a non-empty array`);
        return;
      }
      if (want === "user") {
        if (message.parts.some((part) => !isObject(part) || part.type !== "text" || typeof part.text !== "string")) errors.push(`${label}: user parts must be text only`);
        return;
      }
      let open = false;
      const valid = message.parts.every((part) => {
        if (!isObject(part)) return false;
        if (part.type === "step-start") {
          open = true;                                                   // a step also ends implicitly at the next step-start
          return true;
        }
        if (!open) return false;
        if (part.type === "step-finish") {
          open = false;
          return true;
        }
        if (part.type === "reasoning" || part.type === "text") return typeof part.text === "string";
        if (part.type === "tool") {
          const state = part.state;
          return LIVE_TOOLS.has(part.tool) && typeof part.callID === "string" && part.callID.startsWith("call_")
            && isObject(state) && state.status === "completed" && isObject(state.input) && typeof state.output === "string" && typeof state.title === "string";
        }
        return false;
      });
      // B6 as amended: a step may end at its step-finish, at the next step-start, or at the end of the message —
      // an aborted step never carries a step-finish (every real incident message ends that way).
      if (!valid) errors.push(`${label}: parts must form valid steps (step-start, then reasoning | text | tool, then step-finish or the next step-start)`);
      if (emptyAssistantStep(message.parts)) poisoned = true;
    });
    if (typeof session.new_user_message !== "string" || !session.new_user_message.trim()) errors.push(`${name}: new_user_message must be a non-blank string`);
    if (session.kind === "poisoned" && !poisoned) errors.push(`${name}: marked poisoned but has no empty assistant step`);
    if (session.kind === "healthy" && poisoned) errors.push(`${name}: marked healthy but contains an empty assistant step`);
  });
  return errors;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href) {
  const liveOnly = process.argv[2] === "--live";
  const path = liveOnly ? process.argv[3] : process.argv[2];
  if (!path) {
    console.error("usage: node exam/validate.mjs [--live] <paper.json>");
    process.exit(2);
  }
  const paper = JSON.parse(readFileSync(path, "utf8"));
  const errors = liveOnly ? validateLive(paper.live_sessions) : validatePaper(paper);
  for (const error of errors) console.log("INVALID: " + error);
  if (!errors.length) console.log(liveOnly ? "LIVE SESSIONS VALID" : "PAPER VALID");
  process.exit(errors.length ? 1 : 0);
}
