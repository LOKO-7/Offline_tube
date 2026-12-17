// Lists formats per client and tests a small range request on each candidate.
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const id = process.argv[2] || 'aqz-KE-bpKQ';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
for (const client of (process.argv[3] || 'VISIONOS').split(',')) {
  const info = await yt.getBasicInfo(id, { client });
  const sd = info.streaming_data;
  const all = [...(sd?.formats ?? []), ...(sd?.adaptive_formats ?? [])];
  console.log(`== ${client}: ${all.length} formats`);
  for (const f of all) {
    let st = '-';
    try {
      const u = await f.decipher(yt.session.player);
      const r = await fetch(u + '&range=0-1023');
      st = r.status;
    } catch (e) { st = 'ERR ' + e.message.slice(0, 30); }
    console.log(f.itag, (f.quality_label ?? 'audio').padEnd(10), f.mime_type.padEnd(42), String(f.content_length ?? '').padStart(10), f.has_audio ? 'A' : ' ', f.has_video ? 'V' : ' ', st);
  }
}
