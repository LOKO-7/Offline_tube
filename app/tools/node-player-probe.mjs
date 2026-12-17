// Which request detail makes the difference between OK and LOGIN_REQUIRED for the VISIONOS player call?
import { Innertube, UniversalCache } from 'youtubei.js';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const visitor = yt.session.context.client.visitorData;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const base = { clientName: 'VISIONOS', clientVersion: '1.02', hl: 'en', gl: 'US', deviceMake: 'Apple', deviceModel: 'RealityDevice17,1', osName: 'visionOS', osVersion: '26.5.23O471' };
async function probe(label, { ua, vis, hdrVis }) {
  const client = { ...base, ...(vis ? { visitorData: visitor } : {}) };
  const headers = { 'content-type': 'application/json', ...(ua ? { 'user-agent': UA } : {}), ...(hdrVis ? { 'x-goog-visitor-id': visitor } : {}) };
  const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false&alt=json', { method: 'POST', headers, body: JSON.stringify({ videoId: 'aqz-KE-bpKQ', context: { client } }) });
  const j = await r.json();
  console.log(label.padEnd(40), j.playabilityStatus?.status, j.playabilityStatus?.reason ?? '');
}
await probe('nimic', {});
await probe('doar User-Agent', { ua: 1 });
await probe('doar visitorData (context)', { vis: 1 });
await probe('doar X-Goog-Visitor-Id (header)', { hdrVis: 1 });
await probe('UA + visitorData', { ua: 1, vis: 1 });
await probe('UA + header visitor', { ua: 1, hdrVis: 1 });
await probe('visitorData + header', { vis: 1, hdrVis: 1 });
await probe('toate', { ua: 1, vis: 1, hdrVis: 1 });
