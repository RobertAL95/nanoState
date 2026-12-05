import type { GovernorDefinition, StateFactory, ResourceOptions, GovernorInstance } from '../contracts/index.js';
import { State } from '../state/State.js';
import { Dispatcher } from '../dispatcher/Dispatcher.js';

interface StateLifecycle {
  seal: () => void;
  dispose: () => void;
}

export class Governor<S extends object> {
  readonly #name: string;
  readonly #definition: GovernorDefinition<S>;
  readonly #resources: ResourceOptions;

  constructor(name: string, definition: GovernorDefinition<S>, resources: ResourceOptions = {}) {
    if (!name.trim()) {
      throw new Error('Governor name required');
    }

    this.#name = name;
    this.#definition = definition;
    this.#resources = Object.freeze({...resources});
    Object.freeze(this);
  }

  // Cada instancia tiene sus propios estados y dispatcher.
  readonly instantiate = (): GovernorInstance<S> => {
    const dispatcher = new Dispatcher(this.#name, this.#resources);
    const registeredNames = new Set<string>();
    const registeredStates: StateLifecycle[] = [];
    let registrationOpen = true;

    const createState: StateFactory = (name, initial) => {
      if (!registrationOpen || !name.trim() || registeredNames.has(name)) {
        throw new Error('Invalid state declaration');
      }

      const newState = new State(name, initial, dispatcher);

      registeredNames.add(name);
      registeredStates.push(newState);

      // El consumidor recibe la fachada, no la clase interna.
      return newState.port;
    };

    const dispose = () => {
      registrationOpen = false;
      dispatcher.dispose();
      for (const state of registeredStates) {
        state.dispose();
      }
      registeredStates.length = 0;
      registeredNames.clear();
    };

    try {
      const states = this.#definition(Object.freeze({ state: createState }));
      registrationOpen = false;

      for (const state of registeredStates) {
        state.seal();
      }

      return Object.freeze({
        name: this.#name,
        states: Object.freeze(states),
        dispose,
        diagnostics: dispatcher.diagnostics
      });
    } catch (error) {
      registrationOpen = false;
      dispose();
      throw error;
    }
  };
}
