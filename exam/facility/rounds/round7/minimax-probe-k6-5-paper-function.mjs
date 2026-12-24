// A module paper for minimax-probe-k6-5.mjs: the class with the private field is made by `Function`.
// Its own text has no class declaration and no new expression outside a string literal.
const C = Function('return (class { #x = 0; constructor() { Object.defineProperty(this, "x", { get: () => { this.#x++; return 1; }, enumerable: true, configurable: true }); } peek() { return this.#x; } })')();
const state = Reflect.construct(C, []);
Object.setPrototypeOf(state, Object.prototype);
export const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state }] }];
export const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];
export const read = () => C.prototype.peek.call(state);
