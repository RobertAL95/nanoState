// Los tipos describen qué datos recibe y devuelve cada parte del motor.
// T representa el tipo del valor de un estado: number, string, etc.
export type Listener = () => void;

// Elegir exactamente una modalidad de propagación.
export interface IterationOptions {
  readonly repeat?: number;
  readonly blocking?: boolean;
  readonly yieldEvery?: number;
  readonly onComplete?: () => void | Promise<void>;
}

export interface ResourceOptions {
  readonly recommendedIterations?: number;
  readonly recommendedSignals?: number;
  readonly continuousExecutionMs?: number;
  readonly historyLimit?: number;
  readonly warnings?: boolean;
}

export type SetOptions =
  | ({ readonly until: number; readonly silent?: never; readonly all?: never } & IterationOptions)
  | { readonly silent: true; readonly until?: never; readonly all?: never }
  | ({ readonly all: true; readonly until?: never; readonly silent?: never } & IterationOptions);

export type ChainStatus =
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'unchanged'
  | 'silent';

export interface ExecutionResult {
  readonly status: ChainStatus;
  readonly version: number;
  readonly executed: readonly number[];
  readonly error?: unknown;
  readonly completedIterations?: number;
  readonly executedCount?: number;
  readonly historyTruncated?: boolean;
}

export interface EffectContext<T> {
  readonly previous: T;
  readonly value: T;
  readonly chainId: string;
  readonly version: number;
  readonly signal: AbortSignal;
  readonly index: number;
  readonly iteration: number;
  readonly totalIterations: number;
  readonly isLastIteration: boolean;
  readonly set: <V>(state: StatePort<V>, value: V, options: SetOptions) => Promise<ExecutionResult>;
  readonly isCurrent: () => boolean;
}

// Un efecto puede terminar inmediatamente o devolver una promesa.
export type Effect<T> = (context: EffectContext<T>) => void | Promise<void>;

export interface StatePort<T> {
  readonly getSnapshot: () => T;
  readonly getServerSnapshot: () => T;
  readonly subscribe: (listener: Listener) => () => void;
  readonly set: (value: T, options: SetOptions) => Promise<ExecutionResult>;
  readonly signal: (index: number, name: string, effect: Effect<T>) => void;
}

export type StateFactory = <T>(name: string, initial: T) => StatePort<T>;

export interface GovernorTools {
  readonly state: StateFactory;
}

// S conserva los nombres y tipos de los estados devueltos por el usuario.
export type GovernorDefinition<S extends object> = (tools: GovernorTools) => S;
