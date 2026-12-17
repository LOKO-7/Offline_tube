// Test B2: same flow as the app, but every request goes through a relay (e.g. the Cloudflare Worker).
// Usage: node tools/node-relay-test.mjs <relayUrl> <key> [videoId] [client]
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const [relay, key, id = 'aqz-KE-bpKQ', client = 'VISIONOS'] = process.argv.slice(2);

async function relayFetch(input, init = {}) {
  let url, method = init.method, body = init.body; const hdrs = {};
  if (input instanceof Request) { url = input.url; method ??= input.method; input.headers.forEach((v, k) => hdrs[k] = v); if (body == null && method !== 'GET' && method !== 'HEAD') body = await input.clone().arrayBuffer(); }
  else url = input.toString();
  new Headers(init.headers || {}).forEach((v, k) => hdrs[k] = v);
  const send = { 'x-relay-key': key };
  if (hdrs.range) { send.range = hdrs.range; delete hdrs.range; }
  if (hdrs['content-type']) send['content-type'] = hdrs['content-type'];
  send['x-relay-headers'] = JSON.stringify(hdrs);
  return fetch(`${relay}/?url=${encodeURIComponent(url)}`, { method: method || 'GET', headers: send, body: method && method !== 'GET' && method !== 'HEAD' ? body : undefined });
}

console.log('ping:', await (await fetch(`${relay}/ping`, { headers: { 'x-relay-key': key } })).text());
const yt = await Innertube.create({ fetch: relayFetch, cache: new UniversalCache(false) });
const info = await yt.getBasicInfo(id, { client });
const ps = info.playability_status;
console.log(`[${client}] ${info.basic_info.title} | status: ${ps?.status} ${ps?.reason ?? ''}`);
const fmts = info.streaming_data?.adaptive_formats ?? [];
console.log('formats:', fmts.length);
for (const itag of [140, 134, 299]) {
  const f = fmts.find((x) => x.itag === itag);
  if (!f) { console.log(itag, 'missing'); continue; }
  const u = await f.decipher(yt.session.player);
  console.log(itag, 'ip in url:', new URL(u).searchParams.get('ip'));
  const t = Date.now();
  const r = await relayFetch(`${u}&range=0-${8 * 1024 * 1024 - 1}`);
  const b = await r.arrayBuffer();
  console.log(itag, 'HTTP', r.status, `${(b.byteLength / 1e6).toFixed(1)} MB in ${(Date.now() - t) / 1000}s`);
}
