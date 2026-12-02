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
