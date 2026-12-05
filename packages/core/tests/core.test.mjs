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
      await context.set(target, context.value, { silent: true });
    });
    source.signal(1, 'propagateTarget', async (context) => {
      await context.set(target, context.value + 1, { until: 0 });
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

test('internal signals run from zero through end before their parent', async () => {
  const order = [];
  const instance = govern('Nested', ({state}) => {
    const x = state('x', 0);
    x.signal(0, 'parent', () => {order.push(0);});
    x.signal('0.0', 'first', () => {order.push('0.0');});
    x.signal('0.1', 'last', () => {order.push('0.1');}, {end:true});
    x.signal(1, 'next', () => {order.push(1);});
    return {x};
  }).instantiate();
  const result = await instance.states.x.set(1, {all:true});
  assert.equal(result.status, 'completed');
  assert.deepEqual(order, ['0.0','0.1',0,1]);
  assert.deepEqual(result.executed, order);
});

test('internal declarations require end and reject nesting beyond one level', () => {
  const define = (indices) => govern('Invalid', ({state}) => {
    const x = state('x', 0);
    x.signal(0, 'parent', () => {});
    for (const [index, options] of indices) x.signal(index, 'child', () => {}, options);
    return {x};
  });
  assert.throws(() => define([['0.0', {}]]).instantiate(), /requires end/);
  assert.throws(() => define([['0.0', {end:true}], ['0.1', {end:true}]]).instantiate(), /already ended/);
  assert.throws(() => define([['0.0.0', {end:true}]]).instantiate(), /Invalid internal/);
});

test('snapshots stay private until ordered emission or successful completion', async () => {
  const events = [];
  const instance = govern('Emit', ({state}) => {
    const root = state('root', 0);
    const a = state('a', 0);
    const b = state('b', 0);
    root.signal(0, 'prepare', async context => {
      await context.set(a, 1, {silent:true});
      await context.set(b, 2, {silent:true});
      assert.equal(a.getSnapshot(), 0);
      assert.equal(context.read(a), 1);
      context.emit(b, a);
      assert.equal(a.getSnapshot(), 1);
      await context.set(a, 3, {silent:true});
    });
    root.signal(1, 'finish', () => {events.push('finish');});
    return {root,a,b};
  }).instantiate();
  const {root,a,b} = instance.states;
  for (const [name, port] of Object.entries(instance.states)) {
    port.subscribe(() => events.push(name + ':' + port.getSnapshot()));
  }
  assert.equal((await root.set(1, {all:true})).status, 'completed');
  assert.deepEqual(events, ['b:2','a:1','finish','root:1','a:3']);
});

test('failure discards unpublished changes but preserves explicit emissions', async () => {
  const instance = govern('Failure', ({state}) => {
    const root = state('root', 0);
    const a = state('a', 0);
    root.signal(0, 'first', async context => {
      await context.set(a, 1, {silent:true});
      context.emit(a);
      await context.set(a, 2, {silent:true});
    });
    root.signal(1, 'fail', () => {throw new Error('stop');});
    return {root,a};
  }).instantiate();
  const {root,a} = instance.states;
  assert.equal((await root.set(1, {all:true})).status, 'failed');
  assert.equal(root.getSnapshot(), 0);
  assert.equal(a.getSnapshot(), 1);
});

test('parallel group waits for all signals and rejects partial propagation', async () => {
  let release;
  const gate = new Promise(resolve => {release = resolve;});
  const order = [];
  const instance = govern('Parallel', ({state}) => {
    const x = state('x', 0);
    x.signal(0, 'a', async () => {order.push('a'); await gate; order.push('a done');});
    x.signal(1, 'b', () => {order.push('b'); release();});
    x.signal(2, 'c', () => {order.push('c');});
    x.parallel([0,1]);
    return {x};
  }).instantiate();
  const x = instance.states.x;
  await assert.rejects(x.set(1, {until:0}), /Cannot split/);
  assert.equal((await x.set(1, {all:true})).status, 'completed');
  assert.deepEqual(order, ['a','b','a done','c']);
});

test('parallel conflict is strict unless Priority resolves ordered candidates', async () => {
  const create = options => govern('Priority', ({state}) => {
    const x = state('x', 0);
    const target = state('target', 0);
    x.signal(0, 'first', async context => {await context.set(target, 10, {silent:true});});
    x.signal(1, 'second', async context => {await context.set(target, 20, {silent:true});});
    x.parallel([0,1], options);
    return {x,target};
  }).instantiate();
  const strict = create({});
  assert.equal((await strict.states.x.set(1, {all:true})).status, 'failed');
  assert.equal(strict.states.target.getSnapshot(), 0);
  const custom = create({Priority: ({state,candidates}) => {
    assert.equal(state, 'target');
    assert.deepEqual(candidates.map(c => c.signal), [0,1]);
    return candidates[0].value + candidates[1].value;
  }});
  assert.equal((await custom.states.x.set(1, {all:true})).status, 'completed');
  assert.equal(custom.states.target.getSnapshot(), 30);
});

test('parallel failure aborts siblings and does not continue', async () => {
  let aborted = false;
  let continued = false;
  const instance = govern('Parallel failure', ({state}) => {
    const x = state('x', 0);
    x.signal(0, 'wait', context => new Promise(resolve => {
      context.signal.addEventListener('abort', () => {aborted = true; resolve();}, {once:true});
    }));
    x.signal(1, 'fail', () => {throw new Error('stop');});
    x.signal(2, 'next', () => {continued = true;});
    x.parallel([0,1]);
    return {x};
  }).instantiate();
  assert.equal((await instance.states.x.set(1, {all:true})).status, 'failed');
  assert.equal(aborted, true);
  assert.equal(continued, false);
  assert.equal(instance.states.x.getSnapshot(), 0);
});

test('resource limits include internal signals', async () => {
  const instance = govern('Limit', ({state}) => {
    const x = state('x', 0);
    x.signal(0, 'parent', () => {});
    x.signal('0.0', 'child', () => {}, {end:true});
    return {x};
  }, {maxSignals:1}).instantiate();
  await assert.rejects(instance.states.x.set(1, {all:true}), /Signal limit/);
  assert.equal(instance.states.x.getSnapshot(), 0);
});

test('successful child propagation remains private until the root completes', async () => {
  const events = [];
  const instance = govern('Child', ({state}) => {
    const root = state('root', 0);
    const a = state('a', 0);
    a.signal(0, 'child', context => {assert.equal(context.value, 2);});
    root.signal(0, 'prepare', async context => {
      await context.set(a, 2, {all:true});
      assert.equal(a.getSnapshot(), 0);
      assert.equal(context.read(a), 2);
    });
    root.signal(1, 'done', () => {events.push('done');});
    return {root,a};
  }).instantiate();
  instance.states.a.subscribe(() => events.push('published'));
  assert.equal((await instance.states.root.set(1, {all:true})).status, 'completed');
  assert.deepEqual(events, ['done','published']);
});

test('a failed child cannot be converted into a successful parent by catching its error', async () => {
  let next = false;
  const instance = govern('Child failure', ({state}) => {
    const root = state('root', 0);
    const a = state('a', 0);
    a.signal(0, 'fail', () => {throw new Error('child failed');});
    root.signal(0, 'child', async context => {
      try {await context.set(a, 1, {all:true});} catch {}
    });
    root.signal(1, 'next', () => {next = true;});
    return {root,a};
  }).instantiate();
  assert.equal((await instance.states.root.set(1, {all:true})).status, 'failed');
  assert.equal(next, false);
  assert.equal(instance.states.a.getSnapshot(), 0);
});

test('parallel conflict aborts a sibling before the block can finish', async () => {
  let aborted = false;
  const instance = govern('Strict conflict', ({state}) => {
    const x = state('x', 0);
    const target = state('target', 0);
    x.signal(0, 'first', async context => {
      const wait = new Promise(resolve => context.signal.addEventListener('abort', () => {
        aborted = true; resolve();
      }, {once:true}));
      await context.set(target, 1, {silent:true});
      await wait;
    });
    x.signal(1, 'second', async context => {
      await context.set(target, 2, {silent:true});
    });
    x.parallel([0,1]);
    return {x,target};
  }).instantiate();
  assert.equal((await instance.states.x.set(1, {all:true})).status, 'failed');
  assert.equal(aborted, true);
  assert.equal(instance.states.target.getSnapshot(), 0);
});

test('an emitted state is not published twice if it did not change', async () => {
  let notifications = 0;
  const instance = govern('No duplicate', ({state}) => {
    const root = state('root', 0);
    const target = state('target', 0);
    root.signal(0, 'emit', async context => {
      await context.set(target, 1, {silent:true});
      context.emit(target);
      context.emit(target);
    });
    return {root,target};
  }).instantiate();
  instance.states.target.subscribe(() => notifications++);
  assert.equal((await instance.states.root.set(1, {all:true})).status, 'completed');
  assert.equal(notifications, 1);
});
