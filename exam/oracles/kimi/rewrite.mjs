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
