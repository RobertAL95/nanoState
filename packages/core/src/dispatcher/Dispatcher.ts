import type {
  ExecutionResult, SetOptions, ResourceOptions, StatePort,
  PropagationPlan, SetState, Trace, ExecutionScope, PendingValue
} from '../contracts/index.js';
import { ExecutionChain } from '../execution/ExecutionChain.js';
import { EffectContext } from '../execution/EffectContext.js';
import { ResourceMonitor } from '../diagnostics/ResourceMonitor.js';
import type { Parallel } from '../parallel/Parallel.js';
import type { Signal } from '../signal/Signal.js';

// El registro almacena estados de distintos tipos. El puerto público
// conserva el tipo original; esta unión interna necesita borrar ese tipo.
interface RegisteredState {
  key: object;
  name: string;
  apply: (value: never, options: SetOptions, scope: ExecutionScope) => Promise<ExecutionResult>;
  read: () => unknown;
  revision: () => number;
  commit: (value: never) => () => void;
}

interface PendingTask {
  start: () => void;
  reject: (error: Error) => void;
}

export class Dispatcher {
  readonly #active = new Map<object, ExecutionChain>();
  readonly #internal = new WeakMap<object, RegisteredState>();
  readonly #monitor: ResourceMonitor;
  #sequence = 0;
  #running = 0;
  #exclusive = false;
  readonly #queue: PendingTask[] = [];
  #disposed = false;
  #publishing = false;

  constructor(name: string, resources: ResourceOptions = {}) {
    this.#monitor = new ResourceMonitor(name, resources);
    Object.freeze(this);
  }

  // 1. Validar la intención antes de modificar cualquier estado.
  readonly validate = (options: SetOptions, count: number): PropagationPlan => {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Explicit propagation required: silent, until or all');
    }

    const keys = Reflect.ownKeys(options);
    const modes = ['silent', 'until', 'all'];
    const allowed = [...modes, 'repeat', 'blocking', 'yieldEvery', 'onComplete'];
    let modeCount = 0;

    for (const key of keys) {
      if (typeof key !== 'string' || !allowed.includes(key)) {
        throw new TypeError('Unknown propagation option');
      }
      if (modes.includes(key)) {
        modeCount += 1;
      }
    }

    if (modeCount !== 1) {
      throw new TypeError('Choose exactly one propagation mode');
    }

    if (keys.includes('silent')) {
      if (keys.length !== 1 || options.silent !== true) {
        throw new TypeError('Invalid silent mode');
      }
      return {
        limit: -1,
        repeat: 1,
        blocking: false,
        silent: true,
        yieldEvery: 0
      };
    }

    let limit = count - 1;
    if (keys.includes('until')) {
      const until = options.until;
      if (typeof until !== 'number' || !Number.isInteger(until) || until < 0 || until >= count) {
        throw new RangeError('Invalid until');
      }
      limit = until;
    } else if (options.all !== true) {
      throw new TypeError('Invalid all mode');
    }

    const repeat = options.repeat ?? 1;
    const yieldEvery = options.yieldEvery ?? 0;

    if (!Number.isSafeInteger(repeat) || repeat < 1) {
      throw new RangeError('Invalid repeat');
    }
    if (!Number.isSafeInteger(yieldEvery) || yieldEvery < 0) {
      throw new RangeError('Invalid yieldEvery');
    }
    if (options.blocking !== undefined && typeof options.blocking !== 'boolean') {
      throw new TypeError('Invalid blocking');
    }
    if (options.onComplete !== undefined && typeof options.onComplete !== 'function') {
      throw new TypeError('Invalid onComplete');
    }

    this.#monitor.validateLimits(repeat, limit + 1);

    const plan: PropagationPlan = {
      limit,
      repeat,
      blocking: options.blocking ?? false,
      silent: false,
      yieldEvery
    };

    if (options.onComplete) {
      plan.onComplete = options.onComplete;
    }

