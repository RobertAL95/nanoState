import type { ExecutionResult, ChainStatus } from '../contracts/index.js';

export class ExecutionChain {
  readonly #controller = new AbortController();
  readonly #executed: number[] = [];
  readonly #id: string;
  readonly #version: number;
  readonly #limit: number;

  constructor(id: string, version: number, limit: number) {
    this.#id = id;
    this.#version = version;
    this.#limit = limit;

    Object.freeze(this);
  }

  readonly id = () => this.#id;
  readonly version = () => this.#version;
  readonly limit = () => this.#limit;
  readonly signal = () => this.#controller.signal;

  readonly cancel = () => {
    this.#controller.abort();
  };

  readonly record = (index: number) => {
    this.#executed.push(index);
  };

  readonly result = (status: ChainStatus, error?: unknown): ExecutionResult => {
    // Devolver una copia para proteger el registro interno.
    const executed = Object.freeze([...this.#executed]);

    if (status === 'failed') {
      return Object.freeze({
        status,
        version: this.#version,
        executed,
        error
      });
    }

    return Object.freeze({
      status,
      version: this.#version,
      executed
    });
  };
}
