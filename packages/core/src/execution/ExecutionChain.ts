import type { ExecutionResult, ChainStatus, SignalIndex } from '../contracts/index.js';

export class ExecutionChain {
  readonly #controller = new AbortController();
  readonly #executed: SignalIndex[] = [];
  readonly #historyLimit: number;
  #executedCount = 0;
  #completedIterations = 0;
  readonly #id: string;
  readonly #version: number;
  readonly #limit: number;

  constructor(id: string, version: number, limit: number, historyLimit = 100) {
    this.#id = id;
    this.#version = version;
    this.#limit = limit;
    this.#historyLimit = historyLimit;

    Object.freeze(this);
  }

  readonly id = () => this.#id;
  readonly version = () => this.#version;
  readonly limit = () => this.#limit;
  readonly signal = () => this.#controller.signal;

  readonly cancel = () => {
    this.#controller.abort();
  };

  readonly record = (index: SignalIndex) => {
    this.#executedCount += 1;
    if (this.#executed.length < this.#historyLimit) {
      this.#executed.push(index);
    }
  };

  readonly completeIteration = () => {
    this.#completedIterations += 1;
  };

  // El resultado contiene su propia copia; la cadena no necesita retenerla.
  readonly release = () => {
    this.#executed.length = 0;
  };

  readonly result = (status: ChainStatus, error?: unknown): ExecutionResult => {
    // Devolver una copia para proteger el registro interno.
    const executed = Object.freeze([...this.#executed]);

    if (status === 'failed') {
      return Object.freeze({
        status,
        version: this.#version,
        executed,
        completedIterations: this.#completedIterations,
        executedCount: this.#executedCount,
        historyTruncated: this.#executedCount > executed.length,
        error
      });
    }

    return Object.freeze({
      status,
      version: this.#version,
      executed,
      completedIterations: this.#completedIterations,
      executedCount: this.#executedCount,
      historyTruncated: this.#executedCount > executed.length
    });
  };
}
