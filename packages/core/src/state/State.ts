import type { StatePort, Listener, SetOptions, Effect, ExecutionResult, PropagationPlan } from '../contracts/index.js';
import { Signal } from '../signal/Signal.js';
import type { Dispatcher } from '../dispatcher/Dispatcher.js';

export class State<T> {
  #value: T | undefined;
  #initial: T | undefined;
  #version = 0;
  #sealed = false;
  #disposed = false;

  readonly #signals: Signal<T>[] = [];
  readonly #listeners = new Set<Listener>();
  readonly #dispatcher: Dispatcher;
  readonly port: StatePort<T>;

  constructor(initial: T, dispatcher: Dispatcher) {
    this.#value = initial;
    this.#initial = initial;
    this.#dispatcher = dispatcher;

    // Solo estas operaciones quedan disponibles para el usuario.
    this.port = Object.freeze({
      getSnapshot: this.getSnapshot,
      getServerSnapshot: this.getServerSnapshot,
      subscribe: this.subscribe,
      set: this.set,
      signal: this.registerSignal
    });

    this.#dispatcher.register(this, this.port, this.#setInternal);
    Object.freeze(this);
  }

  readonly getSnapshot = (): T => {
    if (this.#disposed) {
      throw new Error('State disposed');
    }
    return this.#value as T;
  };

  readonly getServerSnapshot = (): T => {
    if (this.#disposed) {
      throw new Error('State disposed');
    }
    return this.#initial as T;
  };

  readonly subscribe = (listener: Listener) => {
    if (this.#disposed) {
      throw new Error('State disposed');
    }

    this.#listeners.add(listener);

    // La función devuelta permite eliminar la suscripción.
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly registerSignal = (index: number, name: string, effect: Effect<T>) => {
    if (this.#sealed || this.#disposed) {
      throw new Error('Registration closed');
    }

    // Los índices deben ser consecutivos: 0, 1, 2...
    if (index !== this.#signals.length || !name.trim() || typeof effect !== 'function') {
      throw new Error('Invalid signal declaration');
    }

    this.#signals.push(new Signal(index, name, effect));
  };

  readonly seal = () => {
    this.#sealed = true;
  };

  readonly dispose = () => {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#listeners.clear();
    this.#signals.length = 0;
    this.#value = undefined;
    this.#initial = undefined;
    this.#dispatcher.unregister(this.port);
    this.#dispatcher.cancel(this);
  };

  readonly set = async (value: T, options: SetOptions): Promise<ExecutionResult> => {
    if (!this.#sealed || this.#disposed) {
      throw new Error('State unavailable');
    }

    // Validar antes de modificar el valor.
    const plan = this.#dispatcher.validate(options, this.#signals.length);
    const execute = () => this.#apply(value, plan);
    const result = await this.#dispatcher.schedule(plan.blocking, execute);
    if (result.status === 'completed' && this.#disposed) {
      return Object.freeze({ ...result, status: 'cancelled' });
    }
    if (result.status === 'completed' && plan.onComplete) {
      try {
        await plan.onComplete();
      } catch (error) {
        return Object.freeze({ ...result, status: 'failed', error });
      }
    }
    return result;
  };

  #setInternal = async (value: T, options: SetOptions): Promise<ExecutionResult> => {
    const plan = this.#dispatcher.validate(options, this.#signals.length);
    if (plan.blocking || plan.onComplete) {
      throw new Error('Nested blocking or continuation is not supported');
    }
    return this.#apply(value, plan);
  };

  #apply = async (value: T, plan: PropagationPlan): Promise<ExecutionResult> => {
    if (!this.#sealed || this.#disposed) {
      throw new Error('State unavailable');
    }

    if (Object.is(value, this.#value)) {
      return Object.freeze({
        status: 'unchanged',
        version: this.#version,
        executed: Object.freeze([])
      });
    }

    // Guardar el valor anterior y confirmar el nuevo.
    const previous = this.getSnapshot();
    this.#value = value;
    this.#version += 1;

    const chain = this.#dispatcher.begin(this, this.#version, plan.limit);

    // Avisar a los suscriptores antes de ejecutar las señales.
    for (const listener of [...this.#listeners]) {
      if (this.#disposed || chain.signal().aborted) {
        break;
      }

      try {
        listener();
      } catch {
        // Un suscriptor que falla no debe interrumpir el dispatcher.
      }
    }

    return this.#dispatcher.run(
      this,
      chain,
      previous,
      value,
      this.#signals,
      plan
    );
  };
}
