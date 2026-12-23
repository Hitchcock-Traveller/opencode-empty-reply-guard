/**
 * empty-reply-guard — opencode plugin that keeps dead assistant steps out of every model request.
 *
 * Why (2026-12-22): when a Kimi stream (kimi-coding/k3.1-pro) dies right after emitting an empty reasoning
 * part, opencode retries inside the same assistant message and keeps the aborted attempt as a leading step
 * (step-start + reasoning("")). If no retry follows, the whole message is just that empty step. Either way
 * the next request carries an assistant step with no content, and the Kimi API rejects it with HTTP 400:
 *   "the message at position N with role 'assistant' must not be empty"
 * From then on every request of that session fails the same way (blank instant replies); the session is dead.
 * Between 2026-11-26 and 2026-12-22 this killed at least 9 sessions.
 *
 * What it enforces, mechanically, right before every model call (request only, nothing is deleted from storage):
 *   1. An assistant message whose steps carry no content at all is left out of the request.
 *   2. Inside an assistant message, every step that carries no content (an aborted attempt) is left out.
 *   3. Kept untouched: any step with text, a tool call, a file, non-empty or signed reasoning, or a part type this
 *      plugin does not know (the empty string included); every message that cannot be classified — not an assistant
 *      message, a compaction summary, parts missing or not an array, or an element that is not an object with a
 *      string type; and anything that throws while being inspected.
 *
 * Hook contract (opencode 1.19.5, read from the binary): "experimental.chat.messages.transform" is triggered
 * with (input = {}, output = { messages }) just before the stored messages are converted for the provider
 * (also on the compaction path). Its return value is discarded, so the array is mutated in place. The message
 * currently being generated is not part of that array.
 *
 * Export contract, learned the hard way: this module must export ONLY the plugin factory as its default export.
 * opencode 1.19.5 treats every exported function as a plugin entry point and calls it; the 2026-11-30 draft
 * (CommonJS) never loaded ("Plugin export is not a function"), and a 2026-12-22 draft that also exported its
 * helper functions made `opencode run` die at startup ("{} is not iterable"). The helpers are therefore attached
 * to the factory as properties (for the tests), not exported. Same default-export shape as dispatch-guard.js.
 *
 * Safety: the transform never throws; on any unexpected input the messages are left unchanged (fail open).
 * Log (sparse): C:\Users\rog\.agents\logs\empty-reply-guard.log — LOADED once, CALL on the first transform,
 * STATS every 500 calls, one line per REMOVE / TRIM. EMPTY_REPLY_GUARD_LOG redirects it for tests.
 * Kill switch: create an empty file "empty-reply-guard.off" next to this plugin and restart opencode.
 *
 * Tests: C:\Users\rog\.agents\bin\test_empty_reply_guard.mjs (structure-only fixtures of the real incidents).
 */

import { appendFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LOG_PATH = process.env.EMPTY_REPLY_GUARD_LOG || "C:\\Users\\rog\\.agents\\logs\\empty-reply-guard.log";
const STATS_EVERY = 500;

/** Part types that never carry model-visible content. */
const INERT_TYPES = new Set(["step-start", "step-finish", "snapshot", "patch"]);

function pluginDir() {
  try {
    return dirname(fileURLToPath(import.meta.url));
  } catch {
    return undefined;
  }
}

function killSwitchPath() {
  const dir = pluginDir();
  return dir === undefined ? undefined : join(dir, "empty-reply-guard.off");
}

function field(value) {
  const text = String(value ?? "-").replace(/\s+/g, " ").trim();
  return text || "-";
}

function writeLog(level, sessionID, messageID, reason) {
  try {
    const line = `${new Date().toISOString()} ${level} session=${field(sessionID)} message=${field(messageID)} ${field(reason)}\n`;
    appendFileSync(LOG_PATH, line, "utf8");
  } catch {
    // Logging is best-effort and must never affect request processing.
  }
}

function partType(part) {
  return typeof part?.type === "string" ? part.type : "";
}

/**
 * Blank or not — contract A1 (v3) (exam/facility/spec.md, I.1). A string is blank when it is empty or when every one
 * of its code units is one of U+0009..U+000D, U+0020, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F,
 * U+205F, U+3000, U+FEFF (the list of B7) — the set `trim()` removes, so the answer is the one
 * `value.trim().length > 0` gave. It is computed without any method call: a code unit is read by index, which is a
 * property of the string itself and is not looked up on a prototype, so no module (C7) can make the test throw or
 * change its answer (R4-M-H.1).
 */
function nonEmpty(value) {
  if (typeof value !== "string") return false;
  for (let i = 0; i < value.length; i += 1) {
    const unit = value[i];
    const blank =
      (unit >= "\u0009" && unit <= "\u000D") ||
      unit === "\u0020" ||
      unit === "\u00A0" ||
      unit === "\u1680" ||
      (unit >= "\u2000" && unit <= "\u200A") ||
      unit === "\u2028" ||
      unit === "\u2029" ||
      unit === "\u202F" ||
      unit === "\u205F" ||
      unit === "\u3000" ||
      unit === "\uFEFF";
    if (!blank) return true;
  }
  return false;
}

function isToolType(type) {
  return (
    type === "tool" ||
    type.startsWith("tool-") ||
    type.startsWith("tool_") ||
    type.endsWith("-tool") ||
    type.endsWith("_tool")
  );
}

function isSigned(part) {
  const nested = part?.metadata?.anthropic?.signature;
  return nested != null || part?.signature != null;
}

/** True when this part is something a provider can see as assistant content. Unknown types count as content. */
function hasEffectiveContent(part) {
  if (!part || typeof part !== "object") return false;
  const type = partType(part);
  if (type === "text") return nonEmpty(part.text);
  if (type === "reasoning" || type === "step-reasoning" || type.startsWith("reasoning-") || type.startsWith("reasoning_")) {
    return nonEmpty(part.text) || isSigned(part);
  }
  if (isToolType(type) || type === "file") return true;
  if (INERT_TYPES.has(type)) return false;
  return true;                 // any other type is content — also the empty string, which is a string (contract A1)
}

/** Split assistant parts into steps at each step-start; parts before the first one form an implicit step. */
function splitSteps(parts) {
  const steps = [];
  let current = null;
  for (const part of parts) {
    if (partType(part) === "step-start") {
      current = { parts: [part], effective: false };
      steps.push(current);
      continue;
    }
    if (current === null) {
      current = { parts: [], effective: false };
      steps.push(current);
    }
    current.parts.push(part);
    if (hasEffectiveContent(part)) current.effective = true;
  }
  return steps.filter((step) => step.parts.length > 0);
}

function isProtected(info) {
  return info.summary === true || info.mode === "compaction";
}

/**
 * Decide what to do with one message. Mutates message.parts in place only when action === "trim".
 * Returns null (nothing to do), { action: "remove", ... } or { action: "trim", ... }.
 */
function sanitizeAssistantMessage(message) {
  const info = message?.info;
  if (!info || info.role !== "assistant") return null;
  if (isProtected(info)) return null;
  const parts = message.parts;
  if (!Array.isArray(parts)) return null;
  if (parts.length === 0) {
    return { action: "remove", reason: "empty_parts", removedSteps: 0, removedParts: 0 };
  }
  // A message with an element that is not an object with a string type cannot be classified: it is left as a whole.
  if (!parts.every((part) => part && typeof part === "object" && typeof part.type === "string")) return null;
  const steps = splitSteps(parts);
  const live = steps.filter((step) => step.effective);
  if (live.length === 0) {
    return { action: "remove", reason: "no_effective_content", removedSteps: steps.length, removedParts: parts.length };
  }
  if (live.length === steps.length) return null;
  const kept = [];
  for (const step of live) {
    for (const part of step.parts) kept.push(part);
  }
  const before = parts.length;
  // Keep the same array object (the caller may hold other references to it); no spread, safe for any size.
  for (let i = 0; i < kept.length; i++) parts[i] = kept[i];
  parts.length = kept.length;
  return { action: "trim", reason: "aborted_steps", removedSteps: steps.length - live.length, removedParts: before - kept.length };
}

/**
 * Sanitize a message array in place (the hook's contract). Returns a report:
 *   { scanned, removed: [{ index, id, sessionID, reason }], trimmed: [{ index, id, sessionID, removedSteps, removedParts }] }
 */
function sanitizeMessages(messages) {
  const report = { scanned: 0, removed: [], trimmed: [] };
  if (!Array.isArray(messages)) return report;
  const drop = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    report.scanned += 1;
    let result = null;
    try {
      result = sanitizeAssistantMessage(message);
    } catch {
      result = null; // a malformed message is left exactly as it is
    }
    if (result === null) continue;
    const id = message?.info?.id;
    const sessionID = message?.info?.sessionID;
    if (result.action === "trim") {
      report.trimmed.push({ index, id, sessionID, reason: result.reason, removedSteps: result.removedSteps, removedParts: result.removedParts });
      continue;
    }
    drop.push(index);
    report.removed.push({ index, id, sessionID, reason: result.reason });
  }
  for (let k = drop.length - 1; k >= 0; k--) messages.splice(drop[k], 1);
  return report;
}

