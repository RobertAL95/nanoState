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
