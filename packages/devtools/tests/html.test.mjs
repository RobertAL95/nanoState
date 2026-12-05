import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { inspectorHtml, inspectorScript } from '../src/index.js';
test('inspector uses external script and text nodes', () => {
  assert.match(inspectorHtml(), /type="module"/);
  assert.match(inspectorHtml(), /src="\/inspector.js"/);
  assert.match(inspectorScript(), /textContent/);
  assert.doesNotMatch(inspectorScript(), /innerHTML/);
  assert.doesNotThrow(() => new Function(inspectorScript()));
});

test('inspector starts and renders a manifest without browser global collisions', async () => {
  const createElement = () => ({
    children: [],
    textContent: '',
    append(child) { this.children.push(child); },
    replaceChildren() { this.children = []; },
    addEventListener() {},
    setAttribute() {}
  });
  const tree = createElement();
  const detail = createElement();
  const status = createElement();
  const nodes = { tree, detail, status, search: createElement() };
  const location = { file: 'auth.ts', line: 1, column: 1 };
  const manifest = {
    governors: [{
      name: 'AuthGovernor', location,
      states: [{ id: 'login', name: 'login', kind: 'transaction', location, signals: [] }]
    }],
    externalTransitions: [], diagnostics: []
  };
  const globals = {
    document: {
      getElementById: id => nodes[id],
      createElement
    },
    fetch: async () => ({ ok: true, text: async () => JSON.stringify(manifest) }),
    setTimeout: () => {},
    console
  };
  Object.defineProperty(globals, 'location', { value: {}, configurable: false });
  await runInNewContext(inspectorScript(), globals);
  assert.equal(tree.children[0].textContent, 'Governors (1)');
  assert.equal(detail.children[0].textContent, 'AuthGovernor / login');
  assert.match(status.textContent, /Actualizado/);
});

test('graph renders internal END, concurrent branches, Priority and ordered emissions', async () => {
  const {renderGraph} = await import('../src/graph.js');
  const createElement = tag => ({
    tag, children: [], attrs: {}, textContent: '',
    append(child) {this.children.push(child);},
    setAttribute(key,value) {this.attrs[key]=value;},
    addEventListener() {}
  });
  const document = {createElement, createElementNS: (_,tag) => createElement(tag)};
  const parent = createElement('div');
  const signal = (id,index,extra={}) => ({id,index,name:id,transitions:[],emissions:[],...extra});
  const state = {name:'login',kind:'transaction',signals:[
    signal('parent',0,{emissions:[{mode:'selected',phase:'effect',targets:[{name:'b'},{name:'a'}]}]}),
    signal('internal','0.0',{parentIndex:0,end:true}),
    signal('first',1),signal('second',2)
  ],parallel:[{resolution:'resolved',signalIds:['first','second'],conflictPolicy:'priority'}]};
  renderGraph(document,parent,{name:'Auth',states:[state]},state,()=>{});
  const collect = node => [node.textContent,...node.children.flatMap(collect)];
  const labels = collect(parent);
  assert.ok(labels.includes('Internal · parent 0 · END'));
  assert.ok(labels.includes('Parallel · Priority'));
  assert.ok(labels.includes('b → a'));
  assert.ok(labels.includes('Final publication'));
  assert.ok(labels.indexOf('[0.0] internal') < labels.indexOf('[0] parent'));
});
