// Test B0: YouTube.js direct from PC (residential IP), no proxy.
// Video: Big Buck Bunny (Blender Foundation, CC-BY) — authorized content.
import { Innertube, Platform, UniversalCache, Utils } from 'youtubei.js';
import { createWriteStream } from 'node:fs';

Platform.shim.eval = async (data, env) => {
  return new Function(data.output)();
};

const id = process.argv[2] || 'aqz-KE-bpKQ';
const client = process.argv[3] || 'WEB';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const info = await yt.getBasicInfo(id, { client });
console.log('title:', info.basic_info.title, '| status:', info.playability_status?.status, info.playability_status?.reason ?? '');
const fmts = info.streaming_data?.adaptive_formats ?? [];
console.log('adaptive formats:', fmts.length, '| server_abr_streaming_url:', !!info.streaming_data?.server_abr_streaming_url);
const audio = info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' });
console.log('chosen audio:', audio.itag, audio.mime_type, audio.content_length);
const url = await audio.decipher(yt.session.player);
console.log('url ok:', url.slice(0, 80));
const t = Date.now();
const stream = await info.download({ type: 'audio', quality: 'best', format: 'mp4' });
const out = createWriteStream(`${id}.m4a`);
let n = 0;
for await (const chunk of Utils.streamToIterable(stream)) { out.write(chunk); n += chunk.length; }
out.end();
console.log(`downloaded ${n} bytes in ${(Date.now() - t) / 1000}s`);
