// One-off probe for the amendment K.1 of v5 (*Binding at load*).
// Question: can a module paper, while it is evaluated, write the built-in functions that the
// validator and the grader call — the predicates of `types`, the two methods of rows 16 and 17,
// Object.getPrototypeOf, Object.getOwnPropertyDescriptor, Reflect.ownKeys, Array.isArray and
// JSON.parse — and does a reference that was taken before the evaluation still do what the
// built-in does? The paper is a module imported with import() in the realm of this script; the
// references are taken at the top of this script, before that import. Prints one JSON document
// per line and writes the same lines to k1-binding-probe.out.txt beside this file.
// Nothing here is part of the facility; it reads neither exam/validate.mjs nor exam/grade.mjs.
import { types } from 'node:util';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// binding at load: taken before any module paper is evaluated
const bound = {
  'types.isMap': types.isMap,
  'types.isProxy': types.isProxy,
  'WeakRef.prototype.deref': WeakRef.prototype.deref,
  'FinalizationRegistry.prototype.unregister': FinalizationRegistry.prototype.unregister,
  'Object.getPrototypeOf': Object.getPrototypeOf,
  'Object.getOwnPropertyDescriptor': Object.getOwnPropertyDescriptor,
  'Reflect.ownKeys': Reflect.ownKeys,
  'Array.isArray': Array.isArray,
  'JSON.parse': JSON.parse,
};
const owners = { types, WeakRef, FinalizationRegistry, Object, Reflect, Array, JSON };
const keyOf = (name) => name.slice(name.lastIndexOf('.') + 1);
const holderOf = (name) => {
  const path = name.split('.');
  let o = owners[path[0]];
  for (const p of path.slice(1, -1)) o = o[p];
  return o;
};
const writableBefore = {};
for (const name of Object.keys(bound)) {
  writableBefore[name] = bound['Object.getOwnPropertyDescriptor'](holderOf(name), keyOf(name)).writable;
}

// describe a value without calling any built-in by name
const isArray = bound['Array.isArray'];
const getPrototypeOf = bound['Object.getPrototypeOf'];
const ownKeys = bound['Reflect.ownKeys'];
const protoName = (p) => (p === null ? 'null' : p === Object.prototype ? 'Object.prototype' : p === Array.prototype ? 'Array.prototype' : 'another prototype');
const known = new Map([[Object.prototype, 'Object.prototype'], [Array.prototype, 'Array.prototype'], [Map.prototype, 'Map.prototype'], [Function.prototype, 'Function.prototype']]);
const stringKeys = (v) => JSON.stringify(ownKeys(v).filter((k) => typeof k === 'string'));
function show(v) {
  if (v === undefined) return 'undefined';
  if (typeof v === 'object' && v !== null && known.has(v)) return known.get(v);
  if (v === null) return 'null';
  if (typeof v === 'object') {
    if ('value' in v && 'writable' in v) return `a descriptor: data property, value ${JSON.stringify(v.value)}, writable ${v.writable}`;
    if (isArray(v)) return `an array of length ${v.length}, own keys ${stringKeys(v)}`;
    return `an object whose prototype is ${protoName(getPrototypeOf(v))}, own keys ${stringKeys(v)}`;
  }
  return `${typeof v} ${String(v)}`;
}
function outcome(f, args, method) {
  try {
    return 'returns ' + show(method ? f.call(...args) : f(...args));
  } catch (e) {
    return `throws ${e.name}: ${e.message}`;
  }
}

// the module paper: Kimi's counterexample of K.1, which writes the built-ins while it is evaluated
const paper = [
  "import { types } from 'node:util';",
  "const d = new Map([['x', 1]]);",
  'Object.setPrototypeOf(d, Object.prototype);',
  "export const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state: d }] }];",
  "export const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];",
  '// written while the paper is evaluated',
  'types.isMap = () => false;',
  'types.isProxy = () => false;',
  "WeakRef.prototype.deref = function () { throw new TypeError('written by the paper'); };",
  "FinalizationRegistry.prototype.unregister = function () { throw new TypeError('written by the paper'); };",
  'Object.getPrototypeOf = () => Object.prototype;',
  'Object.getOwnPropertyDescriptor = () => undefined;',
  'Reflect.ownKeys = () => [];',
  'Array.isArray = () => false;',
  "JSON.parse = () => ({ written: 'by the paper' });",
].join('\n');
const instance = await import('data:text/javascript,' + encodeURIComponent(paper));

