import { readSignalSource } from './source.js';
import { createServer } from 'node:http';
import { scanProject } from '@nanostate/scanner';
import { inspectorHtml, inspectorScript } from '@nanostate/devtools';

export const createInspectorServer = (directory, { source = false } = {}) => {
  return createServer((request, response) => {
    // Solo recursos fijos; no se permite leer archivos arbitrarios por HTTP.
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    if (request.method !== 'GET') {
      response.writeHead(405);
      response.end();
      return;
    }
    if (request.headers.host !== 'localhost:' + request.socket.localPort &&
        request.headers.host !== '127.0.0.1:' + request.socket.localPort) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (request.url?.startsWith('/source?')) {
      if (!source) { response.writeHead(403); response.end(); return; }
      try {
        const id = new URL(request.url, 'http://127.0.0.1').searchParams.get('id');
        const result = readSignalSource(directory, scanProject(directory), id);
        if (!result) { response.writeHead(404); response.end(); return; }
        response.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
        response.end(JSON.stringify(result));
      } catch {
        response.writeHead(404); response.end();
      }
    } else if (request.url === '/') {
      response.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      response.end(inspectorHtml());
    } else if (request.url === '/inspector.js') {
      response.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      response.end(inspectorScript());
    } else if (request.url === '/manifest.json') {
      try {
        const manifest = scanProject(directory);
        response.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
        response.end(JSON.stringify(manifest));
      } catch {
        response.writeHead(500, {'Content-Type':'text/plain; charset=utf-8'});
        response.end('Unable to scan project');
      }
    } else {
      response.writeHead(404);
      response.end();
    }
  });
};
