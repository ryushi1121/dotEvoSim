'use strict';
// 外部パッケージなしで開発を始められるよう、Node 標準機能だけで配信する
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../src/frontend');
const PORT = Number(process.env.PORT) || 5173;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.join(ROOT, name === '/' ? 'index.html' : name);
    // src/frontend の外にあるファイルを読ませないため
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
    const body = await fs.readFile(file);
    // 編集した内容が再読み込みで必ず反映されるよう、キャッシュさせない
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) {
    const missing = e.code === 'ENOENT' || e.code === 'EISDIR';
    if (!missing) console.error(e);
    res.writeHead(missing ? 404 : 500).end(missing ? 'Not Found' : 'Server Error');
  }
});

// 開発用なので、同じネットワークの他の端末には公開しない
server.listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
