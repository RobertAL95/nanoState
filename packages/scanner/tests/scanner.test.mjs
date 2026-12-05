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

test('manifest v2 preserves internal indices, end, emission order and Parallel Priority', () => {
  const result = scanSources([{file:'nested.ts', text:`
    import {govern} from '@nanostate/core';
    govern('Nested', ({state}) => {
      const x = state('x', 0);
      const a = state('a', 0);
      const b = state('b', 0);
      x.signal(0, 'parent', ctx => {ctx.emit(b,a); ctx.emit();});
      x.signal('0.0', 'prepare', async ctx => {await ctx.set(a, 1, {silent:true});});
      x.signal('0.1', 'finish', ctx => {}, {end:true});
      x.signal(1, 'first', ctx => {});
      x.signal(2, 'second', ctx => {});
      x.parallel([1,2], {Priority: ({candidates}) => candidates[0].value});
      return {x,a,b};
    });
  `}]);
  assert.equal(result.version, 2);
  assert.equal(result.publication, 'on-success');
  const [x,a,b] = result.governors[0].states;
  assert.deepEqual(x.signals.map(s => s.index), [0,'0.0','0.1',1,2]);
  assert.equal(x.signals[1].parentIndex, 0);
  assert.equal(x.signals[2].end, true);
  assert.deepEqual(x.signals[0].emissions[0].targets.map(t => t.stateId), [b.id,a.id]);
  assert.equal(x.signals[0].emissions[1].mode, 'all-pending');
  assert.deepEqual(x.parallel[0].signalIds, [x.signals[3].id,x.signals[4].id]);
  assert.equal(x.parallel[0].conflictPolicy, 'priority');
  assert.equal(x.parallel[0].resolution, 'resolved');
  assert.deepEqual(result.diagnostics, []);
});

test('unknown indices, end, emission destinations and Priority stay dynamic', () => {
  const result = scanSources([{file:'dynamic.ts', text:`
    import {govern} from '@nanostate/core';
    govern('Dynamic', ({state}) => {
      const x = state('x', 0);
      x.signal(0, 'parent', ctx => ctx.emit(getTarget()));
      x.signal('0.0', 'internal', () => {}, getOptions());
      x.signal(getIndex(), 'unknown', () => {});
      x.parallel([0,getIndex()], {Priority: getResolver()});
      return {x};
    });
  `}]);
  const x = result.governors[0].states[0];
  assert.equal(x.signals[0].emissions[0].resolution, 'dynamic');
  assert.equal(x.signals[0].emissions[0].targets[0].stateId, null);
  assert.equal(x.signals[1].end, null);
  assert.equal(x.signals[2].index, null);
  assert.equal(x.parallel[0].conflictPolicy, 'dynamic');
  assert.equal(x.parallel[0].resolution, 'dynamic');
  assert.ok(result.diagnostics.some(d => d.code === 'DYNAMIC_EMISSION'));
});

test('invalid literal hierarchy and overlapping groups produce diagnostics', () => {
  const result = scanSources([{file:'invalid.ts', text:`
    import {govern} from '@nanostate/core';
    govern('Invalid', ({state}) => {
      const x = state('x', 0);
      x.signal(0, 'parent', () => {});
      x.signal('0.0', 'end', () => {}, {end:true});
      x.signal('0.1', 'afterEnd', () => {});
      x.signal(1, 'first', () => {});
      x.signal(2, 'second', () => {});
      x.parallel([0,1]);
      x.parallel([1,2]);
      return {x};
    });
  `}]);
  const x = result.governors[0].states[0];
  assert.equal(x.parallel[0].conflictPolicy, 'strict');
  assert.equal(x.parallel[1].resolution, 'dynamic');
  assert.ok(result.diagnostics.some(d => d.code === 'INVALID_INTERNAL_ORDER'));
  assert.ok(result.diagnostics.some(d => d.code === 'MISSING_END'));
  assert.ok(result.diagnostics.some(d => d.code === 'INVALID_PARALLEL_MEMBERS'));
});

test('unrelated emit and parallel methods are not interpreted as nanoState', () => {
  const result = scanSources([{file:'other.ts', text:`
    import {govern} from '@nanostate/core';
    govern('Test', ({state}) => {
      const x = state('x', 0);
      x.signal(0, 'effect', ctx => { other.emit(x); });
      other.parallel([0,1]);
      return {x};
    });
  `}]);
  const x = result.governors[0].states[0];
  assert.deepEqual(x.signals[0].emissions, []);
  assert.deepEqual(x.parallel, []);
});
