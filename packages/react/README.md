# @nanostate/react

React bindings for nanoState. Experimental alpha; APIs may change. React 19 tested; React 18 peer compatibility declared but not yet independently verified.

## Install

After publication:

```sh
npm install @nanostate/core@alpha @nanostate/react@alpha
```

## Example

```tsx
'use client';

import { govern } from '@nanostate/core';
import { createGovernor, useNanoState } from '@nanostate/react';

const model = govern('Selection', ({ state }) => ({
  selected: state<string | null>('selected', null)
}));

const selection = createGovernor(model);

function Selector() {
  const { selected } = selection.useGovernor();
  const value = useNanoState(selected);

  return (
    <button onClick={() => void selected.set('A', { silent: true })}>
      {value ?? 'Choose A'}
    </button>
  );
}

export default selection.withGovernor(Selector);
```

Alternatively, wrap descendants with selection.Provider. Each mounted provider owns one isolated Governor instance. useNanoState subscribes to the given StatePort and reads published snapshots. React controls rendering and batching.

Define Governors outside components and keep declarations pure. Initial values must be deterministic across server and client, and snapshots must be immutable. Strict Mode replay and basic SSR/hydration are covered by React 19 tests; prolonged effect disconnection and real Next.js integration remain to be validated. Do not use the adapter in Server Components; mark consuming boundaries as client components.

ES modules and TypeScript declarations included. MIT.
