// Hypothesis test: does sending back YouTube's own cookies (like a native cookie jar does) trigger LOGIN_REQUIRED?
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const useJar = process.argv[2] === 'jar';
const jar = new Map();
async function jarFetch(input, init = {}) {
  const req = input instanceof Request ? input : new Request(input, init);
  const headers = new Headers(init.headers || req.headers);
  if (useJar && jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
  const r = await fetch(req.url, { method: init.method || req.method, headers, body: init.body ?? (req.method === 'POST' ? await req.clone().text() : undefined) });
  for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i).trim(), kv.slice(i + 1)); }
  return r;
}
const yt = await Innertube.create({ fetch: jarFetch, cache: new UniversalCache(false) });
for (let i = 1; i <= 3; i++) {
  const info = await yt.getBasicInfo('aqz-KE-bpKQ', { client: 'VISIONOS' });
  console.log(`${useJar ? 'CU cookie-uri' : 'FĂRĂ cookie-uri'} #${i}:`, info.playability_status?.status, info.playability_status?.reason ?? '', '| cookies in jar:', [...jar.keys()].join(','));
}
