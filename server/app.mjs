// HTTP: the built app from `root`, plus the API under /api/.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function api(url, response, news) {
  if (url.pathname === '/api/health') return json(response, 200, { ok: true });
  if (url.pathname === '/api/articles') {
    const list = await news.list();
    // Never got a feed: let the app show its error, or the list it has cached.
    return json(response, list.updatedAt ? 200 : 502, list);
  }
  if (url.pathname === '/api/audio') {
    const audio = await news.audio(url.searchParams.get('id') ?? '');
    return audio ? json(response, 200, audio) : json(response, 404, { error: 'unknown article' });
  }
  return json(response, 404, { error: 'not found' });
}

async function file(url, response, root) {
  const name = path.join(root, path.normalize(decodeURIComponent(url.pathname)));
  const target = name.endsWith(path.sep) ? path.join(name, 'index.html') : name;
  const info = target.startsWith(root + path.sep) && (await stat(target).catch(() => null));
  if (!info || !info.isFile()) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, {
    'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    // Files in assets/ have their content hash in the name.
    'Cache-Control': url.pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(target).on('error', () => response.destroy()).pipe(response);
}

export function createApp({ news, root }) {
  return http.createServer(async (request, response) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json(response, 405, { error: 'method not allowed' });
      }
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await api(url, response, news);
      else await file(url, response, root);
    } catch (error) {
      console.error(`${request.method} ${request.url}: ${error.message}`);
      if (response.headersSent) response.destroy();
      else json(response, error instanceof URIError ? 400 : 502, { error: 'failed' });
    }
  });
}
