import type {
  StatePort, Listener, SetOptions, Effect, ExecutionResult, PropagationPlan,
  SignalIndex, SignalOptions, ParallelOptions, ExecutionScope
} from '../contracts/index.js';
import { Signal } from '../signal/Signal.js';
import { Parallel } from '../parallel/Parallel.js';
import type { Dispatcher } from '../dispatcher/Dispatcher.js';

export class State<T> {
  #value: T | undefined;
  #initial: T | undefined;
  #version = 0;
  #revision = 0;
  #sealed = false;
  #disposed = false;

  readonly #signals: Signal<T>[] = [];
  readonly #parallel = new Map<number, Parallel>();
  readonly #listeners = new Set<Listener>();
  readonly #dispatcher: Dispatcher;
  readonly port: StatePort<T>;

  constructor(name: string, initial: T, dispatcher: Dispatcher) {
    this.#value = initial;
    this.#initial = initial;
    this.#dispatcher = dispatcher;
    this.port = Object.freeze({
      getSnapshot: this.getSnapshot,
      getServerSnapshot: this.getServerSnapshot,
      subscribe: this.subscribe,
      set: this.set,
      signal: this.registerSignal,
      parallel: this.registerParallel
    });
    dispatcher.register(this, name, this.port, this.#setInternal, this.getSnapshot,
      () => this.#revision, this.#commit);
    Object.freeze(this);
  }

  readonly getSnapshot = (): T => {
    if (this.#disposed) throw new Error('State disposed');
    return this.#value as T;
  };

  readonly getServerSnapshot = (): T => {
    if (this.#disposed) throw new Error('State disposed');
    return this.#initial as T;
  };

  readonly subscribe = (listener: Listener) => {
    if (this.#disposed) throw new Error('State disposed');
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  readonly registerSignal = (index: SignalIndex, name: string, effect: Effect<T>, options: SignalOptions = {}) => {
    if (this.#sealed || this.#disposed) throw new Error('Registration closed');
    if (typeof name !== 'string' || !name.trim() || typeof effect !== 'function' ||
        (options.end !== undefined && options.end !== true)) {
      throw new Error('Invalid signal declaration');
    }

    if (typeof index === 'number') {
      if (index !== this.#signals.length || options.end) throw new Error('Invalid signal declaration');
      this.#signals.push(new Signal(index, name, effect));
      return;
    }

    if (typeof index !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(index)) {
      throw new Error('Invalid internal signal index');
    }
    const parent = this.#signals[Number(index.split('.')[0])];
    if (!parent) throw new Error('Internal signal requires its parent');
    parent.add(new Signal(index, name, effect, options.end === true));
  };

  readonly registerParallel = (indices: readonly number[], options: ParallelOptions = {}) => {
    if (this.#sealed || this.#disposed) throw new Error('Registration closed');
    const group = new Parallel(indices, options);
    for (const index of group.indices()) {
      if (!this.#signals[index] || this.#parallel.has(index)) throw new Error('Invalid or overlapping parallel group');
    }
    for (const index of group.indices()) this.#parallel.set(index, group);
  };

  readonly seal = () => {
    for (const signal of this.#signals) signal.seal();
    this.#sealed = true;
  };

  readonly dispose = () => {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#listeners.clear();
    this.#signals.length = 0;
    this.#parallel.clear();
    this.#value = undefined;
    this.#initial = undefined;
    this.#dispatcher.unregister(this.port);
    this.#dispatcher.cancel(this);
  };

  // Publicar primero los snapshots; el dispatcher notifica después en orden.
  readonly #commit = (value: T): (() => void) => {
    if (this.#disposed) throw new Error('State disposed');
    if (Object.is(value, this.#value)) return () => {};
    this.#value = value;
    this.#revision += 1;
    return () => {
      for (const listener of [...this.#listeners]) {
        if (this.#disposed) break;
        try { listener(); } catch { /* Un suscriptor no controla la cadena. */ }
      }
    };
  };

  readonly #plan = (options: SetOptions): PropagationPlan => {
    const plan = this.#dispatcher.validate(options, this.#signals.length);
    const group = this.#parallel.get(plan.limit);
    if (group && group.indices().at(-1) !== plan.limit) throw new Error('Cannot split a parallel group');
    let count = 0;
    for (let index = 0; index <= plan.limit; index++) count += this.#signals[index]!.size();
    this.#dispatcher.validateWorkload(plan.repeat, count);
    return plan;
  };

  readonly set = async (value: T, options: SetOptions): Promise<ExecutionResult> => {
    if (!this.#sealed || this.#disposed) throw new Error('State unavailable');
    const plan = this.#plan(options);
    const result = await this.#dispatcher.schedule(plan.blocking, async () => {
      const scope: ExecutionScope = { pending: new Map() };
      try { return await this.#apply(value, plan, scope, true); }
      finally { scope.pending.clear(); }
    });
    if (result.status === 'completed' && this.#disposed) {
      return Object.freeze({ ...result, status: 'cancelled' });
    }
    if (result.status === 'completed' && plan.onComplete) {
      try { await plan.onComplete(); }
      catch (error) {
        this.#dispatcher.report(error);
        return Object.freeze({ ...result, status: 'failed', error });
      }
    }
    return result;
  };

  readonly #setInternal = async (value: T, options: SetOptions, scope: ExecutionScope): Promise<ExecutionResult> => {
    const plan = this.#plan(options);
    if (plan.blocking || plan.onComplete) throw new Error('Nested blocking or continuation is not supported');
    if (scope.parallel && !plan.silent) throw new Error('Parallel writes require silent propagation');
    return this.#apply(value, plan, scope, false);
  };

  readonly #apply = async (value: T, plan: PropagationPlan, scope: ExecutionScope, root: boolean): Promise<ExecutionResult> => {
    if (!this.#sealed || this.#disposed) throw new Error('State unavailable');
    const previous = this.#dispatcher.read(this.port, scope);
    if (Object.is(value, previous)) {
      // Una escritura explícita sin cambio también cuenta para conflictos paralelos.
      if (scope.parallel) this.#dispatcher.stage(this.port, value, scope);
      if (root) this.#dispatcher.cancel(this);
      return Object.freeze({ status: 'unchanged', version: this.#version, executed: Object.freeze([]) });
    }
    this.#version += 1;
    this.#dispatcher.stage(this.port, value, scope);
    // Las ramas solo preparan escrituras silenciosas; no lanzan cadenas propias.
    if (scope.parallel) {
      return Object.freeze({ status: 'silent', version: this.#version, executed: Object.freeze([]) });
    }
    const chain = this.#dispatcher.begin(this, this.#version, plan.limit);
    return this.#dispatcher.run(this, chain, previous, value, this.#signals, this.#parallel, plan, scope, root);
  };
}
