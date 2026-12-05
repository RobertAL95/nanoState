// Los tipos describen qué datos recibe y devuelve cada parte del motor.
// T representa el tipo del valor de un estado: number, string, etc.
export type Listener = () => void;
export type SignalIndex = number | `${number}.${number}`;

export interface SignalOptions {
  readonly end?: true;
}

export interface PriorityConflict {
  readonly state: string;
  readonly candidates: readonly { readonly signal: number; readonly value: unknown }[];
}

export interface ParallelOptions {
  readonly Priority?: (conflict: PriorityConflict) => unknown;
}

// Datos temporales de una ejecución; nunca se guardan en el Governor.
export interface PendingValue {
  readonly name: string;
  readonly value: unknown;
  readonly revision: number;
  readonly currentRevision: () => number;
  readonly commit: (value: unknown) => () => void;
}

export interface ExecutionScope {
  readonly pending: Map<object, PendingValue>;
  readonly parent?: ExecutionScope;
  signal?: AbortSignal;
  readonly parallel?: boolean;
  readonly claim?: (port: object, name: string) => void;
}


// Elegir exactamente una modalidad de propagación.
export interface IterationOptions {
  readonly repeat?: number;
  readonly blocking?: boolean;
  readonly yieldEvery?: number;
  readonly onComplete?: () => void | Promise<void>;
}

// Datos de diagnóstico que puede consultar el consumidor de nanoState.
export interface Trace {
  readonly chainId: string;
  readonly durationMs: number;
  readonly active: number;
  readonly pending: number;
}

export interface GovernorInstance<S extends object> {
  readonly name: string;
  readonly states: Readonly<S>;
  readonly dispose: () => void;
  readonly diagnostics: () => readonly Trace[];
}

export interface ResourceOptions {
  readonly recommendedIterations?: number;
  readonly recommendedSignals?: number;
  readonly continuousExecutionMs?: number;
  readonly retainHistory?: boolean;
  readonly historyLimit?: number;
  readonly maxIterations?: number;
  readonly maxSignals?: number;
  readonly maxPending?: number;
  readonly warnings?: boolean;
}

// Cada modalidad excluye las otras dos.
// "never" significa que esa propiedad no se puede utilizar aquí.
interface UntilOptions extends IterationOptions {
  readonly until: number;
  readonly silent?: never;
  readonly all?: never;
}

interface AllOptions extends IterationOptions {
  readonly all: true;
  readonly silent?: never;
  readonly until?: never;
}

interface SilentOptions {
  readonly silent: true;
  readonly until?: never;
  readonly all?: never;
  readonly repeat?: never;
  readonly blocking?: never;
  readonly yieldEvery?: never;
  readonly onComplete?: never;
}

export type SetOptions = UntilOptions | AllOptions | SilentOptions;

// Plan interno: las opciones ya fueron verificadas por el dispatcher.
export interface PropagationPlan {
  limit: number;
  repeat: number;
  blocking: boolean;
  silent: boolean;
  yieldEvery: number;
  onComplete?: () => void | Promise<void>;
}

// V permite actualizar un estado de cualquier tipo sin perder su tipado.
export type SetState = <V>(
  state: StatePort<V>,
  value: V,
  options: SetOptions
) => Promise<ExecutionResult>;

export type ChainStatus =
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'unchanged'
  | 'silent';

export interface ExecutionResult {
  readonly status: ChainStatus;
  readonly version: number;
  readonly executed: readonly SignalIndex[];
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
  readonly index: SignalIndex;
  readonly iteration: number;
  readonly totalIterations: number;
  readonly isLastIteration: boolean;
  readonly set: SetState;
  readonly read: <V>(state: StatePort<V>) => V;
  readonly emit: (...states: Pick<StatePort<unknown>, 'getSnapshot' | 'subscribe'>[]) => void;
  readonly isCurrent: () => boolean;
}

// Un efecto puede terminar inmediatamente o devolver una promesa.
export type Effect<T> = (context: EffectContext<T>) => void | Promise<void>;

export interface StatePort<T> {
  readonly getSnapshot: () => T;
  readonly getServerSnapshot: () => T;
  readonly subscribe: (listener: Listener) => () => void;
  readonly set: (value: T, options: SetOptions) => Promise<ExecutionResult>;
  readonly signal: (index: SignalIndex, name: string, effect: Effect<T>, options?: SignalOptions) => void;
  readonly parallel: (indices: readonly number[], options?: ParallelOptions) => void;
}

export type StateFactory = <T>(name: string, initial: T) => StatePort<T>;

export interface GovernorTools {
  readonly state: StateFactory;
}

// S conserva los nombres y tipos de los estados devueltos por el usuario.
export type GovernorDefinition<S extends object> = (tools: GovernorTools) => S;
