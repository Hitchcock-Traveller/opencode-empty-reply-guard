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
