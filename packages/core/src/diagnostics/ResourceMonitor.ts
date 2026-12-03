import type { ResourceOptions, Trace } from '../contracts/index.js';

interface ResourceConfig {
  recommendedIterations: number;
  recommendedSignals: number;
  continuousExecutionMs: number;
  retainHistory: boolean;
  historyLimit: number;
  maxIterations: number;
  maxSignals: number;
  maxPending: number;
  warnings: boolean;
}

export class ResourceMonitor {
  readonly #name: string;
  readonly #config: ResourceConfig;
  readonly #history: Trace[] = [];
  #cursor = 0;

  constructor(name: string, options: ResourceOptions) {
    this.#name = name;
    this.#config = Object.freeze({
      recommendedIterations: options.recommendedIterations ?? 10,
      recommendedSignals: options.recommendedSignals ?? 100,
      continuousExecutionMs: options.continuousExecutionMs ?? 16,
      retainHistory: options.retainHistory ?? false,
      historyLimit: options.historyLimit ?? 100,
      maxIterations: options.maxIterations ?? Number.MAX_SAFE_INTEGER,
      maxSignals: options.maxSignals ?? Number.MAX_SAFE_INTEGER,
      maxPending: options.maxPending ?? 100,
      warnings: options.warnings ?? true
    });
    const limits = [
      this.#config.recommendedIterations,
      this.#config.recommendedSignals,
      this.#config.historyLimit,
      this.#config.maxIterations,
      this.#config.maxSignals,
      this.#config.maxPending
    ];
    for (const value of limits) {
      if (!Number.isSafeInteger(value) || value < 1) {
        throw new RangeError('Invalid resource limit');
      }
    }
    const timeLimit = this.#config.continuousExecutionMs;
    if (!Number.isFinite(timeLimit) || timeLimit <= 0) {
      throw new RangeError('Invalid time limit');
    }
    Object.freeze(this);
  }

  readonly historyLimit = () => this.#config.historyLimit;

  // Los límites máximos rechazan el plan antes de cambiar el estado.
  readonly validateLimits = (repeat: number, signals: number) => {
    if (repeat > this.#config.maxIterations) {
      throw new RangeError('Iteration limit exceeded');
    }
    if (repeat * signals > this.#config.maxSignals) {
      throw new RangeError('Signal limit exceeded');
    }
  };

  readonly canQueue = (pending: number) => {
    return pending < this.#config.maxPending;
  };

  readonly #warn = (message: string) => {
    if (!this.#config.warnings) {
      return;
    }
    try {
      console.warn('[nanoState:ResourceMonitor] ' + this.#name + ': ' + message);
    } catch {
      // Un fallo de diagnóstico no debe detener la ejecución.
    }
  };

  readonly checkPlan = (repeat: number, signals: number) => {
    const plannedSignals = repeat * signals;
    const tooManyRounds = repeat > this.#config.recommendedIterations;
    const tooManySignals = plannedSignals > this.#config.recommendedSignals;
    if (tooManyRounds || tooManySignals) {
      this.#warn('High propagation workload: ' + repeat + ' iterations, ' + plannedSignals + ' planned signals. Repeated effects may increase memory use and reduce UI responsiveness. Recommended iterations: ' + this.#config.recommendedIterations + '. Consider smaller batches or yieldEvery.');
    }
  };

  readonly checkTime = (elapsed: number) => {
    if (elapsed <= this.#config.continuousExecutionMs) {
      return false;
    }
    this.#warn('Long elapsed interval (' + Math.round(elapsed) + ' ms). This includes asynchronous waiting, not measured CPU time. Consider yielding to the host.');
    return true;
  };

  readonly record = (chainId: string, durationMs: number, active: number, pending: number) => {
    if (!this.#config.retainHistory) {
      return;
    }
    this.#history[this.#cursor] = Object.freeze({chainId, durationMs, active, pending});
    // Al llenar el buffer, volver al inicio y reemplazar la traza antigua.
    this.#cursor += 1;
    if (this.#cursor === this.#config.historyLimit) {
      this.#cursor = 0;
    }
  };

  readonly clear = () => {
    this.#history.length = 0;
    this.#cursor = 0;
  };

  readonly snapshot = (): readonly Trace[] => {
    if (this.#history.length < this.#config.historyLimit) {
      return Object.freeze([...this.#history]);
    }
    // Orden cronológico: desde la entrada más antigua a la más nueva.
    const oldest = this.#history.slice(this.#cursor);
    const newest = this.#history.slice(0, this.#cursor);
    return Object.freeze([...oldest, ...newest]);
  };
}
