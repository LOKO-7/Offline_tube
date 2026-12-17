// Runs worker.js locally on Node (uses your home IP). Usage: RELAY_KEY=secret node dev-server.mjs
import http from 'node:http';
import { Readable } from 'node:stream';
import worker from './worker.js';

const PORT = Number(process.env.PORT || 8787);
const env = { RELAY_KEY: process.env.RELAY_KEY || 'dev-key' };

http.createServer(async (req, res) => {
  try {
    const url = `http://localhost:${PORT}${req.url}`;
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
    const request = new Request(url, {
      method: req.method,
      headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v])),
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: 'half',
    });
    const response = await worker.fetch(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res); else res.end();
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end(String(e));
  }
}).listen(PORT, () => console.log(`relay on http://localhost:${PORT} (key: ${env.RELAY_KEY === 'dev-key' ? 'dev-key' : 'from RELAY_KEY'})`));
