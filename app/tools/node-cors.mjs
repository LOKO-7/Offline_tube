// Checks: does googlevideo answer CORS for a foreign origin? Is URL IP-bound? Does YouTube API allow CORS?
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const info = await yt.getBasicInfo('aqz-KE-bpKQ', { client: 'VISIONOS' });
const f = info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' });
const u = new URL(await f.decipher(yt.session.player));
console.log('ip param:', u.searchParams.get('ip'), '| sparams:', u.searchParams.get('sparams'));
for (const origin of ['https://example.github.io', 'https://www.youtube.com']) {
  const pre = await fetch(u + '&range=0-99', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'range' } });
  const r = await fetch(u + '&range=0-99', { headers: { Origin: origin } });
  console.log(origin, '| preflight', pre.status, pre.headers.get('access-control-allow-origin'), '| GET', r.status, 'ACAO=', r.headers.get('access-control-allow-origin'));
}
const api = await fetch('https://www.youtube.com/youtubei/v1/player', { method: 'OPTIONS', headers: { Origin: 'https://example.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
console.log('youtubei API preflight', api.status, 'ACAO=', api.headers.get('access-control-allow-origin'));
