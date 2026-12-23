import { classifyMessage } from './classify.mjs';
import { nonAtomicFailures, sanitizeApplyDecision } from './rewrite.mjs';

export default function sanitize(messages) {
  try { nonAtomicFailures.length = 0; } catch {}
  let index = 0;
  try {
    while (index < messages.length) {
      const decision = classifyMessage(messages[index]);
      if (decision?.action === 'remove') {
        if (sanitizeApplyDecision(messages, index, decision)) continue;
      } else if (decision?.action === 'trim') {
        sanitizeApplyDecision(messages, index, decision);
      }
      index += 1;
    }
  } catch {}
  return messages;
}
