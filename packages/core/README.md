# @nanostate/core

Lightweight TypeScript state and effect orchestration. No runtime dependencies. Experimental alpha; APIs may change.

## Install

After the alpha is published:

```sh
npm install @nanostate/core@alpha
```

## Example

```ts
import { govern } from '@nanostate/core';

const Inventory = govern('Inventory', ({ state }) => {
  const quantity = state('quantity', 0);
  const total = state('total', 0);

  quantity.signal(0, 'calculate', async context => {
    await context.set(total, context.value * 5, { silent: true });
  });

  return { quantity, total };
});

const instance = Inventory.instantiate();
const unsubscribe = instance.states.total.subscribe(() => {
  console.log(instance.states.total.getSnapshot());
});

try {
  await instance.states.quantity.set(3, { all: true });
} finally {
  unsubscribe();
  instance.dispose();
}
```

Use immutable values and pure Governor declarations. Each instance owns its own states and dispatcher. Effects execute in declared order unless explicitly grouped with Parallel. Pending values publish on successful completion or explicit emit; cancellation is cooperative and external effects are not automatically rolled back. Choose exactly one propagation option: silent, all or until.

ES modules and TypeScript declarations are included. See the [repository](https://github.com/RobertAL95/nanoState) for source and tests. MIT.
