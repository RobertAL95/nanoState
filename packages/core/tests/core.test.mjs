import { test } from 'node:test';
import assert from 'node:assert/strict';
import { govern } from '../dist/index.js';

const createFixture = (effect = () => {}) => {
  const calls = [];

  const definition = govern('Test', ({ state }) => {
    const count = state('count', 0);

    for (let index = 0; index < 4; index++) {
      count.signal(index, String(index), async (context) => {
        await effect(context);
        calls.push(index);
      });
    }

    return { count };
  });

  return { definition, calls };
};

test('ordered limit, notification, no-op and silent', async () => {
  const { definition, calls } = createFixture();
  const instance = definition.instantiate();
  const count = instance.states.count;

  let notifications = 0;
  const unsubscribe = count.subscribe(() => notifications++);

  const result = await count.set(1, { until: 2 });
  assert.equal(result.status, 'completed');
  assert.deepEqual(calls, [0, 1, 2]);
  assert.equal(notifications, 1);

  const unchanged = await count.set(1, { all: true });
  assert.equal(unchanged.status, 'unchanged');

  const silent = await count.set(2, { silent: true });
  assert.equal(silent.status, 'silent');
  assert.equal(notifications, 2);

  unsubscribe();

  await assert.rejects(count.set(3, { until: 4 }));
  assert.equal(count.getSnapshot(), 2);
});

test('failure stops chain', async () => {
  const { definition, calls } = createFixture((context) => {
    if (context.index === 1) {
      throw new Error('failure');
    }
  });

  const instance = definition.instantiate();
  const result = await instance.states.count.set(1, { all: true });

  assert.equal(result.status, 'failed');
  assert.deepEqual(calls, [0]);
});

test('instance isolation, frozen facade and closed registration', async () => {
  const { definition } = createFixture();
  const first = definition.instantiate();
  const second = definition.instantiate();

  await first.states.count.set(1, { all: true });
  assert.equal(second.states.count.getSnapshot(), 0);
  assert.ok(Object.isFrozen(first.states.count));

  assert.throws(() => first.states.count.signal(4, 'extra', () => {}));

  first.dispose();
  await assert.rejects(first.states.count.set(2, { all: true }));
});

test('latest wins cooperatively', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const { definition } = createFixture(async (context) => {
    if (context.value === 1) {
      await gate;
    }
  });

  const instance = definition.instantiate();
  const count = instance.states.count;

  const first = count.set(1, { all: true });
  const second = count.set(2, { until: 0 });

  release();

  assert.equal((await first).status, 'cancelled');
  assert.equal((await second).status, 'completed');
});

test('propagation must be explicit, even from JavaScript', async () => {
  const { definition, calls } = createFixture();
  const { count } = definition.instantiate().states;
  let notifications = 0;
  count.subscribe(() => notifications++);

  const invalidOptions = [
    undefined, null, {}, { silent: false }, { all: false },
    { all: true, until: 0 }, { silent: true, all: true },
    { silent: true, until: 0 }, { until: undefined },
    { until: -1 }, { until: 1.5 }, { until: 4 }, { until: '0' },
    { all: true, extra: true }
  ];

  await assert.rejects(count.set(1), TypeError);
  for (const options of invalidOptions) {
    await assert.rejects(count.set(1, options));
  }

  assert.equal(count.getSnapshot(), 0);
  assert.equal(notifications, 0);
  assert.deepEqual(calls, []);

  const result = await count.set(1, { all: true });
  assert.deepEqual(result.executed, [0, 1, 2, 3]);
  assert.deepEqual(calls, [0, 1, 2, 3]);
});

test('another state propagates only when explicitly requested', async () => {
  const calls = [];
  const governor = govern('Explicit', ({ state }) => {
    const source = state('source', 0);
    const target = state('target', 0);
    target.signal(0, 'targetEffect', () => { calls.push('target'); });
    source.signal(0, 'updateTarget', async (context) => {
      await target.set(context.value, { silent: true });
    });
    source.signal(1, 'propagateTarget', async (context) => {
      await target.set(context.value + 1, { until: 0 });
    });
    return { source, target };
  });

  const { source, target } = governor.instantiate().states;
  await source.set(1, { until: 0 });
  assert.equal(target.getSnapshot(), 1);
  assert.deepEqual(calls, []);
  await source.set(2, { all: true });
  assert.equal(target.getSnapshot(), 3);
  assert.deepEqual(calls, ['target']);
});

test('states without signals accept explicit silent or all only', async () => {
  const governor = govern('Empty', ({ state }) => ({ count: state('count', 0) }));
  const { count } = governor.instantiate().states;
  await assert.rejects(count.set(1, { until: 0 }));
  assert.equal((await count.set(1, { silent: true })).status, 'silent');
  assert.deepEqual((await count.set(2, { all: true })).executed, []);
});

test('repeat restarts at zero and continuation runs after final round', async () => {
  const calls = [];
  const other = govern('Other', ({state}) => ({done: state('done', false)})).instantiate();
  const instance = govern('Repeat', ({state}) => {
    const count = state('count', 0);
    count.signal(0, 'first', context => {
      calls.push([context.iteration, context.index, context.isLastIteration]);
    });
    count.signal(1, 'second', context => {
      calls.push([context.iteration, context.index, context.isLastIteration]);
    });
    return {count};
  }).instantiate();
  const result = await instance.states.count.set(1, {
    all: true, repeat: 3, blocking: true, yieldEvery: 1,
    onComplete: async () => { await other.states.done.set(true, {silent: true}); }
  });
  assert.equal(result.status, 'completed');
  assert.equal(result.completedIterations, 3);
  assert.deepEqual(calls, [[1,0,false],[1,1,false],[2,0,false],[2,1,false],[3,0,true],[3,1,true]]);
  assert.equal(other.states.done.getSnapshot(), true);
});

