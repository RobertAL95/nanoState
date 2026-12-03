import type {
  ExecutionResult, SetOptions, ResourceOptions, StatePort,
  PropagationPlan, SetState, Trace
} from '../contracts/index.js';
import { ExecutionChain } from '../execution/ExecutionChain.js';
import { EffectContext } from '../execution/EffectContext.js';
import { ResourceMonitor } from '../diagnostics/ResourceMonitor.js';
import type { Signal } from '../signal/Signal.js';

// El registro almacena estados de distintos tipos. El puerto público
// conserva el tipo original; esta unión interna necesita borrar ese tipo.
interface RegisteredState {
  key: object;
  apply: (value: never, options: SetOptions) => Promise<ExecutionResult>;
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

  // 4. Ejecutar cada vuelta desde la señal cero.
  readonly run = async <T>(
    state: object,
    chain: ExecutionChain,
    previous: T,
    value: T,
    signals: readonly Signal<T>[],
    plan: PropagationPlan
  ): Promise<ExecutionResult> => {
    const isCurrent = () => {
      return this.#active.get(state) === chain && !chain.signal().aborted;
    };

    // Crear esta función una sola vez por cadena, no por señal.
    const set: SetState = async (target, next, options) => {
      if (!isCurrent()) {
        return chain.result('cancelled');
      }
      return this.#applyInternal(target, next, options);
    };

    const started = performance.now();
    let lastYield = started;
    let warnedTime = false;

    try {
      if (!isCurrent()) {
        return chain.result('cancelled');
      }
      if (plan.silent) {
        return chain.result('silent');
      }

      this.#monitor.checkPlan(plan.repeat, plan.limit + 1);

      for (let iteration = 1; iteration <= plan.repeat; iteration++) {
        if (!isCurrent()) {
          return chain.result('cancelled');
        }

        for (let index = 0; index <= chain.limit(); index++) {
          if (!isCurrent()) {
            return chain.result('cancelled');
          }

          const signal = signals[index];
          if (!signal) {
            throw new Error('Missing signal');
          }

          const context = new EffectContext(
            previous, value, chain, index, isCurrent,
            iteration, plan.repeat, set
          );

          await signal.execute(context);
          chain.record(index);

          if (!warnedTime) {
            warnedTime = this.#monitor.checkTime(performance.now() - lastYield);
          }
        }

        if (!isCurrent()) {
          return chain.result('cancelled');
        }
        chain.completeIteration();

        const shouldYield =
          plan.yieldEvery > 0 &&
          iteration % plan.yieldEvery === 0 &&
          iteration < plan.repeat;

        if (shouldYield) {
          await this.#yieldToHost();
          lastYield = performance.now();
        }
      }

      return chain.result('completed');
    } catch (error) {
      if (!isCurrent()) {
        return chain.result('cancelled');
      }
      return chain.result('failed', error);
    } finally {
      if (this.#active.get(state) === chain) {
        this.#active.delete(state);
      }
      chain.release();
      if (!this.#disposed) {
        this.#monitor.record(
          chain.id(),
          performance.now() - started,
          this.#active.size,
          this.#queue.length
        );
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
    port: StatePort<T>,
    apply: (value: T, options: SetOptions) => Promise<ExecutionResult>
  ) => {
    this.#internal.set(port, { key, apply });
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

  readonly #applyInternal = <T>(port: StatePort<T>, value: T, options: SetOptions) => {
    const registered = this.#internal.get(port);
    if (!registered) {
      throw new Error('context.set requires a state from the same Governor');
    }
    if (this.#active.has(registered.key)) {
      throw new Error('Circular or concurrent internal transition; use repeat for iterations');
    }

    // El puerto y el valor ya comparten T en la API pública.
    return registered.apply(value as never, options);
  };

  readonly diagnostics = (): readonly Trace[] => this.#monitor.snapshot();
}
