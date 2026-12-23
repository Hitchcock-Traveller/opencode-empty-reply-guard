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
