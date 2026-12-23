import { classifyMessage } from './classify.mjs';
import { sanitizeApplyDecision, nonAtomicFailures } from './rewrite.mjs';

export default function sanitize(messages) {
  nonAtomicFailures.length = 0;
  try {
    if (!Array.isArray(messages)) return messages;
    let i = 0;
    while (i < messages.length) {
      const message = messages[i];
      const decision = classifyMessage(message);
      if (!decision || decision.action === 'keep') {
        i++;
        continue;
      }
      if (decision.action === 'remove') {
        if (sanitizeApplyDecision(messages, i, decision)) continue;
        i++;
        continue;
      }
      if (decision.action === 'trim') {
        sanitizeApplyDecision(messages, i, decision);
        i++;
        continue;
      }
      i++;
    }
  } catch {
    // never throw
  }
  return messages;
}
