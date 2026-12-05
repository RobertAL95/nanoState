import type { ExecutionScope, ParallelOptions, PendingValue } from '../contracts/index.js';

// Solo coordina un bloque explícito; no crea hilos ni conserva resultados.
export class Parallel {
  readonly #indices: readonly number[];
  readonly #priority: ParallelOptions['Priority'];

  constructor(indices: readonly number[], options: ParallelOptions = {}) {
    if (!Array.isArray(indices) || indices.length < 2 ||
        indices.some((index, offset) => !Number.isSafeInteger(index) || index < 0 ||
          (offset > 0 && index !== indices[offset - 1]! + 1))) {
      throw new Error('Parallel requires consecutive signal indices');
    }
    if (options.Priority !== undefined && typeof options.Priority !== 'function') {
      throw new TypeError('Priority must be a function');
    }
    this.#indices = Object.freeze([...indices]);
    this.#priority = options.Priority;
    Object.freeze(this);
  }

  readonly indices = () => this.#indices;

  readonly run = async (parent: ExecutionScope, execute: (index: number, scope: ExecutionScope) => Promise<void>, signal: AbortSignal) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    const owners = new Map<object, number>();
    let failed = false;
    let failure: unknown;
    const branches = this.#indices.map(index => ({
      index,
      scope: {
        pending: new Map<object, PendingValue>(), parent, signal: controller.signal, parallel: true,
        claim: (port: object, name: string) => {
          const owner = owners.get(port);
          if (!this.#priority && owner !== undefined && owner !== index) {
            const error = new Error('Parallel write conflict: ' + name);
            if (!failed) { failed = true; failure = error; }
            abort();
            throw error;
          }
          owners.set(port, index);
        }
      }
    }));
    try {
      await Promise.allSettled(branches.map(async ({index, scope}) => {
        try {
          if (!controller.signal.aborted) await execute(index, scope);
        } catch (error) {
          if (!failed) { failed = true; failure = error; }
          abort();
        }
      }));
      if (failed) throw failure;
      if (controller.signal.aborted) return;

      // Se combinan por índice declarado, no por tiempo de resolución.
      const writes = new Map<object, { index: number; entry: PendingValue }[]>();
      for (const {index, scope} of branches) {
        for (const [key, entry] of scope.pending) {
          const candidates = writes.get(key) ?? [];
          candidates.push({index, entry});
          writes.set(key, candidates);
        }
      }
      for (const [key, candidates] of writes) {
        const first = candidates[0]!;
        let entry = first.entry;
        if (candidates.length > 1) {
          if (candidates.some(candidate => candidate.entry.revision !== entry.revision)) {
            throw new Error('Concurrent publication conflict: ' + entry.name);
          }
          if (!this.#priority) throw new Error('Parallel write conflict: ' + entry.name);
          const value = this.#priority(Object.freeze({
            state: entry.name,
            candidates: Object.freeze(candidates.map(candidate => Object.freeze({
              signal: candidate.index, value: candidate.entry.value
            })))
          }));
          entry = { ...entry, value };
        }
        parent.pending.set(key, entry);
      }
    } finally {
      signal.removeEventListener('abort', abort);
      for (const {scope} of branches) scope.pending.clear();
    }
  };
}
