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
