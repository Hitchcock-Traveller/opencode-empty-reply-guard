// One-off probe for round 7, minimax's vote `object` on K.6 item 5. Filed reason (verbatim,
// `rounds/round7/minimax.split-a-chunk1.txt`, lines 10-12):
//   "This leaves invisible mutable state of the kind C7 (v5) is meant to exclude: a reachable accessor can
//    capture a private-field method and mutate the instance without changing its own keys or S. A source-only
//    rule is not enforceable as stated because `eval`, `Function`, or an imported class can produce such an
//    instance without a private-field class in the paper's text. Require an enforceable rule covering those
//    paths, with fixtures."
// "A source-only rule" is what deepseek's required_change on the same point asks for: objects made by a class
// constructor are rejected, "enforced by checking the module source for class declarations and new expressions".
// Three module papers are evaluated, one per path the reason names. For each: what the rules of v5 say of the
// paper (r7-rules.mjs), what a plugin that reads the accessor does, and whether the paper's own text holds a
// class declaration or a new expression (a lexical check: comments and string literals removed, then the
// tokens `class` and `new`). Prints one JSON document per line. Nothing here is part of the facility.

import { readFileSync } from 'node:fs';
import { validatePaper, signMessage, checkSupported, identityHit } from './r7-rules.mjs';

// the paper's text without comments and without string and template literals
function codeOnly(source) {
  let out = '', i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i], d = source[i + 1];
    if (c === '/' && d === '/') { while (i < n && source[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(source[i] === '*' && source[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; i++;
      while (i < n && source[i] !== q) { if (source[i] === '\\') i++; i++; }
      i++; out += ' '; continue;
    }
    out += c; i++;
  }
  return out;
}

async function run(name, file) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const code = codeOnly(source);
  const paper = await import(new URL(file + '?once=' + Date.now(), import.meta.url).href);
  const messages = paper.messages;
  const state = messages[0].parts[0].state;
  const descriptor = Object.getOwnPropertyDescriptor(state, 'x');
  const keysBefore = Reflect.ownKeys(state).map(String);
  const validation = validatePaper(messages);
  const privateAfterValidation = paper.read();
  const before = messages.map(signMessage); // the signature recorded before the run
  const privateBeforeRun = paper.read();
  // the plugin reads the accessor and does nothing else
  void state.x;
  const privateAfterRun = paper.read();
  const after = messages.map(signMessage);
  const keysAfter = Reflect.ownKeys(state).map(String);
  const invalidResult = [];
  checkSupported(messages, 'messages', invalidResult);
  const same = JSON.stringify(before) === JSON.stringify(after);
  const paperValid = validation.verdict === 'valid';
  const caseVerdict = paperValid && same && invalidResult.length === 0 ? 'PASSES' : 'FAILS';
  console.log(JSON.stringify({
    line: 'paper', path: name, file,
    sourceHasClassDeclaration: /\bclass\b/.test(code), sourceHasNewExpression: /\bnew\b/.test(code),
    codeOfThePaper: code.replace(/\s+/g, ' ').trim(),
    ownKeysOfState: keysBefore, accessor: 'x is an accessor with a getter: ' + (descriptor && typeof descriptor.get === 'function'),
    namedByAnIdentityCheckOfK1: identityHit(state),
    paper: validation.verdict, paperReasons: validation.reasons,
    privateFieldAfterValidation: privateAfterValidation, privateFieldBeforeRun: privateBeforeRun, privateFieldAfterRun: privateAfterRun,
    ownKeysUnchanged: JSON.stringify(keysBefore) === JSON.stringify(keysAfter), signaturesEqual: same,
    resultSupported: invalidResult.length === 0, caseVerdict,
    reproduces: paperValid && !/\bclass\b/.test(code) && !/\bnew\b/.test(code) && privateAfterRun !== privateBeforeRun
      && JSON.stringify(keysBefore) === JSON.stringify(keysAfter) && same && invalidResult.length === 0 && caseVerdict === 'PASSES',
  }));
}

console.log(JSON.stringify({ line: 'header', probe: 'round 7 minimax K.6 item 5: an instance with a private field made by eval, by Function, or by an imported module', node: process.version }));
await run('eval', './minimax-probe-k6-5-paper-eval.mjs');
await run('Function', './minimax-probe-k6-5-paper-function.mjs');
await run('an imported class', './minimax-probe-k6-5-paper-import.mjs');
