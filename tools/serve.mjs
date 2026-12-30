/* ---------------------------------------------------------------------------
   tools/serve.mjs — the dev server the preview runs on

     node tools/serve.mjs [port]        # 8080 by default, on 0.0.0.0

   `python3 -m http.server` is fine for hand-testing, but it replies with
   `Last-Modified` and nothing else, and browsers are then free to reuse the
   page from their own cache. That is exactly how a fixed `index.html` keeps
   throwing the old error in a preview pane: the file on disk is correct and
   the tab is showing yesterday's copy.

   So: every response says `no-store`, the MIME types that matter are spelled
   out, and two things make the loaded build identifiable — an `X-Build`
   header on the HTML (size + mtime of index.html) and the same string in the
   page's own console.
   ------------------------------------------------------------------------- */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const port = Number(process.argv[2] || process.env.PORT || 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function buildStamp() {
  try {
    const st = fs.statSync(path.join(root, 'index.html'));
    return `${st.size}-${Math.round(st.mtimeMs)}`;
  } catch (e) { return 'missing'; }
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch (e) { res.writeHead(400).end('bad request'); return; }
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const file = path.join(root, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(root)) { res.writeHead(403).end('forbidden'); return; }

  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Content-Length': st.size,
      /* the whole point of this server */
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
      'Last-Modified': st.mtime.toUTCString(),
      'Access-Control-Allow-Origin': '*'
    };
    if (type.startsWith('text/html')) headers['X-Build'] = buildStamp();
    if (req.method === 'HEAD') { res.writeHead(200, headers).end(); return; }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`serving ${root}`);
  console.log(`http://0.0.0.0:${port}/  ·  cache: no-store  ·  build ${buildStamp()}`);
});
