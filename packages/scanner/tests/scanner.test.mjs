import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanSources } from '../dist/index.js';

const source = `
import { govern } from '@nanostate/core';
throw new Error('Do not execute this file');
const auth = govern('Auth', ({ state }) => {
  /** @nanoState transaction */
  const login = state('login', null);
  /** @nanoState common */
  const loading = state('loading', false);
  login.signal(0, 'start', async context => {
    await context.set(loading, true, { silent: true });
  });
  login.signal(1, 'finish', async () => {
    await loading.set(false, { all: true, repeat: 3, blocking: true, onComplete: async () => {
      await loading.set(true, { silent: true });
    }});
  });
  return { login, loading };
});
`;

test('reads declarations, locations, ordered signals and continuations without execution', () => {
  const result = scanSources([{ file: 'src/auth.ts', text: source }]);
  assert.equal(result.governors.length, 1);
  const [login, loading] = result.governors[0].states;
  assert.equal(login.kind, 'transaction');
  assert.equal(loading.kind, 'common');
  assert.deepEqual(login.signals.map(signal => signal.index), [0, 1]);
  assert.equal(login.signals[0].transitions[0].targetStateId, loading.id);
  assert.equal(login.signals[1].transitions[0].propagation.repeat, 3);
  assert.equal(login.signals[1].transitions[1].phase, 'continuation');
  assert.equal(login.location.file, 'src/auth.ts');
  assert.ok(login.location.line > 0);
  assert.equal(result.externalTransitions.length, 0);
});

test('dynamic values are not invented', () => {
  const result = scanSources([{ file: 'dynamic.ts', text: `
    import { govern as define } from '@nanostate/core';
    define('Dynamic', ({state: make}) => {
      const item = make('item', 0);
      item.signal(0, 'change', () => item.set(1, {until: getLimit(), repeat: getCount()}));
      return {item};
    });
  ` }]);
  const state = result.governors[0].states[0];
  const propagation = state.signals[0].transitions[0].propagation;
  assert.equal(state.kind, 'unclassified');
  assert.equal(propagation.until, null);
  assert.equal(propagation.repeat, null);
  assert.equal(propagation.resolution, 'dynamic');
});

test('unrelated govern functions are ignored', () => {
  assert.equal(scanSources([{ file: 'other.ts', text: 'govern("Other", () => {})' }]).governors.length, 0);
});
