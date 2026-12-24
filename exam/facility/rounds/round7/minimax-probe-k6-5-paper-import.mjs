// A module paper for minimax-probe-k6-5.mjs: the instance is made by a function imported from another module.
// Its own text has no class declaration and no new expression at all.
import { make, readPrivate } from './minimax-probe-k6-5-imported.mjs';
const state = make();
Object.setPrototypeOf(state, Object.prototype);
export const messages = [{ info: { id: 'a', role: 'assistant' }, parts: [{ id: 'p', type: 'custom', state }] }];
export const expected = [{ id: 'a', action: 'keep', sent_parts: ['p'] }];
export const read = () => readPrivate(state);
