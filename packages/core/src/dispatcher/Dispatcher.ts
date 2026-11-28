import type { ExecutionResult, SetOptions } from '../contracts/index.js';
import { ExecutionChain } from '../execution/ExecutionChain.js';
import { EffectContext } from '../execution/EffectContext.js';
import type { Signal } from '../signal/Signal.js';

export class Dispatcher {
  readonly #active = new Map<object, ExecutionChain>();
  #sequence = 0;

  constructor() {
    Object.freeze(this);
  }

  readonly validate = (options: SetOptions, count: number) => {
    if (options.silent !== undefined && typeof options.silent !== 'boolean') {
      throw new TypeError('Invalid silent');
    }

    const limit = options.until;

    if (limit !== undefined) {
      if (!Number.isInteger(limit) || limit < 0 || limit >= count) {
        throw new RangeError('Invalid until');
      }

      if (options.silent === true) {
        throw new RangeError('Invalid until');
      }

      return limit;
    }

    return count - 1;
  };

  readonly begin = (state: object, version: number, limit: number) => {
    // Una actualización nueva reemplaza la cadena anterior del mismo estado.
    const previousChain = this.#active.get(state);
    this.#sequence += 1;

    const chain = new ExecutionChain(String(this.#sequence), version, limit);

    // Registrar primero para que una cancelación síncrona no sobrescriba
    // una cadena más reciente creada por un callback de AbortSignal.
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

  readonly run = async <T>(
    state: object,
    chain: ExecutionChain,
    previous: T,
    value: T,
    signals: readonly Signal<T>[],
    silent: boolean
  ): Promise<ExecutionResult> => {
    const isCurrent = () => {
      return this.#active.get(state) === chain && !chain.signal().aborted;
    };

    try {
      if (!isCurrent()) {
        return chain.result('cancelled');
      }

      if (silent) {
        return chain.result('silent');
      }

      // El dispatcher decide qué señal ejecutar y espera su resultado.
      for (let index = 0; index <= chain.limit(); index++) {
        if (!isCurrent()) {
          return chain.result('cancelled');
        }

        const signal = signals[index];

        if (!signal) {
          throw new Error('Missing signal');
        }

        const context = new EffectContext(previous, value, chain, index, isCurrent);

        await signal.execute(context);
        chain.record(index);
      }

      if (!isCurrent()) {
        return chain.result('cancelled');
      }

      return chain.result('completed');
    } catch (error) {
      if (!isCurrent()) {
        return chain.result('cancelled');
      }

      return chain.result('failed', error);
    } finally {
      // No eliminar una cadena más reciente.
      if (this.#active.get(state) === chain) {
        this.#active.delete(state);
      }
    }
  };
}