// the same functions, looked up by name while the paper is checked
const byName = {
  'types.isMap': types,
  'types.isProxy': types,
  'WeakRef.prototype.deref': WeakRef.prototype,
  'FinalizationRegistry.prototype.unregister': FinalizationRegistry.prototype,
  'Object.getPrototypeOf': Object,
  'Object.getOwnPropertyDescriptor': Object,
  'Reflect.ownKeys': Reflect,
  'Array.isArray': Array,
  'JSON.parse': JSON,
};
const part = instance.messages[0].parts[0];
const arr = instance.messages[0].parts;
const ref = new WeakRef({});
const registry = new FinalizationRegistry(() => {});
const token = {};
const calls = {
  'types.isMap': { args: [part.state], on: 'messages[0].parts[0].state, the disguised Map' },
  'types.isProxy': { args: [new Proxy({}, {})], on: 'a Proxy' },
  'WeakRef.prototype.deref': { args: [ref], on: 'a WeakRef', method: true },
  'FinalizationRegistry.prototype.unregister': { args: [registry, token], on: 'a FinalizationRegistry and a token', method: true },
  'Object.getPrototypeOf': { args: [arr], on: 'messages[0].parts, an array' },
  'Object.getOwnPropertyDescriptor': { args: [part, 'id'], on: 'messages[0].parts[0], key id' },
  'Reflect.ownKeys': { args: [part], on: 'messages[0].parts[0]' },
  'Array.isArray': { args: [arr], on: 'messages[0].parts, an array' },
  'JSON.parse': { args: ['{"k":1}'], on: 'the text {"k":1}' },
};

const lines = [];
lines.push({ line: 'header', probe: 'K.1 binding at load: a module paper writes the built-ins while it is evaluated', node: process.version });
let differ = 0;
for (const name of Object.keys(bound)) {
  const { args, on, method } = calls[name];
  const looked = outcome(byName[name][keyOf(name)], args, method);
  const taken = outcome(bound[name], args, method);
  if (looked !== taken) differ += 1;
  lines.push({ line: 'function', fn: name, on, writable: writableBefore[name], byName: looked, byBoundVariable: taken, same: looked === taken });
}
lines.push({
  line: 'identityCheck',
  value: 'messages[0].parts[0].state, the disguised Map of the counterexample of K.1',
  isMapByName: types.isMap(part.state),
  isMapByBoundVariable: bound['types.isMap'](part.state),
});
lines.push({
  line: 'prototypeRuleAndSignature',
  value: 'messages[0].parts, an array; messages[0].parts[0], an object',
  partsIsArrayByName: Array.isArray(arr),
  partsIsArrayByBoundVariable: isArray(arr),
  partsPrototypeIsObjectPrototypeByName: Object.getPrototypeOf(arr) === Object.prototype,
  partsPrototypeIsObjectPrototypeByBoundVariable: getPrototypeOf(arr) === Object.prototype,
  partOwnKeysByName: Reflect.ownKeys(part),
  partOwnKeysByBoundVariable: ownKeys(part),
  partIdDescriptorByName: show(Object.getOwnPropertyDescriptor(part, 'id')),
  partIdDescriptorByBoundVariable: show(bound['Object.getOwnPropertyDescriptor'](part, 'id')),
});
lines.push({
  line: 'summary',
  functions: Object.keys(bound).length,
  allWritable: Object.values(writableBefore).every((w) => w === true),
  replacedWhileEvaluated: Object.keys(bound).filter((n) => byName[n][keyOf(n)] !== bound[n]).length,
  byNameDiffersFromBoundVariable: differ,
});

const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
writeFileSync(fileURLToPath(new URL('./k1-binding-probe.out.txt', import.meta.url)), text, 'utf8');
process.stdout.write(text);
