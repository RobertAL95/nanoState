import type { EffectContext as Context } from '../contracts/index.js';
import type { ExecutionChain } from './ExecutionChain.js';

// Información de solo lectura que recibe cada efecto.
export class EffectContext<T> implements Context<T> {
  readonly previous: T;
  readonly value: T;
  readonly chainId: string;
  readonly version: number;
  readonly signal: AbortSignal;
  readonly index: number;
  readonly isCurrent: () => boolean;

  constructor(
    previous: T,
    value: T,
    chain: ExecutionChain,
    index: number,
    isCurrent: () => boolean
  ) {
    this.previous = previous;
    this.value = value;
    this.chainId = chain.id();
    this.version = chain.version();
    this.signal = chain.signal();
    this.index = index;
    this.isCurrent = isCurrent;

    Object.freeze(this);
  }
}
