import { classifyMessage } from './classify.mjs';
import { nonAtomicFailures, sanitizeApplyDecision } from './rewrite.mjs';

export default function sanitize(messages) {
  try {
    nonAtomicFailures.length = 0;
    if (!Array.isArray(messages)) return messages;

    let i = 0;
    while (i < messages.length) {
      const decision = classifyMessage(messages[i]);

      if (decision && decision.action === 'remove') {
        const removed = sanitizeApplyDecision(messages, i, decision);
        if (removed) continue;
      } else if (decision && decision.action === 'trim') {
        sanitizeApplyDecision(messages, i, decision);
      }

      i += 1;
    }

    return messages;
  } catch {
    return messages;
  }
}
