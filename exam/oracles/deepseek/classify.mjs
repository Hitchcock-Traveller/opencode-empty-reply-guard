const classifyBlank = (s) => {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\u0009' && c !== '\u000A' && c !== '\u000B' && c !== '\u000C' && c !== '\u000D' && c !== '\u0020' && c !== '\u00A0' && c !== '\u1680' && c !== '\u2000' && c !== '\u2001' && c !== '\u2002' && c !== '\u2003' && c !== '\u2004' && c !== '\u2005' && c !== '\u2006' && c !== '\u2007' && c !== '\u2008' && c !== '\u2009' && c !== '\u200A' && c !== '\u2028' && c !== '\u2029' && c !== '\u202F' && c !== '\u205F' && c !== '\u3000' && c !== '\uFEFF') return false;
  }
  return true;
};
const classifyHasSignature = (p) => {
  const s = p.signature; if (s !== null && s !== undefined) return true;
  const m = p.metadata; const a = m.anthropic; const s2 = a.signature; return s2 !== null && s2 !== undefined;
};
const classifyPartContent = (p, type) => {
  if (type === 'step-start' || type === 'step-finish' || type === 'snapshot' || type === 'patch') return false;
  if (type === 'text') return typeof p.text === 'string' && !classifyBlank(p.text);
  if (type === 'tool' || type === 'file') return true;
  if (type === 'reasoning' || type === 'step-reasoning') { if (typeof p.text === 'string' && !classifyBlank(p.text)) return true; return classifyHasSignature(p); }
  return true;
};
export const classifyMessage = (message) => {
  try {
    if (typeof message !== 'object' || message === null) return null;
    const info = message.info;
    if (info.role !== 'assistant' || info.summary === true || info.mode === 'compaction') return null;
    const parts = message.parts;
    if (!Array.isArray(parts)) return null;
    const steps = [], originalParts = [], n = parts.length; let current = null;
    for (let i = 0; i < n; i++) {
      const p = parts[i]; if (typeof p !== 'object' || p === null) return null;
      const type = p.type; if (typeof type !== 'string') return null; originalParts.push(p);
      if (type === 'step-start') { current = { parts: [p], hasContent: false }; steps.push(current); }
      else { if (current === null) { current = { parts: [], hasContent: false }; steps.push(current); } current.parts.push(p); if (classifyPartContent(p, type)) current.hasContent = true; }
    }
    if (steps.length === 0) return { action: 'remove' };
    const nonEmpty = steps.filter((step) => step.hasContent);
    if (nonEmpty.length === 0) return { action: 'remove' };
    if (nonEmpty.length === steps.length) return { action: 'keep' };
    const retainedParts = [];
    for (const step of steps) if (step.hasContent) for (const part of step.parts) retainedParts.push(part);
    return { action: 'trim', parts, originalParts, retainedParts };
  } catch { return null; }
};