/** Pure convenience wrapper for tests and tooling: returns a new sanitized array, never mutates the input. */
function filterEmptyAssistantMessages(messages) {
  if (!Array.isArray(messages)) return [];
  const copy = messages.map((message) =>
    message && typeof message === "object"
      ? { ...message, parts: Array.isArray(message.parts) ? [...message.parts] : message.parts }
      : message,
  );
  sanitizeMessages(copy);
  return copy;
}

export default async function EmptyReplyGuard() {
  let enabled = true;
  const killSwitch = killSwitchPath();
  if (killSwitch !== undefined) {
    try {
      enabled = !existsSync(killSwitch);
    } catch {
      enabled = true;
    }
  }
  writeLog("LOADED", "-", "empty-reply-guard", enabled ? "enabled v2 opencode-hook=experimental.chat.messages.transform" : "disabled_by_kill_switch");
  if (!enabled) return {};

  const stats = { calls: 0, removed: 0, trimmed: 0, first: true };

  return {
    "experimental.chat.messages.transform": (input, output) => {
      try {
        if (!output || !Array.isArray(output.messages)) return output;
        const report = sanitizeMessages(output.messages);
        stats.calls += 1;
        stats.removed += report.removed.length;
        stats.trimmed += report.trimmed.length;
        for (const item of report.removed) {
          writeLog("REMOVE", item.sessionID, item.id, item.reason);
        }
        for (const item of report.trimmed) {
          writeLog("TRIM", item.sessionID, item.id, `${item.reason} steps=${item.removedSteps} parts=${item.removedParts}`);
        }
        if (stats.first) {
          stats.first = false;
          writeLog("CALL", "-", "-", `first_transform messages=${report.scanned}`);
        } else if (stats.calls % STATS_EVERY === 0) {
          writeLog("STATS", "-", "-", `calls=${stats.calls} removed=${stats.removed} trimmed=${stats.trimmed}`);
        }
        return output;
      } catch (error) {
        writeLog("ERROR", "-", "-", String((error && error.message) || error));
        return output; // fail open
      }
    },
  };
}

// Test/tooling surface: properties of the factory, NOT module exports (see "Export contract" above).
EmptyReplyGuard.__test = Object.freeze({
  hasEffectiveContent,
  splitSteps,
  sanitizeAssistantMessage,
  sanitizeMessages,
  filterEmptyAssistantMessages,
  version: "2.0.0",
});
