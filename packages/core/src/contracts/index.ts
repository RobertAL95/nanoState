export type Listener = () => void;
export type SetOptions = Readonly<{ until?: number; silent?: boolean }>;
export type ChainStatus = 'completed' | 'failed' | 'cancelled' | 'unchanged' | 'silent';
export type ExecutionResult = Readonly<{
  status: ChainStatus;
  version: number;
  executed: readonly number[];
  error?: unknown;
}>;
export interface EffectContext<T> {
  readonly previous: T;
  readonly value: T;
  readonly chainId: string;
  readonly version: number;
  readonly signal: AbortSignal;
  readonly index: number;
  readonly isCurrent: () => boolean;
}
export type Effect<T> = (context: EffectContext<T>) => void | Promise<void>;
export interface StatePort<T> {
  readonly getSnapshot: () => T;
  readonly getServerSnapshot: () => T;
  readonly subscribe: (listener: Listener) => () => void;
  readonly set: (value: T, options?: SetOptions) => Promise<ExecutionResult>;
  readonly signal: (index: number, name: string, effect: Effect<T>) => void;
}
export type StateFactory = <T>(name: string, initial: T) => StatePort<T>;
export type GovernorDefinition<S extends object> = (tools: Readonly<{state: StateFactory}>) => S;
