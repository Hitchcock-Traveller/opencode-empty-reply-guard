import { classifyMessage } from './classify.mjs';
import { nonAtomicFailures, sanitizeApplyDecision } from './rewrite.mjs';

export default function sanitize(messages) {
  try { nonAtomicFailures.length = 0; } catch {}
  let index = 0;
  try {
    while (index < messages.length) {
      let decision = null;
      try { decision = classifyMessage(messages[index]); } catch {}
      try {
        if (decision && decision.action === "remove") {
          if (sanitizeApplyDecision(messages, index, decision)) continue;
        } else if (decision && decision.action === "trim") {
          sanitizeApplyDecision(messages, index, decision);
        }
      } catch {}
      index++;
    }
  } catch {}
  return messages;
}
