export function classifyIsBlank(s) {
  if (typeof s !== 'string') return false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!((c >= '\u0009' && c <= '\u000d') || c === '\u0020' ||
      c === '\u00a0' || c === '\u1680' || (c >= '\u2000' && c <= '\u200a') ||
      c === '\u2028' || c === '\u2029' || c === '\u202f' || c === '\u205f' ||
      c === '\u3000' || c === '\ufeff')) return false;
  }
  return true;
}
function classifyHasContent(part, type) {
  if (type === 'tool' || type === 'file') return true;
  if (type === 'text') {
    const text = part.text;
    return typeof text === 'string' && !classifyIsBlank(text);
  }
  if (type === 'reasoning' || type === 'step-reasoning') {
    const text = part.text;
    if (typeof text === 'string' && !classifyIsBlank(text)) return true;
    const nested = part.metadata?.anthropic?.signature;
    if (nested !== null && nested !== undefined) return true;
    const signature = part.signature;
    return signature !== null && signature !== undefined;
  }
  return type !== 'step-start' && type !== 'step-finish' &&
    type !== 'snapshot' && type !== 'patch';
}
export function classifyMessage(message) {
  try {
    if (message === null || typeof message !== 'object') return null;
    const info = message.info;
    if (info?.role !== 'assistant' || info.summary === true || info.mode === 'compaction') return null;
    const parts = message.parts;
    if (!Array.isArray(parts)) return null;
    const originalParts = [], steps = [];
    let step = null;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part === null || typeof part !== 'object') return null;
      const type = part.type;
      if (typeof type !== 'string') return null;
      originalParts.push(part);
      if (step === null || type === 'step-start') {
        step = { parts: [], content: false }; steps.push(step);
      }
      step.parts.push(part);
      if (classifyHasContent(part, type)) step.content = true;
    }
    let nonEmpty = 0; const retainedParts = [];
    for (const s of steps) if (s.content) {
      nonEmpty++;
      for (const p of s.parts) retainedParts.push(p);
    }
    if (nonEmpty === 0) return { action: 'remove' };
    if (nonEmpty === steps.length) return { action: 'keep' };
    return { action: 'trim', parts, originalParts, retainedParts };
  } catch { return null; }
}
export const nonAtomicFailures = [];
function sanitizeThrown(error) {
  try {
    return [error != null && typeof error.name === 'string' ? error.name : typeof error,
      error != null && typeof error.message === 'string' ? error.message : ''];
  } catch { return [typeof error, '']; }
}
function sanitizeKey(key) { return `${typeof key === 'symbol' ? 's' : 'k'}:${String(key)}`; }
function sanitizeSignature(value, path = []) {
  try {
    if (value === null) return '["null"]';
    const type = typeof value;
    if (type === 'string' || type === 'boolean') return JSON.stringify([type, value]);
    if (type === 'undefined' || type === 'function' || type === 'symbol') return JSON.stringify([type]);
    if (type === 'number') return JSON.stringify(['number', Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : String(value)]);
    if (type === 'bigint') return JSON.stringify(['bigint', String(value)]);
    const cycle = path.indexOf(value);
    if (cycle >= 0) return JSON.stringify(['cycle', cycle]);
    const next = path.concat([value]);
    const keys = Reflect.ownKeys(value).sort((a, b) => {
      const x = sanitizeKey(a), y = sanitizeKey(b);
      return x < y ? -1 : x > y ? 1 : 0;
    });
    const entries = keys.map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      let read;
      try { read = sanitizeSignature(value[key], next); }
      catch (error) { read = JSON.stringify(['throws', ...sanitizeThrown(error)]); }
      return [String(key), descriptor.enumerable, 'value' in descriptor ? 'data' : 'accessor', read];
    });
    return JSON.stringify([Array.isArray(value) ? 'array' : 'object', entries]);
  } catch (error) { return JSON.stringify(['throws', ...sanitizeThrown(error)]); }
}
function sanitizeMutation(array, index, label, write) {
  const before = sanitizeSignature(array);
  try { write(); return true; }
  catch (error) {
    if (before !== sanitizeSignature(array)) {
      try { nonAtomicFailures.push({ array: label, index, name: sanitizeThrown(error)[0] }); } catch {}
    }
    return false;
  }
}
export function sanitizeApplyDecision(messages, index, decision) {
  try {
    if (decision?.action === 'remove' && index >= 0 && index < messages.length) {
      return sanitizeMutation(messages, index, 'messages', () => {
        Array.prototype.splice.call(messages, index, 1);
      });
    }
    if (decision?.action === 'trim') {
      const parts = decision.parts, kept = decision.retainedParts;
      sanitizeMutation(parts, index, 'parts', () => {
        for (let i = 0; i < kept.length; i++) parts[i] = kept[i];
        parts.length = kept.length;
      });
    }
  } catch {}
  return false;
}
import { classifyMessage } from './classify.mjs';
import { nonAtomicFailures, sanitizeApplyDecision } from './rewrite.mjs';

export default function sanitize(messages) {
  try { nonAtomicFailures.length = 0; } catch {}
  let index = 0;
  try {
    while (index < messages.length) {
      const decision = classifyMessage(messages[index]);
      if (decision?.action === 'remove') {
        if (sanitizeApplyDecision(messages, index, decision)) continue;
      } else if (decision?.action === 'trim') {
        sanitizeApplyDecision(messages, index, decision);
      }
      index += 1;
    }
  } catch {}
  return messages;
}
