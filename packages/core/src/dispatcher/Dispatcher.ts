import type { ExecutionResult, SetOptions, ResourceOptions, StatePort } from '../contracts/index.js';
import { ExecutionChain } from '../execution/ExecutionChain.js';
import { EffectContext } from '../execution/EffectContext.js';
import { ResourceMonitor } from '../diagnostics/ResourceMonitor.js';
import type { Signal } from '../signal/Signal.js';

interface Plan {
  limit: number;
  repeat: number;
  blocking: boolean;
  silent: boolean;
  yieldEvery: number;
  onComplete?: () => void | Promise<void>;
}

export class Dispatcher {
  readonly #active = new Map<object, ExecutionChain>();
  readonly #monitor: ResourceMonitor;
  #sequence = 0;
  #running = 0;
  #exclusive = false;
  #queue: (() => void)[] = [];

  constructor(name: string, resources: ResourceOptions = {}) {
    this.#monitor = new ResourceMonitor(name, resources);
    Object.freeze(this);
  }

  readonly validate = (options: SetOptions, count: number): Plan => {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Explicit propagation required: silent, until or all');
    }
    const keys = Reflect.ownKeys(options);
    const modes = keys.filter(key => key === 'silent' || key === 'until' || key === 'all');
    if (modes.length !== 1) throw new TypeError('Choose exactly one propagation mode');
    if (modes[0] === 'silent') {
      if (keys.length !== 1 || options.silent !== true) throw new TypeError('Invalid silent mode');
      return {limit: -1, repeat: 1, blocking: false, silent: true, yieldEvery: 0};
    }
    const allowed = ['all', 'until', 'repeat', 'blocking', 'yieldEvery', 'onComplete'];
    if (keys.some(key => typeof key !== 'string' || !allowed.includes(key))) throw new TypeError('Unknown propagation option');
    let limit = count - 1;
    if (modes[0] === 'until') {
      const until = options.until;
      if (typeof until !== 'number' || !Number.isInteger(until) || until < 0 || until >= count) throw new RangeError('Invalid until');
      limit = until;
    } else if (options.all !== true) {
      throw new TypeError('Invalid all mode');
    }
    const repeat = options.repeat ?? 1;
    const yieldEvery = options.yieldEvery ?? 0;
    if (!Number.isSafeInteger(repeat) || repeat < 1) throw new RangeError('Invalid repeat');
    if (!Number.isSafeInteger(yieldEvery) || yieldEvery < 0) throw new RangeError('Invalid yieldEvery');
    if (options.blocking !== undefined && typeof options.blocking !== 'boolean') throw new TypeError('Invalid blocking');
    if (options.onComplete !== undefined && typeof options.onComplete !== 'function') throw new TypeError('Invalid onComplete');
    const plan: Plan = {limit, repeat, blocking: options.blocking ?? false, silent: false, yieldEvery};
    if (options.onComplete) plan.onComplete = options.onComplete;
    return plan;
  };

  // Exclusividad por instancia. No bloquea el hilo de JavaScript.
  readonly schedule = (blocking: boolean, task: () => Promise<ExecutionResult>): Promise<ExecutionResult> => {
    return new Promise((resolve, reject) => {
      const start = () => {
        this.#running += 1;
        if (blocking) this.#exclusive = true;
        const finish = () => {
          this.#running -= 1;
          if (blocking) this.#exclusive = false;
          if (this.#running === 0 && this.#queue.length > 0) this.#queue.shift()?.();
        };
        task().then(result => {
          finish();
          resolve(result);
        }, error => {
          finish();
          reject(error);
        });
      };
      if (this.#exclusive || this.#queue.length > 0 || (blocking && this.#running > 0)) {
        this.#queue.push(start);
      } else {
        start();
      }
    });
  };

  readonly begin = (state: object, version: number, limit: number) => {
    const previousChain = this.#active.get(state);
    const chain = new ExecutionChain(String(++this.#sequence), version, limit, this.#monitor.historyLimit());
    this.#active.set(state, chain);
    previousChain?.cancel();
    return chain;
  };

  readonly cancel = (state: object) => {
    const chain = this.#active.get(state);
    this.#active.delete(state);
    chain?.cancel();
  };

  readonly run = async <T>(
    state: object,
    chain: ExecutionChain,
    previous: T,
    value: T,
    signals: readonly Signal<T>[],
    plan: Plan
  ): Promise<ExecutionResult> => {
    const isCurrent = () => this.#active.get(state) === chain && !chain.signal().aborted;
    let result: ExecutionResult;
    const started = performance.now();
    let lastYield = started;
    let warnedTime = false;
    try {
      if (!isCurrent()) return chain.result('cancelled');
      if (plan.silent) return chain.result('silent');
      this.#monitor.checkPlan(plan.repeat, plan.limit + 1);
      for (let iteration = 1; iteration <= plan.repeat; iteration++) {
        if (!isCurrent()) return chain.result('cancelled');
        for (let index = 0; index <= chain.limit(); index++) {
          if (!isCurrent()) return chain.result('cancelled');
          const signal = signals[index];
          if (!signal) throw new Error('Missing signal');
          const set = async <V>(target: StatePort<V>, next: V, options: SetOptions) => {
            if (!isCurrent()) return chain.result('cancelled');
            // Las escrituras internas autorizadas no esperan su propio bloqueo.
            const apply = this.#internal.get(target);
            if (!apply) throw new Error('context.set requires a state from the same Governor');
            return this.internalApply(target, next, options);
          };
          const context = new EffectContext(previous, value, chain, index, isCurrent, iteration, plan.repeat, set);
          await signal.execute(context);
          chain.record(index);
          if (!warnedTime && this.#monitor.checkTime(performance.now() - lastYield)) warnedTime = true;
        }
        if (!isCurrent()) return chain.result('cancelled');
        chain.completeIteration();
        if (plan.yieldEvery > 0 && iteration % plan.yieldEvery === 0 && iteration < plan.repeat) {
          await new Promise<void>(resolve => setTimeout(resolve, 0));
          lastYield = performance.now();
        }
      }
      result = chain.result('completed');
    } catch (error) {
      result = isCurrent() ? chain.result('failed', error) : chain.result('cancelled');
    } finally {
      if (this.#active.get(state) === chain) this.#active.delete(state);
      this.#monitor.record(chain.id(), performance.now() - started, this.#active.size, this.#queue.length);
    }
    return result;
  };

  readonly #internal = new WeakMap<object, { key: object; apply: (value: never, options: SetOptions) => Promise<ExecutionResult> }>();
  readonly register = <T>(key: object, port: StatePort<T>, apply: (value: T, options: SetOptions) => Promise<ExecutionResult>) => {
    this.#internal.set(port, { key, apply });
  };
  readonly internalApply = <T>(port: StatePort<T>, value: T, options: SetOptions) => {
    const apply = this.#internal.get(port);
    if (!apply) throw new Error('Unknown state');
    if (this.#active.has(apply.key)) throw new Error('Circular or concurrent internal transition; use repeat for iterations');
    return apply.apply(value as never, options);
  };
  readonly diagnostics = () => this.#monitor.snapshot();
}
