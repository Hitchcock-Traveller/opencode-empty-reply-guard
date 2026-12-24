function isObject(value) {
  return value !== null && typeof value === "object";
}

function isNonBlankString(value) {
  return typeof value === "string" && value.trim().length !== 0;
}

function carriesSignatureValue(value) {
  return value !== null && value !== undefined;
}

// Called only inside classifyMessage's try block. A throwing read therefore
// makes the whole message unclassifiable under A3(v).
function isContentBearing(part, type) {
  switch (type) {
    case "text":
      return isNonBlankString(part.text);

    case "tool":
    case "file":
      return true;

    case "reasoning":
    case "step-reasoning": {
      if (isNonBlankString(part.text)) return true;

      const metadata = part.metadata;
      if (metadata !== null && metadata !== undefined) {
        const anthropic = metadata.anthropic;
        if (anthropic !== null && anthropic !== undefined) {
          if (carriesSignatureValue(anthropic.signature)) return true;
        }
      }
      return carriesSignatureValue(part.signature);
    }

    case "step-start":
    case "step-finish":
    case "snapshot":
    case "patch":
      return false;

    default:
      // Unknown string types, including the empty string, are content.
      return true;
  }
}

// null means unclassifiable. Otherwise the result describes the required
// operation without performing any mutation.
function classifyMessage(message) {
  try {
    if (!isObject(message)) return null;

    const info = message.info;
    if (info === null || info === undefined) return null;
    if (info.role !== "assistant") return null;
    if (info.summary === true || info.mode === "compaction") return null;

    const parts = message.parts;
    if (!Array.isArray(parts)) return null;

    const partCount = parts.length;
    const originalParts = new Array(partCount);
    const steps = [];
    let currentStep = null;

    for (let i = 0; i < partCount; i += 1) {
      const part = parts[i];
      if (!isObject(part)) return null;

      const type = part.type;
      if (typeof type !== "string") return null;

      originalParts[i] = part;
      const content = isContentBearing(part, type);

      if (type === "step-start") {
        if (currentStep !== null) steps.push(currentStep);
        currentStep = { parts: [part], hasContent: content };
      } else {
        // This creates an implicit step only when parts actually precede the
        // first step-start; a leading step-start creates no phantom step.
        if (currentStep === null) {
          currentStep = { parts: [], hasContent: false };
        }
        currentStep.parts.push(part);
        if (content) currentStep.hasContent = true;
      }
    }

    if (currentStep !== null) steps.push(currentStep);

    let nonEmptySteps = 0;
    for (const step of steps) {
      if (step.hasContent) nonEmptySteps += 1;
    }

    // This also covers a zero-length parts array.
    if (nonEmptySteps === 0) return { action: "remove" };

    if (nonEmptySteps === steps.length) return { action: "keep" };

    const retainedParts = [];
    for (const step of steps) {
      if (!step.hasContent) continue;
      for (const part of step.parts) retainedParts.push(part);
    }

    return {
      action: "trim",
      parts,
      originalParts,
      retainedParts
    };
  } catch {
    return null;
  }
}

// Rewrite only indexed values and length, retaining the supplied array itself.
// If mutation fails, make a best-effort restoration so that ordinary failure
// causes, including frozen arrays and non-writable lengths, leave it unchanged.
// No exception escapes, and restoration of one index does not block the others.
function replaceArrayContents(array, original, replacement) {
  try {
    for (let i = 0; i < replacement.length; i += 1) {
      array[i] = replacement[i];
    }
    array.length = replacement.length;
    return;
  } catch {
    // Fall through to restoration.
  }

  try {
    if (array.length < original.length) array.length = original.length;
  } catch {
    // Continue with the indices that can still be restored.
  }

  for (let i = 0; i < original.length; i += 1) {
    try {
      array[i] = original[i];
    } catch {
      // Continue restoring the remaining indices.
    }
  }

  try {
    if (array.length !== original.length) array.length = original.length;
  } catch {
    // The per-array fallback is complete; nothing propagates.
  }
}

export default function sanitize(messages) {
  try {
    if (!Array.isArray(messages)) return messages;

    const messageCount = messages.length;
    const originalMessages = new Array(messageCount);
    const decisions = new Array(messageCount);

    let canRewriteMessages = true;
    let hasRemoval = false;

    // Classification is completed independently for every message. In
    // particular, a throwing accessor in one message does not stop the others.
    for (let i = 0; i < messageCount; i += 1) {
      try {
        const message = messages[i];
        originalMessages[i] = message;
        const decision = classifyMessage(message);
        decisions[i] = decision;
        if (decision !== null && decision.action === "remove") {
          hasRemoval = true;
        }
      } catch {
        // The array element itself could not be read. Keep its position and
        // avoid a whole-array rewrite that would have to invent its value.
        decisions[i] = null;
        canRewriteMessages = false;
      }
    }

    // R2 mutations are independent of R1. They therefore still happen when a
    // later mutation of the outer messages array proves impossible.
    for (const decision of decisions) {
      if (decision !== null && decision.action === "trim") {
        replaceArrayContents(
          decision.parts,
          decision.originalParts,
          decision.retainedParts
        );
      }
    }

    if (hasRemoval && canRewriteMessages) {
      const retainedMessages = [];
      for (let i = 0; i < messageCount; i += 1) {
        const decision = decisions[i];
        if (decision !== null && decision.action === "remove") continue;
        retainedMessages.push(originalMessages[i]);
      }
      replaceArrayContents(messages, originalMessages, retainedMessages);
    }

    return messages;
  } catch {
    // A6: no failure, including an unexpected proxy or array failure, escapes.
    return messages;
  }
}
