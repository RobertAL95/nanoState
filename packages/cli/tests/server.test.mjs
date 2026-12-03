import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInspectorServer } from '../src/server.js';

test('local inspector serves manifest and denies arbitrary files', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'nanostate-'));
  writeFileSync(join(directory, 'app.ts'), "import { govern } from '@nanostate/core'; govern('Test', ({state}) => {const x = state('x', 0); return {x};});");
  const server = createInspectorServer(directory);
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    const response = await fetch(url + '/manifest.json');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).governors[0].name, 'Test');
    assert.equal((await fetch(url + '/app.ts')).status, 404);
    assert.equal((await fetch(url + '/')).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, {recursive:true, force:true});
  }
});

test('source access is opt-in and only accepts known signal IDs', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'nanostate-source-'));
  writeFileSync(join(directory, 'app.ts'), "import { govern } from '@nanostate/core'; govern('Test', ({state}) => {const x = state('x', 0); x.signal(0, 'effect', () => {}); return {x};});");
  for (const source of [false, true]) {
    const server = createInspectorServer(directory, {source});
    try {
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const url = 'http://127.0.0.1:' + server.address().port;
      const manifest = await (await fetch(url + '/manifest.json')).json();
      const id = manifest.governors[0].states[0].signals[0].id;
      const response = await fetch(url + '/source?id=' + encodeURIComponent(id));
      assert.equal(response.status, source ? 200 : 403);
      if (source) {
        assert.equal((await response.json()).text, "x.signal(0, 'effect', () => {})");
        assert.equal((await fetch(url + '/source?id=../app.ts')).status, 404);
      }
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
  rmSync(directory, {recursive:true, force:true});
});
