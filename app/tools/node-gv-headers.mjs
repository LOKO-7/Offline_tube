// Does googlevideo reject chunk requests depending on headers (e.g. iOS URLSession's default User-Agent)?
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const info = await yt.getBasicInfo('aqz-KE-bpKQ', { client: 'VISIONOS' });
const f = info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' });
const url = await f.decipher(yt.session.player);
console.log('sparams:', new URL(url).searchParams.get('sparams'));
const VIS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const cases = {
  'node default UA': {},
  'iOS URLSession UA': { 'user-agent': 'Ofline%20Tube/1 CFNetwork/3860.100.1 Darwin/26.0.0', 'accept-language': 'ro-RO,ro;q=0.9', accept: '*/*' },
  'VISIONOS UA': { 'user-agent': VIS_UA },
  'Range header instead of &range': { 'user-agent': VIS_UA, range: 'bytes=0-1023' },
};
for (const [label, headers] of Object.entries(cases)) {
  const u = headers.range ? url : url + '&range=0-1023';
  const r = await fetch(u, { headers });
  console.log(label.padEnd(32), r.status);
}
