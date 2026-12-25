import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
/** Serves the first folder that has the file. */
export function serve(...roots) {
  const server = createServer(async (q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    for (const root of roots) for (const file of [path.join(root, name), path.join(root, 'index.html')].slice(0, path.extname(name) ? 1 : 2)) {
      let b; try { b = await readFile(file); } catch { continue; }
      r.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream'); r.setHeader('accept-ranges', 'bytes');
      const range = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '');
      if (!range) return r.end(b);
      const from = +range[1]; const to = range[2] ? +range[2] : b.length - 1; r.statusCode = 206; r.setHeader('content-range', `bytes ${from}-${to}/${b.length}`); return r.end(b.subarray(from, to + 1));
    }
    r.statusCode = 404; r.end('x');
  }).listen(0);
  return { base: `http://localhost:${server.address().port}`, close: () => server.close() };
}
