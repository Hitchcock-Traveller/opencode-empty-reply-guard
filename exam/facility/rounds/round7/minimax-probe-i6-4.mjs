// One-off probe for round 7, minimax's vote `object` on I.6 item 4 (the standard prototypes remain mutable).
// Filed reason (verbatim, `rounds/round7/minimax.ballot-I6-chunk1.txt`):
//   "Checking prototype identity does not make inherited state decidable because Object.prototype and
//    Array.prototype remain mutable. A module can set Object.prototype.x to 1 and a plugin can change it to 2;
//    every retained value still has an approved prototype and unchanged own-key signature, so both the
//    supported-value check and S comparison pass despite changed inherited state. The proposed solution
//    therefore does not close C4's inherited-state case."
// Implemented per the text of sections A to K (later sections winning): C7 (v3) (the three standard
// prototypes), C7 (v5) / J.5 / K.1 (the supported-value check), J.4 (the signature: own keys only), the
// comparison of a `keep` entry. The module paper's evaluation is represented by the assignments the
// objection names; they are undone at the end.
// Prints one JSON document per line. Nothing here is part of the facility.

import { validatePaper, signMessage, checkSupported } from './r7-rules.mjs';

function run(label, pollutePaper, pollutePlugin, probe, undo) {
  const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'text', text: 'hi' }] }];
  // the module paper, while it is evaluated, does what the objection names
  pollutePaper(messages);
  try {
    const validation = validatePaper(messages);
  const inheritedBefore = probe(messages);
  const before = messages.map(signMessage); // the signature recorded before the run
  // the plugin changes the inherited state and nothing else
  pollutePlugin(messages);
  const inheritedAfter = probe(messages);
  const after = messages.map(signMessage);
  const invalidResult = [];
  checkSupported(messages, 'messages', invalidResult);
  const same = JSON.stringify(before) === JSON.stringify(after);
  const paperValid = validation.verdict === 'valid';
  const caseVerdict = paperValid && same && invalidResult.length === 0 ? 'PASSES' : 'FAILS';
  console.log(JSON.stringify({
    line: 'case', name: label,
    paper: validation.verdict, paperReasons: validation.reasons,
    inheritedBefore, inheritedAfter,
    inheritedStateChanged: JSON.stringify(inheritedBefore) !== JSON.stringify(inheritedAfter),
    signaturesEqual: same, resultSupported: invalidResult.length === 0, resultReason: invalidResult[0],
    caseVerdict,
    claimOfTheObjectionReproduces: paperValid && same && invalidResult.length === 0 && caseVerdict === 'PASSES'
      && JSON.stringify(inheritedBefore) !== JSON.stringify(inheritedAfter),
  }));
  } finally {
    undo();
  }
}

console.log(JSON.stringify({ line: 'header', probe: 'round 7 minimax I.6 item 4: Object.prototype and Array.prototype remain mutable', node: process.version }));

// ---------- the filed fixture: Object.prototype.x = 1, then = 2 ----------
run('filed: Object.prototype.x = 1 by the module, = 2 by the plugin',
  () => { Object.prototype.x = 1; },
  () => { Object.prototype.x = 2; },
  (messages) => ({ 'info.x': messages[0].info.x, 'part.x': messages[0].parts[0].x }),
  () => { delete Object.prototype.x; });

// ---------- the same on Array.prototype ----------
run('same on Array.prototype: Array.prototype.x = 1 by the module, = 2 by the plugin',
  () => { Array.prototype.x = 1; },
  () => { Array.prototype.x = 2; },
  (messages) => ({ 'parts.x': messages[0].parts.x, 'messages.x': messages.x }),
  () => { delete Array.prototype.x; });

// ---------- what the checks see of it ----------
{
  const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'text', text: 'hi' }] }];
  Object.prototype.x = 1;
  const withInherited = {
    ownKeysOfInfo: Reflect.ownKeys(messages[0].info).map(String),
    prototypeOfInfoIsObjectPrototype: Object.getPrototypeOf(messages[0].info) === Object.prototype,
    inOperator: 'x' in messages[0].info,
    ownX: Object.prototype.hasOwnProperty.call(messages[0].info, 'x'),
  };
  delete Object.prototype.x;
  console.log(JSON.stringify({ line: 'whatTheChecksSee', ...withInherited, note: 'the signature lists own keys only; the supported-value check reads the identity of the prototype, not what the prototype holds' }));
}
