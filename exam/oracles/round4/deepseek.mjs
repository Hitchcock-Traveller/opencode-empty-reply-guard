export default function sanitize(messages) {
  try {
    if (!Array.isArray(messages)) {
      return messages;
    }

    const removeIndices = [];
    const trimActions = [];

    for (let i = 0; i < messages.length; i += 1) {
      let message;
      try {
        message = messages[i];
      } catch (err) {
        continue;
      }

      const action = computeAction(message);

      if (action.action === "remove") {
        removeIndices.push(i);
      } else if (action.action === "trim") {
        trimActions.push({
          parts: action.parts,
          keepIndices: action.keepIndices,
        });
      }
    }

    if (removeIndices.length > 0) {
      try {
        for (let i = removeIndices.length - 1; i >= 0; i -= 1) {
          messages.splice(removeIndices[i], 1);
        }
      } catch (err) {
        // Leave the messages array unchanged when mutation fails.
      }
    }

    for (const trimAction of trimActions) {
      const parts = trimAction.parts;
      const keepSet = new Set(trimAction.keepIndices);
      const removePartIndices = [];

      for (let i = 0; i < parts.length; i += 1) {
        if (!keepSet.has(i)) {
          removePartIndices.push(i);
        }
      }

      if (removePartIndices.length > 0) {
        try {
          for (let i = removePartIndices.length - 1; i >= 0; i -= 1) {
            parts.splice(removePartIndices[i], 1);
          }
        } catch (err) {
          // Leave this parts array unchanged when mutation fails.
        }
      }
    }

    return messages;
  } catch (err) {
    return messages;
  }
}

function computeAction(message) {
  try {
    if (message === null || typeof message !== "object") {
      return { action: "keep" };
    }

    const info = message.info;
    if (info === null || typeof info !== "object") {
      return { action: "keep" };
    }

    if (info.role !== "assistant") {
      return { action: "keep" };
    }
    if (info.summary === true) {
      return { action: "keep" };
    }
    if (info.mode === "compaction") {
      return { action: "keep" };
    }

    const parts = message.parts;
    if (!Array.isArray(parts)) {
      return { action: "keep" };
    }

    const partObjects = [];
    const partTypes = [];

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part === null || typeof part !== "object") {
        return { action: "keep" };
      }
      const type = part.type;
      if (typeof type !== "string") {
        return { action: "keep" };
      }
      partObjects.push(part);
      partTypes.push(type);
    }

    const steps = splitSteps(partTypes);
    const content = partObjects.map((part, index) =>
      isContentPart(part, partTypes[index])
    );
    const nonEmptySteps = steps.filter((step) =>
      step.some((index) => content[index])
    );

    if (steps.length === 0 || nonEmptySteps.length === 0) {
      return { action: "remove" };
    }

    if (nonEmptySteps.length < steps.length) {
      const keepIndices = [];
      for (const step of nonEmptySteps) {
        for (const index of step) {
          keepIndices.push(index);
        }
      }
      return { action: "trim", parts, keepIndices };
    }

    return { action: "keep" };
  } catch (err) {
    return { action: "keep" };
  }
}

function splitSteps(types) {
  const steps = [];
  let current = null;

  for (let i = 0; i < types.length; i += 1) {
    const type = types[i];
    if (type === "step-start") {
      if (current !== null) {
        steps.push(current);
        current = null;
      }
      current = [i];
    } else {
      if (current === null) {
        current = [];
      }
      current.push(i);
    }
  }

  if (current !== null) {
    steps.push(current);
  }

  return steps;
}

function isContentPart(part, type) {
  switch (type) {
    case "step-start":
    case "step-finish":
    case "snapshot":
    case "patch":
      return false;
    case "text":
      return isNonBlankString(part.text);
    case "tool":
    case "file":
      return true;
    case "reasoning":
    case "step-reasoning":
      return isNonBlankString(part.text) || hasSignature(part);
    default:
      return true;
  }
}

function isNonBlankString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function hasSignature(part) {
  const signature = part.signature;
  if (signature !== null && signature !== undefined) {
    return true;
  }

  const metadata = part.metadata;
  if (metadata !== null && metadata !== undefined) {
    const anthropic = metadata.anthropic;
    if (anthropic !== null && anthropic !== undefined) {
      const anthropicSignature = anthropic.signature;
      if (anthropicSignature !== null && anthropicSignature !== undefined) {
        return true;
      }
    }
  }

  return false;
}
