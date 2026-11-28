import {test} from 'node:test';
import assert from 'node:assert/strict';
import {govern} from '../dist/index.js';
const fixture = (effect = () => {}) => {
  const calls = [];
  const definition = govern('Test', ({state}) => {
    const count = state('count', 0);
    for (let i=0; i<4; i++) count.signal(i, String(i), async ctx => { await effect(ctx); calls.push(i); });
    return {count};
  });
  return {definition, calls};
};
test('ordered limit, notification, no-op and silent', async () => {
  const {definition,calls} = fixture(); const {states:{count}} = definition.instantiate();
  let notified = 0; const off = count.subscribe(() => notified++);
  assert.equal((await count.set(1,{until:2})).status,'completed');
  assert.deepEqual(calls,[0,1,2]); assert.equal(notified,1);
  assert.equal((await count.set(1)).status,'unchanged');
  assert.equal((await count.set(2,{silent:true})).status,'silent');
  assert.equal(notified,2); off();
  await assert.rejects(count.set(3,{until:4})); assert.equal(count.getSnapshot(),2);
});
test('failure stops chain', async () => {
  const {definition,calls} = fixture(ctx => { if(ctx.index===1) throw Error('failure'); });
  const result = await definition.instantiate().states.count.set(1);
  assert.equal(result.status,'failed'); assert.deepEqual(calls,[0]);
});
test('instance isolation, frozen facade and closed registration', async () => {
  const {definition} = fixture(); const a=definition.instantiate(), b=definition.instantiate();
  await a.states.count.set(1); assert.equal(b.states.count.getSnapshot(),0);
  assert.ok(Object.isFrozen(a.states.count));
  assert.throws(() => a.states.count.signal(4,'extra',()=>{}));
  a.dispose(); await assert.rejects(a.states.count.set(2));
});
test('latest wins cooperatively', async () => {
  let release; const gate = new Promise(resolve => {release=resolve;});
  const {definition} = fixture(async ctx => { if(ctx.value===1) await gate; });
  const {states:{count}} = definition.instantiate();
  const first=count.set(1); const second=count.set(2,{until:0});
  release(); assert.equal((await first).status,'cancelled'); assert.equal((await second).status,'completed');
});
