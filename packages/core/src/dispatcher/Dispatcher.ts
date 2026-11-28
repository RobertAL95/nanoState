import type { ExecutionResult, SetOptions } from '../contracts/index.js';
import { ExecutionChain } from '../execution/ExecutionChain.js';
import { EffectContext } from '../execution/EffectContext.js';
import type { Signal } from '../signal/Signal.js';
export class Dispatcher {
  readonly #active = new Map<object, ExecutionChain>();
  #sequence = 0;
  constructor() { Object.freeze(this); }
  readonly validate = (options: SetOptions, count: number): number => {
    if (options.silent !== undefined && typeof options.silent !== 'boolean') throw new TypeError('Invalid silent');
    if (options.until !== undefined && (!Number.isInteger(options.until) || options.until < 0 || options.until >= count || options.silent === true)) throw new RangeError('Invalid until');
    return options.until ?? count - 1;
  };
  readonly begin = (key: object, version: number, limit: number): ExecutionChain => {
    this.#active.get(key)?.cancel();
    const chain = new ExecutionChain(String(++this.#sequence), version, limit);
    this.#active.set(key, chain);
    return chain;
  };
  readonly cancel = (key: object) => { this.#active.get(key)?.cancel(); this.#active.delete(key); };
  readonly run = async <T>(key: object, chain: ExecutionChain, previous: T, value: T, signals: readonly Signal<T>[], silent: boolean): Promise<ExecutionResult> => {
    const current = () => this.#active.get(key) === chain && !chain.signal().aborted;
    try {
      if (!current()) return chain.result('cancelled');
      if (silent) return chain.result('silent');
      for (let index = 0; index <= chain.limit(); index++) {
        if (!current()) return chain.result('cancelled');
        const node = signals[index];
        if (!node) throw new Error('Missing signal');
        await node.execute(new EffectContext(previous, value, chain, index, current));
        chain.record(index);
      }
      return chain.result(current() ? 'completed' : 'cancelled');
    } catch (error) {
      return current() ? chain.result('failed', error) : chain.result('cancelled');
    } finally {
      if (this.#active.get(key) === chain) this.#active.delete(key);
    }
  };
}
