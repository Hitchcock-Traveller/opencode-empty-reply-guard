function classifyIsBlankUnit(c) {
  return c === '\u0009' || c === '\u000A' || c === '\u000B' || c === '\u000C' || c === '\u000D' || c === '\u0020' || c === '\u00A0' || c === '\u1680' || c === '\u2000' || c === '\u2001' || c === '\u2002' || c === '\u2003' || c === '\u2004' || c === '\u2005' || c === '\u2006' ||
    c === '\u2007' || c === '\u2008' || c === '\u2009' || c === '\u200A' || c === '\u2028' || c === '\u2029' || c === '\u202F' || c === '\u205F' || c === '\u3000' || c === '\uFEFF';
}
export function classifyBlankString(value) {
  if (typeof value !== 'string') return false;
  for (let i = 0; i < value.length; i++) if (!classifyIsBlankUnit(value[i])) return false;
  return true;
}
function classifyHasSignature(part) {
  const nested = part.metadata?.anthropic?.signature;
  return (nested !== null && nested !== undefined) || (part.signature !== null && part.signature !== undefined);
}
function classifyPartHasContent(part) {
  const t = part.type;
  if (t === 'step-start' || t === 'step-finish' || t === 'snapshot' || t === 'patch') return false;
  if (t === 'text') return typeof part.text === 'string' && !classifyBlankString(part.text);
  if (t === 'reasoning' || t === 'step-reasoning') return (typeof part.text === 'string' && !classifyBlankString(part.text)) || classifyHasSignature(part);
  return true;
}
function classifyBuildSteps(parts) {
  const steps = [];
  let cur = null;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.type === 'step-start') {
      if (cur) steps.push(cur);
      cur = { hasContent: false, parts: [part] };
    } else {
      if (!cur) cur = { hasContent: false, parts: [] };
      cur.parts.push(part);
      if (!cur.hasContent && classifyPartHasContent(part)) cur.hasContent = true;
    }
  }
  if (cur) steps.push(cur);
  return steps;
}
export function classifyMessage(message) {
  try {
    if (typeof message !== 'object' || message === null) return null;
    const info = message.info;
    if (typeof info !== 'object' || info === null || info.role !== 'assistant' || info.summary === true || info.mode === 'compaction') return null;
    const parts = message.parts;
    if (parts === undefined || !Array.isArray(parts)) return null;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (typeof p !== 'object' || p === null || typeof p.type !== 'string') return null;
    }
    const steps = classifyBuildSteps(parts);
    let nonEmpty = 0;
    const retainedParts = [];
    for (let i = 0; i < steps.length; i++) if (steps[i].hasContent) { nonEmpty++; for (let j = 0; j < steps[i].parts.length; j++) retainedParts.push(steps[i].parts[j]); }
    if (nonEmpty === 0) return { action: 'remove' };
    if (nonEmpty === steps.length) return { action: 'keep' };
    const originalParts = []; for (let i = 0; i < parts.length; i++) originalParts.push(parts[i]);
    return { action: 'trim', parts, originalParts, retainedParts };
  } catch {
    return null;
  }
}
export const nonAtomicFailures = [];

