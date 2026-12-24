const classifyIsArray = Array.isArray;

function classifyBlank(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!((c >= "\u0009" && c <= "\u000d") || (c >= "\u2000" && c <= "\u200a") ||
      c === "\u0020" || c === "\u00a0" || c === "\u1680" || c === "\u2028" ||
      c === "\u2029" || c === "\u202f" || c === "\u205f" || c === "\u3000" || c === "\ufeff")) return false;
  }
  return true;
}

export function classifyMessage(message) {
  try {
    if (message === null || typeof message !== "object") return null;
    const info = message.info;
    if (info === null || info === undefined) return null;
    if (info.role !== "assistant" || info.summary === true || info.mode === "compaction") return null;
    const parts = message.parts;
    if (!classifyIsArray(parts)) return null;
    const n = parts.length;
    if (n === 0) return { action: "remove" };
    const originalParts = [], types = [], content = [];
    for (let i = 0; i < n; i++) {
      const p = parts[i];
      if (p === null || typeof p !== "object") return null;
      const type = p.type;
      if (typeof type !== "string") return null;
      let has = false;
      if (type === "text") {
        const text = p.text;
        has = typeof text === "string" && !classifyBlank(text);
      } else if (type === "reasoning" || type === "step-reasoning") {
        const text = p.text, metadata = p.metadata;
        has = typeof text === "string" && !classifyBlank(text);
        const anthropic = metadata === null || metadata === undefined ? undefined : metadata.anthropic;
        const nested = anthropic === null || anthropic === undefined ? undefined : anthropic.signature;
        const signature = p.signature;
        has = has || (nested !== null && nested !== undefined) || (signature !== null && signature !== undefined);
      } else if (type === "tool" || type === "file") has = true;
      else if (type !== "step-start" && type !== "step-finish" && type !== "snapshot" && type !== "patch") has = true;
      originalParts[i] = p; types[i] = type; content[i] = has;
    }
    const starts = [], nonEmpty = [];
    let active = false, start = 0, hasContent = false;
    for (let i = 0; i < n; i++) {
      if (types[i] === "step-start") {
        if (active) { starts[starts.length] = start; nonEmpty[nonEmpty.length] = hasContent; }
        active = true; start = i; hasContent = false;
      } else {
        if (!active) { active = true; start = 0; }
        if (content[i]) hasContent = true;
      }
    }
    starts[starts.length] = start; nonEmpty[nonEmpty.length] = hasContent;
    let empty = 0, filled = 0;
    for (let s = 0; s < starts.length; s++) nonEmpty[s] ? filled++ : empty++;
    if (filled === 0) return { action: "remove" };
    if (empty === 0) return { action: "keep" };
    const retainedParts = [];
    for (let s = 0; s < starts.length; s++) {
      if (!nonEmpty[s]) continue;
      const end = s + 1 < starts.length ? starts[s + 1] : n;
      for (let j = starts[s]; j < end; j++) retainedParts[retainedParts.length] = originalParts[j];
    }
    return { action: "trim", parts, originalParts, retainedParts };
  } catch {
    return null;
  }
}
