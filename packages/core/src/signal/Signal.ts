import type { Effect, EffectContext, SignalIndex } from '../contracts/index.js';

export class Signal<T> {
  readonly #index: SignalIndex;
  readonly #name: string;
  readonly #effect: Effect<T>;
  readonly #end: boolean;
  readonly #children: Signal<T>[] = [];

  constructor(index: SignalIndex, name: string, effect: Effect<T>, end = false) {
    this.#index = index;
    this.#name = name;
    this.#effect = effect;
    this.#end = end;
    Object.freeze(this);
  }

  readonly index = () => this.#index;
  readonly name = () => this.#name;
  readonly children = (): readonly Signal<T>[] => this.#children;
  readonly size = () => this.#children.length + 1;

  readonly add = (child: Signal<T>) => {
    const last = this.#children.at(-1);
    if (last && last.#end) throw new Error('Signal chain already ended');
    if (child.index() !== String(this.#index) + '.' + this.#children.length) {
      throw new Error('Internal signals must be consecutive from zero');
    }
    this.#children.push(child);
  };

  readonly seal = () => {
    const last = this.#children.at(-1);
    if (last && !last.#end) throw new Error('Internal signal chain requires end');
  };

  readonly execute = async (context: EffectContext<T>) => {
    await this.#effect(context);
  };
}
