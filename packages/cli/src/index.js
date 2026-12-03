#!/usr/bin/env node
import { resolve } from 'node:path';
import { scanProject } from '@nanostate/scanner';
import { createInspectorServer } from './server.js';

const [command, directory = '.', portText = '4178'] = process.argv.slice(2);
const root = resolve(directory);

try {
  if (command === 'scan') {
    console.log(JSON.stringify(scanProject(root), null, 2));
  } else if (command === 'inspect') {
    if (process.env.NODE_ENV === 'production') throw new Error('Inspector is development-only');
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
    const server = createInspectorServer(root);
    server.on('error', error => {
      console.error(error.message);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
      console.log('nanoState Inspector: http://127.0.0.1:' + port);
    });
  } else {
    console.log('nanostate scan [directory] | nanostate inspect [directory] [port]');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
