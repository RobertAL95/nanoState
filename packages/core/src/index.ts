import { Governor } from './governor/Governor.js';
import type { GovernorDefinition, ResourceOptions } from './contracts/index.js';

export type {
  StatePort,
  StateFactory,
  GovernorDefinition,
  SetOptions,
  ExecutionResult,
  EffectContext,
  Effect,
  ResourceOptions,
  IterationOptions
} from './contracts/index.js';

// Esta es la entrada pública. Las clases internas no se exportan aquí.
export const govern = <S extends object>(
  name: string,
  definition: GovernorDefinition<S>,
  resources: ResourceOptions = {}
) => {
  const governor = new Governor(name, definition, resources);

  return Object.freeze({
    instantiate: governor.instantiate
  });
};
