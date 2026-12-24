// One-off probe for round 7, minimax's vote `object` on J.6 item 9 (an accessor property with neither a
// getter nor a setter). Filed reason (verbatim, `rounds/round7/minimax.ballot-J6-chunk2.txt`):
//   "This removes an accessor kind that v3 admitted, contrary to item 6's stated no-removal premise; an
//    empty accessor is well-defined and can instead receive its own kind."
// J.6 item 9 says: "an accessor property with neither a getter nor a setter is not a supported value. v3 says
// nothing about it; its `kind` has one word for every accessor."
// What the probe checks, per the text (later sections winning):
//   (1) the premise — what the rules of v3 (C7 (v3) list of supported values, rule 6 (v3) of the signature)
//       do with a kept part that has such a property;
//   (2) what the rules of v5 do with it (J.5, K.1, K.2, C7 (v5));
//   (3) which word rule 6 (v4) of J.4 gives such a property.
// No counterexample of a wrong verdict is filed with this vote; the probe states facts only.
// Prints one JSON document per line. Nothing here is part of the facility.

import { validatePaper, S } from './r7-rules.mjs';

// ---------- v3: the supported-value check of C7 (v3), as far as this fixture needs it ----------
function checkV3(v, path, invalid) {
  const t = typeof v;
  if (v === null) return;
  if (t === 'undefined' || t === 'boolean' || t === 'number' || t === 'bigint' || t === 'string' || t === 'symbol') return;
  if (t === 'function') { invalid.push(path + ': function'); return; }
  if (Array.isArray(v)) { if (Object.getPrototypeOf(v) !== Array.prototype) { invalid.push(path + ': array prototype'); return; } }
  else { const p = Object.getPrototypeOf(v); if (p !== Object.prototype && p !== null) { invalid.push(path + ': object prototype'); return; } }
  for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (typeof d.get === 'function' || typeof d.set === 'function') {
      if (typeof d.get !== 'function') continue; // nothing is read: no getter (v3 says no more)
      let r; try { r = d.get.call(v); } catch (e) { continue; } // "what an accessor returns, when it returns, is supported"
      checkV3(r, path + '.' + String(k), invalid);
    } else checkV3(d.value, path + '.' + String(k), invalid);
  }
}

// ---------- rule 6 (v4) of J.4: the kind read from the descriptor ----------
function kindOfJ4(d) {
  if (!d) return 'unknown'; // rule 7
  const g = typeof d.get === 'function', s = typeof d.set === 'function';
  if (g && s) return 'accessor:get,set';
  if (g) return 'accessor:get';
  if (s) return 'accessor:set';
  if ('get' in d || 'set' in d) return '(no word of rule 6 (v4) names an accessor with neither a getter nor a setter)';
  return 'data';
}

const fixture = () => {
  const part = { id: 'p', type: 'text', text: 'hi' };
  Object.defineProperty(part, 'x', { get: undefined, set: undefined, enumerable: true }); // an accessor property with neither a getter nor a setter
  return [{ info: { id: 'a', role: 'assistant' }, parts: [part] }];
};

console.log(JSON.stringify({ line: 'header', probe: 'round 7 minimax J.6 item 9: an accessor property with neither a getter nor a setter', node: process.version }));
{
  const messages = fixture();
  const part = messages[0].parts[0];
  const d = Object.getOwnPropertyDescriptor(part, 'x');
  let read; try { read = part.x; } catch (e) { read = 'throws ' + e.name; }
  const invalidV3 = [];
  checkV3(messages, 'messages', invalidV3);
  // v5
  const validation = validatePaper(fixture());
  console.log(JSON.stringify({
    line: 'facts',
    descriptor: { enumerable: d.enumerable, configurable: d.configurable, get: d.get === undefined ? 'undefined' : typeof d.get, set: d.set === undefined ? 'undefined' : typeof d.set },
    readingIt: read === undefined ? 'undefined (it does not throw)' : read,
    rule6OfV3: 'one word for every accessor: "accessor"; the read is S(undefined) = ["undefined"]',
    entryUnderV3: ['x', d.enumerable, 'accessor', S(read)],
    paperUnderTheRulesOfV3: invalidV3.length === 0 ? 'valid' : 'INVALID: ' + invalidV3[0],
    kindUnderRule6OfJ4: kindOfJ4(d),
    paperUnderTheRulesOfV5: validation.verdict,
    reasonUnderV5: validation.verdict === 'valid' ? undefined : validation.verdict.slice(10),
    premiseOfTheVote: invalidV3.length === 0 && validation.verdict !== 'valid' ? 'reproduces: v3 admits the value and v5 does not' : 'does not reproduce',
  }));
}