    return plan;
  };

  readonly validateWorkload = (repeat: number, count: number) => {
    this.#monitor.validateLimits(repeat, count);
  };

  readonly report = (error: unknown) => {
    try { console.error('[nanoState] Execution failed:', error); } catch { /* Diagnóstico aislado. */ }
  };

  #registered = (port: object): RegisteredState => {
    const registered = this.#internal.get(port);
    if (!registered) throw new Error('Expected a state from the same Governor');
    return registered;
  };

  #pending = (port: object, scope: ExecutionScope): PendingValue | undefined => {
    return scope.pending.get(port) ?? (scope.parent ? this.#pending(port, scope.parent) : undefined);
  };

  readonly read = <T>(port: StatePort<T>, scope: ExecutionScope): T => {
    const entry = this.#pending(port, scope);
    return (entry ? entry.value : this.#registered(port).read()) as T;
  };

  readonly stage = <T>(port: StatePort<T>, value: T, scope: ExecutionScope) => {
    const registered = this.#registered(port);
    scope.claim?.(port, registered.name);
    const previous = this.#pending(port, scope);
    scope.pending.set(port, {
      name: registered.name, value,
      revision: previous?.revision ?? registered.revision(),
      currentRevision: registered.revision,
      commit: next => registered.commit(next as never)
    });
  };

  #publish = (scope: ExecutionScope, ports: readonly object[] = [...scope.pending.keys()]) => {
    if (this.#publishing) throw new Error('Nested publication is not supported');
    const entries = [...new Set(ports)].flatMap(port => {
      this.#registered(port);
      const entry = scope.pending.get(port);
      return entry ? [{port, entry}] : [];
    });
    // Verificar todos los conflictos antes de publicar cualquier snapshot.
    for (const {entry} of entries) {
      if (entry.revision !== entry.currentRevision()) throw new Error('Concurrent publication conflict: ' + entry.name);
    }
    this.#publishing = true;
    try {
      const notify: (() => void)[] = [];
      for (const {port, entry} of entries) {
        notify.push(entry.commit(entry.value));
        scope.pending.delete(port);
      }
      for (const listener of notify) listener();
    } finally {
      this.#publishing = false;
    }
  };

  // 2. Decidir si una operación puede comenzar o debe esperar.
  readonly schedule = (
    blocking: boolean,
    task: () => Promise<ExecutionResult>
  ): Promise<ExecutionResult> => {
    return new Promise((resolve, reject) => {
      if (this.#disposed) {
        reject(new Error('Governor disposed'));
        return;
      }

      const start = async () => {
        this.#running += 1;
        if (blocking) {
          this.#exclusive = true;
        }

        try {
          const result = await task();
          resolve(result);
        } catch (error) {
          reject(error);
        } finally {
          this.#running -= 1;
          if (blocking) {
            this.#exclusive = false;
          }
          this.#startNext();
        }
      };

      const mustWait =
        this.#exclusive ||
        this.#publishing ||
        this.#queue.length > 0 ||
        (blocking && this.#running > 0);

      if (mustWait) {
        if (!this.#monitor.canQueue(this.#queue.length)) {
          reject(new RangeError('Pending operation limit exceeded'));
          return;
        }
        this.#queue.push({ start, reject });
      } else {
        void start();
      }
    });
  };

  readonly #startNext = () => {
    if (this.#disposed || this.#running !== 0 || this.#exclusive) {
      return;
    }

    const next = this.#queue.shift();
    if (next) {
      next.start();
    }
  };

  // 3. Registrar la cadena nueva y cancelar la anterior.
  readonly begin = (state: object, version: number, limit: number) => {
    const previousChain = this.#active.get(state);
    this.#sequence += 1;

    const chain = new ExecutionChain(
      String(this.#sequence),
      version,
      limit,
      this.#monitor.historyLimit()
    );

    this.#active.set(state, chain);
    if (previousChain) {
      previousChain.cancel();
    }
    return chain;
  };

  readonly cancel = (state: object) => {
    const chain = this.#active.get(state);
    this.#active.delete(state);
    if (chain) {
      chain.cancel();
    }
  };

  // 4. Recorrer la lista; cada señal interna termina antes de su padre.
  readonly run = async <T>(
    state: object,
    chain: ExecutionChain,
    previous: T,
    value: T,
    signals: readonly Signal<T>[],
    groups: ReadonlyMap<number, Parallel>,
    plan: PropagationPlan,
    scope: ExecutionScope,
    root: boolean
  ): Promise<ExecutionResult> => {
    if (root) scope.signal = chain.signal();
    const isCurrent = () => this.#active.get(state) === chain &&
      !chain.signal().aborted && !scope.signal?.aborted;
    const parentSignal = root ? undefined : scope.signal;
    const chainSignal = chain.signal();
    parentSignal?.addEventListener('abort', chain.cancel, { once: true });
    if (parentSignal?.aborted) chain.cancel();
    const started = performance.now();
    let lastYield = started;
    let warnedTime = false;
    // Una señal que falla no puede ocultarse capturando el error de context.set.
    const execute = async (signal: Signal<T>, iteration: number, current: ExecutionScope): Promise<void> => {
      for (const child of signal.children()) {
        await execute(child, iteration, current);
      }
      const live = () => isCurrent() && !current.signal?.aborted;
      if (!live()) return;
      let open = true;
      let failed = false;
      let failure: unknown;
      let pending: Promise<ExecutionResult> | undefined;
      const valid = () => open && live() && !failed;
      const rememberFailure = (error: unknown) => {
        if (!failed) { failed = true; failure = error; }
      };
      const set: SetState = (target, next, options) => {
        const task = async () => {
          if (!valid()) throw new Error('Effect context is closed or cancelled');
          if (pending) throw new Error('Await context.set before starting another transition');
          const result = await this.#applyInternal(target, next, options, current);
          if (result.status === 'failed') throw result.error;
          if (result.status === 'cancelled') throw new Error('Internal transition cancelled');
          return result;
        };
        const operation = task();
        if (!pending) pending = operation;
        void operation.then(
          () => { if (pending === operation) pending = undefined; },
          error => {
            rememberFailure(error);
            if (pending === operation) pending = undefined;
          }
        );
        return operation;
      };
      const context = new EffectContext(
        previous, value, chain, signal.index(), valid, iteration, plan.repeat, set,
        target => {
          if (!valid()) throw new Error('Effect context is closed or cancelled');
          return this.read(target, current);
        },
        (...targets) => {
          if (!valid()) throw new Error('Effect context is closed or cancelled');
          try {
            if (current.parallel) throw new Error('Emit after the parallel block');
            if (pending) throw new Error('Await context.set before emitting');
            this.#publish(current, targets.length ? targets : undefined);
          } catch (error) {
            rememberFailure(error);
            throw error;
          }
        },
        current.parallel && current.signal ? current.signal : chainSignal
      );
      try {
        await signal.execute(context);
        if (pending) await pending;
        if (failed) throw failure;
        if (live()) chain.record(signal.index());
      } finally {
        open = false;
        if (pending) await Promise.allSettled([pending]);
      }
      if (!warnedTime) warnedTime = this.#monitor.checkTime(performance.now() - lastYield);
    };

    try {
      if (!isCurrent()) return chain.result('cancelled');
      if (plan.silent) {
        if (root) this.#publish(scope);
        return chain.result('silent');
      }
      let workload = 0;
      for (let index = 0; index <= plan.limit; index++) workload += signals[index]!.size();
      this.#monitor.checkPlan(plan.repeat, workload);

      for (let iteration = 1; iteration <= plan.repeat; iteration++) {
        for (let index = 0; index <= chain.limit(); index++) {
          if (!isCurrent()) return chain.result('cancelled');
          const group = groups.get(index);
          if (group) {
            await group.run(scope, async (member, branch) => {
              await execute(signals[member]!, iteration, branch);
            }, chainSignal);
            index = group.indices().at(-1)!;
          } else {
            const signal = signals[index];
            if (!signal) throw new Error('Missing signal');
            await execute(signal, iteration, scope);
          }
        }
        if (!isCurrent()) return chain.result('cancelled');
        chain.completeIteration();
        if (plan.yieldEvery > 0 && iteration % plan.yieldEvery === 0 && iteration < plan.repeat) {
          await this.#yieldToHost();
          lastYield = performance.now();
        }
      }
      if (root) this.#publish(scope);
      return chain.result('completed');
    } catch (error) {
      if (!isCurrent()) return chain.result('cancelled');
      if (root) this.report(error);
      chain.cancel();
      return chain.result('failed', error);
    } finally {
      parentSignal?.removeEventListener('abort', chain.cancel);
      if (this.#active.get(state) === chain) this.#active.delete(state);
      chain.release();
      if (!this.#disposed) {
        this.#monitor.record(chain.id(), performance.now() - started, this.#active.size, this.#queue.length);
      }
    }
  };

  readonly #yieldToHost = () => {
    return new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  };

  // 5. Las transiciones internas no esperan su propio bloqueo.
  readonly register = <T>(
    key: object,
    name: string,
    port: StatePort<T>,
    apply: (value: T, options: SetOptions, scope: ExecutionScope) => Promise<ExecutionResult>,
    read: () => T,
    revision: () => number,
    commit: (value: T) => () => void
  ) => {
    this.#internal.set(port, { key, name, apply, read, revision, commit });
  };

  readonly unregister = <T>(port: StatePort<T>) => {
    this.#internal.delete(port);
  };

  readonly dispose = () => {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;

    // Rechazar las operaciones pendientes antes de cancelar las activas.
    for (const task of this.#queue) {
      task.reject(new Error('Governor disposed'));
    }
    this.#queue.length = 0;

    const chains = [...this.#active.values()];
    this.#active.clear();
    for (const chain of chains) {
      chain.cancel();
    }
    this.#monitor.clear();
  };

  readonly #applyInternal = <T>(port: StatePort<T>, value: T, options: SetOptions, scope: ExecutionScope) => {
    const registered = this.#internal.get(port);
    if (!registered) {
      throw new Error('context.set requires a state from the same Governor');
    }
    if (this.#active.has(registered.key)) {
      throw new Error('Circular or concurrent internal transition; use repeat for iterations');
    }

    // El puerto y el valor ya comparten T en la API pública.
    return registered.apply(value as never, options, scope);
  };

  readonly diagnostics = (): readonly Trace[] => this.#monitor.snapshot();
}
