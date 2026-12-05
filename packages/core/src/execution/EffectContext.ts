import type { EffectContext as Context, SetState, SignalIndex } from '../contracts/index.js';
import type { ExecutionChain } from './ExecutionChain.js';

// Información de solo lectura que recibe cada efecto.
export class EffectContext<T> implements Context<T> {
  readonly previous: T;
  readonly value: T;
  readonly chainId: string;
  readonly version: number;
  readonly signal: AbortSignal;
  readonly index: SignalIndex;
  readonly isCurrent: () => boolean;

  readonly iteration: number;
  readonly totalIterations: number;
  readonly isLastIteration: boolean;
  readonly set: SetState;
  readonly read: Context<T>['read'];
  readonly emit: Context<T>['emit'];

  constructor(
    previous: T,
    value: T,
    chain: ExecutionChain,
    index: SignalIndex,
    isCurrent: () => boolean,
    iteration: number,
    totalIterations: number,
    set: SetState,
    read: Context<T>['read'],
    emit: Context<T>['emit'],
    signal: AbortSignal = chain.signal()
  ) {
    this.previous = previous;
    this.value = value;
    this.chainId = chain.id();
    this.version = chain.version();
    this.signal = signal;
    this.index = index;
    this.isCurrent = isCurrent;

    this.iteration = iteration;
    this.totalIterations = totalIterations;
    this.isLastIteration = iteration === totalIterations;
    this.set = set;
    this.read = read;
    this.emit = emit;
    Object.freeze(this);
  }
}
