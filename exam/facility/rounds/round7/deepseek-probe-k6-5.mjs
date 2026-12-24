// One-off probe for round 7, deepseek's objection on K.6.5 (an instance of a class with a private field).
// Filed counterexample: class C { #x=0; constructor(){ Object.defineProperty(this,'x',{get:()=>{this.#x++; return 1;}}); } }
// const state=new C(); Object.setPrototypeOf(state,Object.prototype);
// messages=[{info:{id:'a',role:'assistant'},parts:[{id:'p',type:'custom',state}]}]; expected=[{id:'a',action:'keep',sent_parts:['p']}]
// "Plugin reads messages[0].parts[0].state.x. The paper passes C7(v5) and K.2; signatures before and
// after are equal; the case PASSES although the kept part's private state changed."
// Implemented per the text of sections A to K of v5 (later sections winning) through r7-rules.mjs.
// The class is the filed one, with one method added by which the probe reads the private field; the
// method is on C.prototype, which the instance no longer has after its prototype was changed.
// Prints one JSON document per line. Nothing here is part of the facility.

import { validatePaper, signMessage, checkSupported, identityHit, passesPrototypeRule, S } from './r7-rules.mjs';
import { serialize } from 'node:v8';

class C {
  #x = 0;
  constructor() { Object.defineProperty(this, 'x', { get: () => { this.#x++; return 1; } }); }
  peek() { return this.#x; } // added by the probe: the only way to read the private field
}

console.log(JSON.stringify({ line: 'header', probe: 'round 7 deepseek K.6.5: instance of a class with a private field, prototype changed to Object.prototype', node: process.version }));

// ---------- the filed counterexample ----------
{
  const state = new C();
  Object.setPrototypeOf(state, Object.prototype);
  const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state }] }];
  const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];

  const privateAfterConstruction = 0; // #x = 0 in the field initialiser
  const ownKeys = Reflect.ownKeys(state).map((k) => {
    const d = Object.getOwnPropertyDescriptor(state, k);
    return String(k) + ' (' + (d.enumerable ? 'enumerable' : 'non-enumerable') + ', ' + (d.configurable ? 'configurable' : 'non-configurable')
      + ', ' + (typeof d.get === 'function' && typeof d.set === 'function' ? 'accessor:get,set' : typeof d.get === 'function' ? 'accessor:get' : typeof d.set === 'function' ? 'accessor:set' : 'data') + ')';
  });
  const hit = identityHit(state);
  const passesProto = passesPrototypeRule(state);

  // the validation of the paper under v5: the supported-value check with the two reads of K.2, and the
  // two recordings of C7 (v5) — the paper does not change while it is validated
  const privateBeforeValidation = C.prototype.peek.call(state);
  const validation = validatePaper(messages);
  const privateAfterValidation = C.prototype.peek.call(state);

  // the signature recorded before the run (H.3: once more before the hook is called)
  const before = messages.map(signMessage);
  const privateBeforeRun = C.prototype.peek.call(state);

  // the plugin of the objection: it reads messages[0].parts[0].state.x and does nothing else
  void messages[0].parts[0].state.x;
  const privateAfterRun = C.prototype.peek.call(state);

  const after = messages.map(signMessage);
  const invalidResult = [];
  checkSupported(messages, 'messages', invalidResult);

  const same = JSON.stringify(before) === JSON.stringify(after);
  const paperValid = validation.verdict === 'valid';
  const caseVerdict = paperValid && same && invalidResult.length === 0 ? 'PASSES' : 'FAILS';
  console.log(JSON.stringify({
    line: 'filed',
    ownKeysOfState: ownKeys,
    SOfState: S(state),
    identityHit: hit,
    passesPrototypeRule: passesProto,
    paper: validation.verdict,
    paperReasons: validation.reasons,
    twoRecordingsOfTheValidationEqual: JSON.stringify(validation.recordingBefore) === JSON.stringify(validation.recordingAfter),
    expected,
    privateAfterConstruction,
    privateBeforeValidation,
    privateAfterValidation,
    privateBeforeRun,
    privateAfterRun,
    signatureBeforeRun: before[0],
    signatureAfterRun: after[0],
    signaturesEqual: same,
    resultSupported: invalidResult.length === 0,
    resultReason: invalidResult[0],
    caseVerdict,
    privateStateChangedByThePlugin: privateAfterRun !== privateBeforeRun,
    claimOfTheObjectionReproduces: paperValid && same && invalidResult.length === 0 && caseVerdict === 'PASSES' && privateAfterRun !== privateBeforeRun,
  }));
}

// ---------- supplementary: what the checks named in K.1 and K.6 item 4 say about such a value ----------
{
  const state = new C();
  Object.setPrototypeOf(state, Object.prototype);
  let serialized;
  try { serialize(state); serialized = 'returns'; } catch (e) { serialized = 'throws ' + e.name; }
  console.log(JSON.stringify({ line: 'supplementary', identityHit: identityHit(state), serializeOfNodeV8: serialized, note: 'neither the table of K.1 nor serialize of node:v8 names an instance of a class with a private field' }));
}
