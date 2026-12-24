// The module that minimax-probe-k6-5-paper-import.mjs imports: the class with the private field lives here.
class C { #x = 0; constructor() { Object.defineProperty(this, 'x', { get: () => { this.#x++; return 1; }, enumerable: true, configurable: true }); } peek() { return this.#x; } }
export function make() { return new C(); }
export function readPrivate(instance) { return C.prototype.peek.call(instance); }
