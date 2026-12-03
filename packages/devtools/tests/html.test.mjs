import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectorHtml, inspectorScript } from '../src/index.js';
test('inspector uses external script and text nodes', () => {
  assert.match(inspectorHtml(), /src="\/inspector.js"/);
  assert.match(inspectorScript(), /textContent/);
  assert.doesNotMatch(inspectorScript(), /innerHTML/);
  assert.doesNotThrow(() => new Function(inspectorScript()));
});
