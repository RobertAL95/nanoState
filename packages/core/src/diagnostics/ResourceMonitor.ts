import type { ResourceOptions } from '../contracts/index.js';

interface ResourceConfig {
  recommendedIterations: number;
  recommendedSignals: number;
  continuousExecutionMs: number;
  historyLimit: number;
  warnings: boolean;
}

interface Trace {
  chainId: string;
  durationMs: number;
  active: number;
  pending: number;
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
      historyLimit: options.historyLimit ?? 100,
      warnings: options.warnings ?? true
    });
    const limits = [
      this.#config.recommendedIterations,
      this.#config.recommendedSignals,
      this.#config.historyLimit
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
    this.#history[this.#cursor] = Object.freeze({chainId, durationMs, active, pending});
    // Al llenar el buffer, volver al inicio y reemplazar la traza antigua.
    this.#cursor += 1;
    if (this.#cursor === this.#config.historyLimit) {
      this.#cursor = 0;
    }
  };

  readonly snapshot = () => {
    if (this.#history.length < this.#config.historyLimit) {
      return Object.freeze([...this.#history]);
    }
    // Orden cronológico: desde la entrada más antigua a la más nueva.
    const oldest = this.#history.slice(this.#cursor);
    const newest = this.#history.slice(0, this.#cursor);
    return Object.freeze([...oldest, ...newest]);
  };
}
