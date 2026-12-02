import type { EffectContext as Context, SetState } from '../contracts/index.js';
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

  readonly iteration: number;
  readonly totalIterations: number;
  readonly isLastIteration: boolean;
  readonly set: SetState;

  constructor(
    previous: T,
    value: T,
    chain: ExecutionChain,
    index: number,
    isCurrent: () => boolean,
    iteration: number,
    totalIterations: number,
    set: SetState
  ) {
    this.previous = previous;
    this.value = value;
    this.chainId = chain.id();
    this.version = chain.version();
    this.signal = chain.signal();
    this.index = index;
    this.isCurrent = isCurrent;

    this.iteration = iteration;
    this.totalIterations = totalIterations;
    this.isLastIteration = iteration === totalIterations;
    this.set = set;
    Object.freeze(this);
  }
}
