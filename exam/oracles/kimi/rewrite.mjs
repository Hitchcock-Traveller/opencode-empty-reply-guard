export const nonAtomicFailures = [];
const sanitizeSplice = Array.prototype.splice, sanitizeKeys = Reflect.ownKeys,
  sanitizeDescriptor = Object.getOwnPropertyDescriptor, sanitizeIsArray = Array.isArray;
function sanitizeName(error) {
  try { if (error != null && typeof error.name === "string") return error.name; } catch {}
  return typeof error;
}
function sanitizeThrow(error) {
  try { return ["throws", sanitizeName(error), typeof error?.message === "string" ? error.message : ""]; }
  catch { return ["throws", typeof error, ""]; }
}
function sanitizeSignature(value, seen = []) {
  try {
    if (value === null) return ["null"];
    const type = typeof value;
    if (type === "string" || type === "boolean") return [type, value];
    if (type === "number") return ["number", value !== value ? "NaN" : value === 0 && 1 / value < 0 ? "-0" : String(value)];
    if (type === "bigint") return ["bigint", String(value)];
    if (type !== "object") return [type];
    const cycle = seen.indexOf(value); if (cycle !== -1) return ["cycle", cycle];
    const path = seen.concat(value), entries = [];
    for (const key of sanitizeKeys(value).map(String).sort()) {
      let read; try { read = sanitizeSignature(value[key], path); } catch (error) { read = sanitizeThrow(error); }
      let d, enumerable, kind = "unknown"; try { d = sanitizeDescriptor(value, key); } catch {}
      if (d) { enumerable = d.enumerable; kind = "value" in d ? "data" : typeof d.get === "function" ? (typeof d.set === "function" ? "accessor:get,set" : "accessor:get") : "accessor:set"; }
      entries.push([key, enumerable, kind, read]);
    }
    return [sanitizeIsArray(value) ? "array" : "object", entries];
  } catch (error) { return sanitizeThrow(error); }
}
function sanitizeEqual(a, b) {
  if (a === b) return true;
  if (!sanitizeIsArray(a) || !sanitizeIsArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!sanitizeEqual(a[i], b[i])) return false;
  return true;
}
export function sanitizeApplyDecision(messages, index, decision) {
  try {
    if (!decision) return false;
    const remove = decision.action === "remove";
    if (!remove && decision.action !== "trim") return false;
    const array = remove ? messages : decision.parts, before = sanitizeSignature(array);
    try {
      if (remove) sanitizeSplice.call(array, index, 1);
      else {
        const retained = decision.retainedParts;
        for (let i = 0; i < retained.length; i++) array[i] = retained[i];
        array.length = retained.length;
      }
    } catch (error) {
      let atomic = false; try { atomic = sanitizeEqual(before, sanitizeSignature(array)); } catch {}
      if (!atomic) nonAtomicFailures.push({ array: remove ? "messages" : "parts", index, name: sanitizeName(error) });
      return false;
    }
    return remove;
  } catch { return false; }
}