function sanitizeKey(k) { return typeof k === 'symbol' ? 'S:' + String(k) : k; }
function sanitizeKeys(o) { return Reflect.ownKeys(o).sort((a, b) => { const as = sanitizeKey(a), bs = sanitizeKey(b), at = typeof a, bt = typeof b; return at === bt ? (as < bs ? -1 : as > bs ? 1 : 0) : at === 'string' ? -1 : 1; }); }
function sanitizeRead(o, k, d, seen) { return d && Object.prototype.hasOwnProperty.call(d, 'value') ? sanitizeSig(d.value, seen) : (() => { try { return sanitizeSig(o[k], seen); } catch (e) { return ['throws', sanitizeName(e), typeof e?.message === 'string' ? e.message : '']; } })(); }
function sanitizeEntry(o, k, seen) { let d; try { d = Object.getOwnPropertyDescriptor(o, k); } catch (e) { return [sanitizeKey(k), false, 'unknown', ['throws', sanitizeName(e), typeof e?.message === 'string' ? e.message : '']]; } if (!d) return [sanitizeKey(k), false, 'missing', ['missing']]; const kind = Object.prototype.hasOwnProperty.call(d, 'value') ? 'data' : (Object.prototype.hasOwnProperty.call(d, 'get') || Object.prototype.hasOwnProperty.call(d, 'set') ? 'accessor' : 'unknown'); return [sanitizeKey(k), !!d.enumerable, kind, sanitizeRead(o, k, d, seen)]; }
function sanitizeRest(o, seen) { return sanitizeKeys(o).filter(k => { if (typeof k !== 'string') return true; if (k === 'length') return false; const n = Number(k); return !(String(n) === k && n >= 0 && n < o.length); }).map(k => sanitizeEntry(o, k, seen)); }
function sanitizeSig(v, seen = []) {
  if (v === null) return ['null'];
  const t = typeof v;
  if (t === 'string') return ['string', v];
  if (t === 'number') return ['number', Number.isNaN(v) ? 'NaN' : Object.is(v, -0) ? '-0' : String(v)];
  if (t === 'bigint') return ['bigint', String(v)];
  if (t === 'boolean') return ['boolean', v];
  if (t === 'undefined') return ['undefined'];
  if (t === 'function') return ['function'];
  if (t === 'symbol') return ['symbol'];
  if (seen.includes(v)) return ['cycle', seen.indexOf(v)];
  const next = seen.concat(v);
  return Array.isArray(v) ? ['array', v.length, Array.from({ length: v.length }, (_, i) => Object.prototype.hasOwnProperty.call(v, i) ? sanitizeSig(v[i], next) : ['hole']), sanitizeRest(v, next)] : ['object', sanitizeRest(v, next)];
}
function sanitizeTrySig(v) { try { return JSON.stringify(sanitizeSig(v)); } catch (e) { return 'throw:' + sanitizeName(e); } }
function sanitizeName(e) { return typeof e?.name === 'string' ? e.name : typeof e; }
function sanitizeMutation(mutate, arr, arrayName, index) { const before = sanitizeTrySig(arr); let err; try { mutate(); } catch (e) { err = e; } if (err) { const atomic = sanitizeTrySig(arr) === before; if (!atomic) nonAtomicFailures.push({ array: arrayName, index, name: sanitizeName(err) }); } return !err; }
export function sanitizeApplyDecision(messages, index, decision) {
  try {
    if (!decision || typeof decision !== 'object') return false;
    if (decision.action === 'remove') { let removed = false; const ok = sanitizeMutation(() => { removed = messages.splice(index, 1).length === 1; }, messages, 'messages', index); return ok && removed; }
    if (decision.action === 'trim') { const parts = decision.parts; if (!Array.isArray(parts)) return false; const kept = new Set(decision.retainedParts); sanitizeMutation(() => { for (let i = parts.length - 1; i >= 0; i--) if (!kept.has(parts[i])) parts.splice(i, 1); }, parts, 'parts', index); return false; }
    return false;
  } catch { return false; }
}
import { classifyMessage } from './classify.mjs';
import { sanitizeApplyDecision, nonAtomicFailures } from './rewrite.mjs';

export default function sanitize(messages) {
  nonAtomicFailures.length = 0;
  try {
    if (!Array.isArray(messages)) return messages;
    let i = 0;
    while (i < messages.length) {
      const message = messages[i];
      const decision = classifyMessage(message);
      if (!decision || decision.action === 'keep') {
        i++;
        continue;
      }
      if (decision.action === 'remove') {
        if (sanitizeApplyDecision(messages, i, decision)) continue;
        i++;
        continue;
      }
      if (decision.action === 'trim') {
        sanitizeApplyDecision(messages, i, decision);
        i++;
        continue;
      }
      i++;
    }
  } catch {
    // never throw
  }
  return messages;
}
