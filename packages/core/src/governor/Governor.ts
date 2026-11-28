import type { GovernorDefinition, StateFactory } from '../contracts/index.js';
import { State } from '../state/State.js';
import { Dispatcher } from '../dispatcher/Dispatcher.js';
export class Governor<S extends object> {
  readonly #name: string;
  readonly #definition: GovernorDefinition<S>;
  constructor(name: string, definition: GovernorDefinition<S>) {
    if (!name.trim()) throw new Error('Governor name required');
    this.#name = name; this.#definition = definition;
    Object.freeze(this);
  }
  readonly instantiate = () => {
    const dispatcher = new Dispatcher();
    const names = new Set<string>();
    const lifecycle: {seal: () => void; dispose: () => void}[] = [];
    let open = true;
    const state: StateFactory = <T>(name: string, initial: T) => {
      if (!open || !name.trim() || names.has(name)) throw new Error('Invalid state declaration');
      names.add(name);
      const node = new State(initial, dispatcher);
      lifecycle.push(node);
      return node.port;
    };
    let states: S;
    try {
      states = this.#definition(Object.freeze({state}));
      open = false;
      for (const node of lifecycle) node.seal();
    } catch (error) {
      open = false;
      for (const node of lifecycle) node.dispose();
      throw error;
    }
    return Object.freeze({name: this.#name, states: Object.freeze(states), dispose: () => { for (const node of lifecycle) node.dispose(); }});
  };
}
