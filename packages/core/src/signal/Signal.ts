import type { Effect, EffectContext } from '../contracts/index.js';

export class Signal<T> {
  readonly #index: number;
  readonly #name: string;
  readonly #effect: Effect<T>;

  constructor(index: number, name: string, effect: Effect<T>) {
    this.#index = index;
    this.#name = name;
    this.#effect = effect;

    Object.freeze(this);
  }

  readonly index = () => this.#index;
  readonly name = () => this.#name;

  // Una señal ejecuta su propio efecto. No decide cuál sigue.
  readonly execute = async (context: EffectContext<T>) => {
    await this.#effect(context);
  };
}