test('exclusive rounds queue external writes but permit explicit context transitions', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const instance = govern('Blocking', ({state}) => {
    const source = state('source', 0);
    const target = state('target', 0);
    const external = state('external', 0);
    source.signal(0, 'update', async context => {
      if (context.iteration === 1) await gate;
      await context.set(target, context.iteration, {silent: true});
    });
    return {source, target, external};
  }).instantiate();
  const {source, target, external} = instance.states;
  const first = source.set(1, {all: true, repeat: 3, blocking: true});
  const waiting = external.set(1, {silent: true});
  assert.equal(external.getSnapshot(), 0);
  release();
  assert.equal((await first).completedIterations, 3);
  await waiting;
  assert.equal(target.getSnapshot(), 3);
  assert.equal(external.getSnapshot(), 1);
});

test('failure stops repetitions and skips continuation', async () => {
  let continued = false;
  const instance = govern('Failure', ({state}) => {
    const count = state('count', 0);
    count.signal(0, 'fail', context => {
      if (context.iteration === 2) throw new Error('stop');
    });
    return {count};
  }).instantiate();
  const result = await instance.states.count.set(1, {
    all: true, repeat: 5, blocking: true, onComplete: () => { continued = true; }
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.completedIterations, 1);
  assert.equal(continued, false);
});

test('diagnostics and execution history have bounded storage', async () => {
  const instance = govern('Resources', ({state}) => {
    const count = state('count', 0);
    count.signal(0, 'effect', () => {});
    return {count};
  }, {retainHistory: true, historyLimit: 2, warnings: false}).instantiate();
  const count = instance.states.count;
  const result = await count.set(1, {all: true, repeat: 5});
  assert.equal(result.executedCount, 5);
  assert.equal(result.executed.length, 2);
  assert.equal(result.historyTruncated, true);
  await count.set(2, {all: true});
  await count.set(3, {all: true});
  assert.equal(instance.diagnostics().length, 2);
  assert.deepEqual(instance.diagnostics().map(trace => trace.chainId), ['2','3']);
  await assert.rejects(count.set(4, {all: true, repeat: 0}));
  assert.equal(count.getSnapshot(), 3);
});

test('recursive context transitions are rejected', async () => {
  const instance = govern('Cycle', ({state}) => {
    const a = state('a', 0);
    a.signal(0, 'cycle', async context => {
      await context.set(a, 2, {all: true});
    });
    return {a};
  }).instantiate();
  const result = await instance.states.a.set(1, {all: true, blocking: true});
  assert.equal(result.status, 'failed');
  assert.match(result.error.message, /Circular/);
});

test('history is opt-in and disposal clears retained history', async () => {
  const definition = ({ state }) => ({ count: state('count', 0) });
  const normal = govern('Normal', definition).instantiate();
  await normal.states.count.set(1, {silent: true});
  assert.deepEqual(normal.diagnostics(), []);

  const retained = govern('Retained', definition, {retainHistory: true}).instantiate();
  await retained.states.count.set(1, {silent: true});
  assert.equal(retained.diagnostics().length, 1);
  retained.dispose();
  retained.dispose();
  assert.deepEqual(retained.diagnostics(), []);
  assert.throws(() => retained.states.count.getSnapshot(), /disposed/);
  assert.throws(() => retained.states.count.getServerSnapshot(), /disposed/);
});

test('declared hard limits reject before mutation', async () => {
  const instance = govern('Limits', ({state}) => {
    const count = state('count', 0);
    count.signal(0, 'first', () => {});
    count.signal(1, 'second', () => {});
    return {count};
  }, {maxIterations: 3, maxSignals: 4}).instantiate();
  const count = instance.states.count;
  await assert.rejects(count.set(1, {all: true, repeat: 4}), /Iteration limit/);
  await assert.rejects(count.set(1, {all: true, repeat: 3}), /Signal limit/);
  assert.equal(count.getSnapshot(), 0);
  assert.equal((await count.set(1, {all: true, repeat: 2})).executedCount, 4);
});

test('dispose rejects queued writes and cancels active chains', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const instance = govern('Dispose', ({state}) => {
    const count = state('count', 0);
    count.signal(0, 'wait', async () => { await gate; });
    return {count};
  }, {retainHistory: true, maxPending: 1}).instantiate();
  const count = instance.states.count;
  const active = count.set(1, {all: true, blocking: true});
  const queued = count.set(2, {silent: true});
  const queuedRejected = assert.rejects(queued, /Governor disposed/);
  await assert.rejects(count.set(3, {silent: true}), /Pending operation limit/);
  instance.dispose();
  await queuedRejected;
  release();
  assert.equal((await active).status, 'cancelled');
  assert.deepEqual(instance.diagnostics(), []);
});

test('recommended limits warn without interrupting execution', async () => {
  const messages = [];
  const originalWarn = console.warn;
  console.warn = message => { messages.push(message); };
  try {
    const instance = govern('Warning', ({state}) => {
      const count = state('count', 0);
      count.signal(0, 'effect', () => {});
      return {count};
    }, {recommendedIterations: 1}).instantiate();
    const result = await instance.states.count.set(1, {all: true, repeat: 2});
    assert.equal(result.status, 'completed');
    assert.ok(messages.some(message => message.includes('memory use')));
    assert.deepEqual(instance.diagnostics(), []);
  } finally {
    console.warn = originalWarn;
  }
});
